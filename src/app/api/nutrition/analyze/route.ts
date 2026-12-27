import { NextRequest, NextResponse } from "next/server";
import { getSession, isConfigured } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Product = {
  code: string;
  name: string;
  brand: string;
  servingSize: string;
  kcal100g: number | null;
  protein100g: number | null;
  carbs100g: number | null;
  fat100g: number | null;
};

function finite(value: unknown): number | null {
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : null;
}

async function searchProducts(description: string): Promise<Product[]> {
  // Search each described component separately so a brand name is not buried
  // inside a long sentence containing several different foods.
  const queries = description
    .split(/[,;\n]|\s+and\s+/i)
    .map((part) => part.replace(/\b\d+(?:\.\d+)?\s*(?:g|kg|ml|l|oz|cups?|tbsp|tsp|slices?|pieces?)\b/gi, " ").trim())
    .filter((part) => part.length >= 3)
    .slice(0, 4);
  const terms = queries.length ? queries : [description.slice(0, 180)];
  const responses = await Promise.all(terms.map(async (term) => {
    const params = new URLSearchParams({
      search_terms: term.slice(0, 120),
      search_simple: "1",
      action: "process",
      json: "1",
      page_size: "5",
      fields: "code,product_name,brands,serving_size,nutriments",
    });
    const response = await fetch("https://world.openfoodfacts.org/cgi/search.pl?" + params.toString(), {
      headers: { "User-Agent": "WristsideNutrition/1.0 (meal-estimation feature)" },
      cache: "no-store",
      signal: AbortSignal.timeout(9000),
    });
    if (!response.ok) return [];
    const body = await response.json();
    return Array.isArray(body.products) ? body.products : [];
  }));
  const seen = new Set<string>();
  return responses.flat().flatMap((p: any) => {
    const n = p?.nutriments ?? {};
    const code = typeof p?.code === "string" ? p.code : "";
    const name = typeof p?.product_name === "string" ? p.product_name : "";
    if (!code || !name || seen.has(code)) return [];
    seen.add(code);
    let kcal = finite(n["energy-kcal_100g"]);
    if (kcal === null) {
      const kj = finite(n["energy_100g"]);
      if (kj !== null) kcal = kj / 4.184;
    }
    return [{
      code,
      name,
      brand: typeof p.brands === "string" ? p.brands : "",
      servingSize: typeof p.serving_size === "string" ? p.serving_size : "",
      kcal100g: kcal,
      protein100g: finite(n.proteins_100g),
      carbs100g: finite(n.carbohydrates_100g),
      fat100g: finite(n.fat_100g),
    }];
  }).slice(0, 12);
}

export async function POST(request: NextRequest) {
  if (!isConfigured()) return NextResponse.json({ error: "not_signed_in" }, { status: 401 });
  const session = await getSession();
  if (!session.refreshToken && !session.accessToken) return NextResponse.json({ error: "not_signed_in" }, { status: 401 });
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return NextResponse.json({ error: "AI nutrition analysis is not connected yet. Add OPENAI_API_KEY in Vercel settings." }, { status: 503 });

  try {
    const body = await request.json();
    const description = typeof body.description === "string" ? body.description.trim() : "";
    const mealType = typeof body.mealType === "string" ? body.mealType : "Meal";
    if (!description || description.length > 1500) return NextResponse.json({ error: "Describe the meal in 1–1500 characters." }, { status: 400 });
    if (!["Breakfast", "Lunch", "Dinner", "Snack", "Meal"].includes(mealType)) return NextResponse.json({ error: "Choose a valid meal type." }, { status: 400 });

    let products: Product[] = [];
    try { products = await searchProducts(description); } catch { products = []; }

    const instructions = [
      "You estimate nutrition for an adult user's separate Dad Nutrition journal. This is not the teenager's personal health profile.",
      "Analyze the meal description and return a practical estimate for the entire meal.",
      "Break the meal into recognizable food items. Infer portions conservatively when the user gives no quantity and clearly mark those portions as estimates.",
      "For branded packaged foods, use a supplied product candidate only when its product name and brand are a credible match to the description. Never invent a product match. If no credible match exists, use a generic food estimate and mark the source as estimated.",
      "When using a product candidate, set productCode to its exact code. The server will calculate its nutrition from the database values per 100 g and the estimated grams.",
      "For generic foods, return nutrition values for the whole item portion, not per 100 g. Use reasonable food-composition estimates. Do not claim laboratory precision.",
      "Use grams for edible portion weight. If a volume or count is given, estimate grams and explain the portion in portionDescription.",
      "Return only the requested structured fields. Keep the meal name short. Confidence is low, medium, or high.",
    ].join(" ");

    const schema = {
      type: "object",
      additionalProperties: false,
      properties: {
        mealName: { type: "string" },
        items: {
          type: "array",
          minItems: 1,
          maxItems: 12,
          items: {
            type: "object",
            additionalProperties: false,
            properties: {
              name: { type: "string" },
              portionDescription: { type: "string" },
              grams: { type: "number" },
              productCode: { type: ["string", "null"] },
              caloriesKcal: { type: "number" },
              proteinG: { type: "number" },
              carbsG: { type: "number" },
              fatG: { type: "number" },
              confidence: { type: "string", enum: ["low", "medium", "high"] },
            },
            required: ["name", "portionDescription", "grams", "productCode", "caloriesKcal", "proteinG", "carbsG", "fatG", "confidence"],
          },
        },
      },
      required: ["mealName", "items"],
    };

    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { Authorization: "Bearer " + apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL || "gpt-6.3-astra",
        instructions,
        input: [{
          role: "user",
          content: "Meal type: " + mealType + "\nMeal description: " + description + "\n\nOnline branded product candidates (Open Food Facts; values are per 100 g):\n" + JSON.stringify(products),
        }],
        text: {
          format: {
            type: "json_schema",
            name: "meal_nutrition_estimate",
            strict: true,
            schema,
          },
        },
        max_output_tokens: 1400,
        store: false,
      }),
      signal: AbortSignal.timeout(30000),
      cache: "no-store",
    });
    const result = await response.json();
    if (!response.ok) return NextResponse.json({ error: result.error?.message || "The AI could not analyze this meal." }, { status: 502 });
    const outputText = typeof result.output_text === "string" ? result.output_text : "";
    if (!outputText) return NextResponse.json({ error: "The AI returned an empty nutrition estimate. Try adding more detail." }, { status: 502 });

    const parsed = JSON.parse(outputText);
    if (!Array.isArray(parsed.items) || parsed.items.length < 1 || parsed.items.length > 12) {
      return NextResponse.json({ error: "The AI returned an invalid meal estimate." }, { status: 502 });
    }
    const productByCode = new Map(products.map((p) => [p.code, p]));
    const items = parsed.items.map((item: any) => {
      const grams = Math.min(5000, Math.max(0, finite(item.grams) ?? 0));
      const matched = typeof item.productCode === "string" ? productByCode.get(item.productCode) : undefined;
      const canUseProduct = Boolean(matched && matched.kcal100g !== null && matched.protein100g !== null && matched.carbs100g !== null && matched.fat100g !== null);
      const factor = grams / 100;
      const caloriesKcal = canUseProduct ? matched!.kcal100g! * factor : Math.max(0, finite(item.caloriesKcal) ?? 0);
      const proteinG = canUseProduct ? matched!.protein100g! * factor : Math.max(0, finite(item.proteinG) ?? 0);
      const carbsG = canUseProduct ? matched!.carbs100g! * factor : Math.max(0, finite(item.carbsG) ?? 0);
      const fatG = canUseProduct ? matched!.fat100g! * factor : Math.max(0, finite(item.fatG) ?? 0);
      return {
        name: String(item.name || "Food item").slice(0, 100),
        portionDescription: String(item.portionDescription || (Math.round(grams) + " g")).slice(0, 120),
        grams: Math.round(grams),
        caloriesKcal: Math.round(caloriesKcal),
        proteinG: Math.round(proteinG * 10) / 10,
        carbsG: Math.round(carbsG * 10) / 10,
        fatG: Math.round(fatG * 10) / 10,
        confidence: ["low", "medium", "high"].includes(item.confidence) ? item.confidence : "low",
        source: canUseProduct ? "product_database" : "AI estimate",
        matchedProduct: canUseProduct ? matched!.name + (matched!.brand ? " · " + matched!.brand : "") : null,
        productUrl: canUseProduct ? "https://world.openfoodfacts.org/product/" + matched!.code : null,
      };
    });
    const totals = items.reduce((sum: any, item: any) => ({
      caloriesKcal: sum.caloriesKcal + item.caloriesKcal,
      proteinG: sum.proteinG + item.proteinG,
      carbsG: sum.carbsG + item.carbsG,
      fatG: sum.fatG + item.fatG,
    }), { caloriesKcal: 0, proteinG: 0, carbsG: 0, fatG: 0 });
    return NextResponse.json({
      mealName: String(parsed.mealName || description).slice(0, 120),
      items,
      totals: {
        caloriesKcal: Math.round(totals.caloriesKcal),
        proteinG: Math.round(totals.proteinG * 10) / 10,
        carbsG: Math.round(totals.carbsG * 10) / 10,
        fatG: Math.round(totals.fatG * 10) / 10,
      },
      databaseMatches: products.length,
      estimateNote: "Nutrition values are approximate. Portions, recipes, preparation and product matches can change the result.",
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Meal analysis failed";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
