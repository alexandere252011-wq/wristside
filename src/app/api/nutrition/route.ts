import { NextRequest, NextResponse } from "next/server";
import { ensureAccessToken } from "@/lib/google-oauth";
import { getSession, isConfigured } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const FILE_NAME = "wristside-dad-nutrition.json";

type NutritionItem = {
  name: string;
  portionDescription: string;
  grams: number;
  caloriesKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  confidence: "low" | "medium" | "high";
  source: "product_database" | "AI estimate";
  matchedProduct: string | null;
  productUrl: string | null;
};

type NutritionEntry = {
  id: string;
  date: string;
  mealType: string;
  mealName: string;
  description: string;
  items: NutritionItem[];
  totals: { caloriesKcal: number; proteinG: number; carbsG: number; fatG: number };
  createdAt: number;
};


async function googleError(response: Response, action: string): Promise<Error> {
  let detail = "";
  try {
    const body = await response.json();
    detail = typeof body?.error?.message === "string" ? body.error.message : "";
    if (!detail && typeof body?.error === "string") detail = body.error;
  } catch {
    try { detail = (await response.text()).slice(0, 300); } catch {}
  }
  return new Error(
    `${action} failed (Google Drive HTTP ${response.status}${response.statusText ? " " + response.statusText : ""})${detail ? ": " + detail : ". Check that the Drive API is enabled and the Google account granted the app-data permission."}`
  );
}

async function authorizedSession() {
  if (!isConfigured()) return { error: NextResponse.json({ error: "not_signed_in" }, { status: 401 }) };
  const session = await getSession();
  if (!session.refreshToken && !session.accessToken) return { error: NextResponse.json({ error: "not_signed_in" }, { status: 401 }) };
  const accessToken = await ensureAccessToken(session);
  await session.save();
  return { accessToken };
}

async function getFileId(token: string): Promise<string | null> {
  const query = new URLSearchParams({ spaces: "appDataFolder", q: "name='" + FILE_NAME + "' and trashed=false", pageSize: "1", fields: "files(id)" });
  const response = await fetch("https://www.googleapis.com/drive/v3/files?" + query.toString(), {
    headers: { Authorization: "Bearer " + token },
    cache: "no-store",
  });
  if (!response.ok) throw await googleError(response, "Finding the private nutrition file");
  const data = await response.json();
  return typeof data.files?.[0]?.id === "string" ? data.files[0].id : null;
}

export async function GET() {
  try {
    const auth = await authorizedSession();
    if ("error" in auth) return auth.error;
    const id = await getFileId(auth.accessToken);
    if (!id) return NextResponse.json({ entries: [] }, { headers: { "Cache-Control": "private, no-store" } });
    const response = await fetch("https://www.googleapis.com/drive/v3/files/" + encodeURIComponent(id) + "?alt=media", {
      headers: { Authorization: "Bearer " + auth.accessToken },
      cache: "no-store",
    });
    if (!response.ok) throw await googleError(response, "Reading nutrition history");
    const entries = await response.json();
    if (!Array.isArray(entries)) throw new Error("Dad Nutrition data is invalid");
    return NextResponse.json({ entries }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Nutrition history unavailable" }, { status: 502 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const origin = request.headers.get("origin");
    if (origin && origin !== new URL(request.url).origin) return NextResponse.json({ error: "forbidden" }, { status: 403 });
    const body = await request.json();
    if (!Array.isArray(body.entries) || body.entries.length > 500) return NextResponse.json({ error: "invalid_entries" }, { status: 400 });
    const entries: NutritionEntry[] = [];
    for (const entry of body.entries) {
      if (!entry || typeof entry.id !== "string" || typeof entry.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(entry.date) ||
        typeof entry.mealType !== "string" || !["Breakfast", "Lunch", "Dinner", "Snack", "Meal"].includes(entry.mealType) ||
        typeof entry.mealName !== "string" || typeof entry.description !== "string" ||
        !Array.isArray(entry.items) || entry.items.length > 12 || typeof entry.createdAt !== "number" ||
        !entry.totals || typeof entry.totals.caloriesKcal !== "number" || typeof entry.totals.proteinG !== "number" ||
        typeof entry.totals.carbsG !== "number" || typeof entry.totals.fatG !== "number") {
        return NextResponse.json({ error: "invalid_entry" }, { status: 400 });
      }
      const items: NutritionItem[] = [];
      for (const item of entry.items) {
        if (!item || typeof item.name !== "string" || typeof item.portionDescription !== "string" ||
          typeof item.grams !== "number" || typeof item.caloriesKcal !== "number" ||
          typeof item.proteinG !== "number" || typeof item.carbsG !== "number" || typeof item.fatG !== "number" ||
          !["low", "medium", "high"].includes(item.confidence) ||
          !["product_database", "AI estimate"].includes(item.source) ||
          !(item.matchedProduct === null || typeof item.matchedProduct === "string") ||
          !(item.productUrl === null || typeof item.productUrl === "string")) {
          return NextResponse.json({ error: "invalid_item" }, { status: 400 });
        }
        items.push({
          name: item.name.slice(0, 100),
          portionDescription: item.portionDescription.slice(0, 120),
          grams: Math.max(0, Math.min(5000, item.grams)),
          caloriesKcal: Math.max(0, Math.min(20000, item.caloriesKcal)),
          proteinG: Math.max(0, Math.min(2000, item.proteinG)),
          carbsG: Math.max(0, Math.min(2000, item.carbsG)),
          fatG: Math.max(0, Math.min(2000, item.fatG)),
          confidence: item.confidence,
          source: item.source,
          matchedProduct: item.matchedProduct?.slice(0, 180) ?? null,
          productUrl: item.productUrl?.startsWith("https://world.openfoodfacts.org/product/") ? item.productUrl : null,
        });
      }
      entries.push({
        id: entry.id.slice(0, 100),
        date: entry.date,
        mealType: entry.mealType,
        mealName: entry.mealName.slice(0, 120),
        description: entry.description.slice(0, 1500),
        items,
        totals: {
          caloriesKcal: Math.max(0, Math.min(30000, entry.totals.caloriesKcal)),
          proteinG: Math.max(0, Math.min(3000, entry.totals.proteinG)),
          carbsG: Math.max(0, Math.min(3000, entry.totals.carbsG)),
          fatG: Math.max(0, Math.min(3000, entry.totals.fatG)),
        },
        createdAt: entry.createdAt,
      });
    }

    const auth = await authorizedSession();
    if ("error" in auth) return auth.error;
    let id = await getFileId(auth.accessToken);
    if (!id) {
      const created = await fetch("https://www.googleapis.com/drive/v3/files", {
        method: "POST",
        headers: { Authorization: "Bearer " + auth.accessToken, "Content-Type": "application/json" },
        body: JSON.stringify({ name: FILE_NAME, mimeType: "application/json", parents: ["appDataFolder"] }),
      });
      if (!created.ok) throw await googleError(created, "Creating private nutrition storage");
      const metadata = await created.json();
      if (typeof metadata.id !== "string" || !metadata.id) throw new Error("Google Drive returned an invalid nutrition file ID");
      id = metadata.id;
    }
    if (typeof id !== "string" || !id) throw new Error("Google Drive returned an invalid nutrition file ID");
    const fileId: string = id;
    const saved = await fetch("https://www.googleapis.com/upload/drive/v3/files/" + encodeURIComponent(fileId) + "?uploadType=media", {
      method: "PATCH",
      headers: { Authorization: "Bearer " + auth.accessToken, "Content-Type": "application/json" },
      body: JSON.stringify(entries),
    });
    if (!saved.ok) throw await googleError(saved, "Saving nutrition history");
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Nutrition save failed" }, { status: 502 });
  }
}
