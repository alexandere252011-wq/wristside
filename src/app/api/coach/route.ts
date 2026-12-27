import { NextRequest, NextResponse } from "next/server";
import { getSession, isConfigured } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MODEL = process.env.OPENAI_MODEL || "gpt-6.2-sol";

const tools = [
  {
    type: "function",
    name: "propose_school_task",
    description: "Propose adding one personal task to the user's school checklist. Never claim it has been added. The user must confirm in the app.",
    parameters: {
      type: "object",
      properties: {
        title: { type: "string", description: "Short task title" },
        dueDate: { type: "string", description: "Due date in YYYY-MM-DD format, or empty string if unknown" },
      },
      required: ["title", "dueDate"],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    type: "function",
    name: "log_food",
    description: "Save or update a meal or water in the nutrition log. Call once per meal or drink of water, only for things the user says they already had. Saved immediately.",
    parameters: {
      type: "object",
      properties: {
        id: { type: "string", description: "Existing entry id to correct it, otherwise empty" },
        note: { type: "string", description: "Food, brand and portion assumed" },
        date: { type: "string", description: "YYYY-MM-DD" },
        meal: { type: "string", enum: ["Breakfast", "Lunch", "Dinner", "Snack", "Meal", "Water"] },
        kcal: { type: "number" }, protein: { type: "number" }, carbs: { type: "number" }, fat: { type: "number" },
        water: { type: "number", description: "Millilitres of water, else 0" },
      },
      required: ["id", "note", "date", "meal", "kcal", "protein", "carbs", "fat", "water"],
      additionalProperties: false,
    },
    strict: true,
  },
];

export async function POST(request: NextRequest) {
  if (!isConfigured()) return NextResponse.json({ error: "not_signed_in" }, { status: 401 });
  const session = await getSession();
  if (!session.refreshToken && !session.accessToken) {
    return NextResponse.json({ error: "not_signed_in" }, { status: 401 });
  }
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return NextResponse.json({ error: "The AI coach is not connected yet. A parent or guardian needs to add the private OPENAI_API_KEY in Vercel settings." }, { status: 503 });

  try {
    const body = await request.json();
    if (!Array.isArray(body.messages) || body.messages.length === 0 || body.messages.length > 16) {
      return NextResponse.json({ error: "invalid_messages" }, { status: 400 });
    }
    const messages = body.messages.map((message: { role?: string; content?: string }) => {
      if (!["user", "assistant"].includes(message?.role ?? "") || typeof message.content !== "string" || message.content.length > 3000) {
        throw new Error("Invalid chat message");
      }
      return { role: message.role, content: message.content };
    });
    const context = typeof body.context === "string" ? body.context.slice(0, 18000) : "{}";

    const instructions = `You are the conversational LIFE OS Coach inside Wristside. Be warm, practical, concise, and curious. Use only facts in the supplied dashboard context or what the user tells you. Clearly say when data is missing or may be incomplete. Help with school organization, time planning, sleep routines, sport recovery, general wellbeing, and balanced eating.

Be honest, not a yes-man: when a plan is a bad idea (late bedtime, skipping meals, training while exhausted), say so, explain why and offer a better option.

The user is a teenager. Never set weight-loss, calorie or macro targets or limits, never encourage restriction, supplements or over-exercise, never judge body shape or label foods good or bad. Never diagnose.

When the user says what they ate or drank, call log_food. Estimate kcal and macros in grams from typical values for that food and brand, state the portion you assumed, and say they are estimates. To correct an entry, reuse its id from foodJournal. For concerning health symptoms, encourage telling a parent/guardian and seeking appropriate medical help.

propose_school_task only proposes: never say a task is added, the app asks the user to confirm. log_food saves immediately. Do not propose adding calendar events to Studyo: its feed is read-only. Personal tasks go to the Wristside school checklist. Do not pretend you have long-term memory beyond the conversation messages and context supplied with this request. Avoid exposing private identifiers or secrets.

Current app data (may be incomplete): ${context}`;

    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: MODEL,
        instructions,
        input: messages,
        tools,
        tool_choice: "auto",
        max_output_tokens: 3000,
        reasoning: { effort: "low" },
        store: false,
      }),
      signal: AbortSignal.timeout(30000),
      cache: "no-store",
    });
    const result = await response.json();
    if (!response.ok) {
      return NextResponse.json({ error: result.error?.message || "The AI service could not respond." }, { status: 502 });
    }

    let proposal: { type: "school_task"; title: string; dueDate: string } | null = null;
    const foods: Record<string, unknown>[] = [];
    let answer = "";
    for (const item of result.output ?? []) {
      // The raw API has no output_text shortcut: the reply lives in message items.
      if (item.type === "message") for (const part of item.content ?? []) if (part.type === "output_text") answer += part.text;
      if (item.type !== "function_call") continue;
      let args: Record<string, unknown>;
      try { args = JSON.parse(item.arguments); } catch { continue; }
      if (item.name === "log_food") foods.push(args);
      if (item.name === "propose_school_task" && typeof args.title === "string" && args.title.trim() && typeof args.dueDate === "string" && /^$|^\d{4}-\d{2}-\d{2}$/.test(args.dueDate)) {
        proposal = { type: "school_task", title: args.title.trim().slice(0, 120), dueDate: args.dueDate };
      }
    }
    return NextResponse.json({ answer, proposal, foods }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Coach request failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
