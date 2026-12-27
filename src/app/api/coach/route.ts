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
    name: "propose_food_note",
    description: "Propose saving a neutral food journal note based on what the user says they ate. Do not estimate calories, macros, portions, weight effects, or judge food. The user must confirm.",
    parameters: {
      type: "object",
      properties: {
        note: { type: "string", description: "Brief neutral meal description" },
        date: { type: "string", description: "Date in YYYY-MM-DD format" },
        meal: { type: "string", enum: ["Breakfast", "Lunch", "Dinner", "Snack", "Meal"] },
      },
      required: ["note", "date", "meal"],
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

The user is a teenager. Keep all guidance age-appropriate. Never give weight-loss, fat-loss, body-shaping, calorie targets, macro targets, restrictive eating, supplement, or over-exercise advice. Do not praise weight changes or judge body shape. Never diagnose medical conditions. For food, focus on regular meals, variety, enjoyment, hydration, and including different food groups without numbers or moral labels. For concerning health symptoms, encourage telling a parent/guardian and seeking appropriate medical help.

You can propose actions using propose_school_task or propose_food_note, but these are proposals only. Never say an action is completed; the app will ask the user to confirm. Do not propose adding calendar events to Studyo: its feed is read-only. Personal tasks go to the Wristside school checklist. Do not pretend you have long-term memory beyond the conversation messages and context supplied with this request. Avoid exposing private identifiers or secrets.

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
        max_output_tokens: 700,
        store: false,
      }),
      signal: AbortSignal.timeout(30000),
      cache: "no-store",
    });
    const result = await response.json();
    if (!response.ok) {
      return NextResponse.json({ error: result.error?.message || "The AI service could not respond." }, { status: 502 });
    }

    let proposal: { type: "school_task"; title: string; dueDate: string } | { type: "food_note"; note: string; date: string; meal: string } | null = null;
    for (const item of result.output ?? []) {
      if (item.type !== "function_call" || typeof item.arguments !== "string") continue;
      let args: Record<string, unknown>;
      try { args = JSON.parse(item.arguments); } catch { continue; }
      if (item.name === "propose_school_task" && typeof args.title === "string" && args.title.trim() && args.title.length <= 120 && typeof args.dueDate === "string" && /^$|^\\d{4}-\\d{2}-\\d{2}$/.test(args.dueDate)) {
        proposal = { type: "school_task", title: args.title.trim(), dueDate: args.dueDate };
        break;
      }
      if (item.name === "propose_food_note" && typeof args.note === "string" && args.note.trim() && args.note.length <= 500 && typeof args.date === "string" && /^\\d{4}-\\d{2}-\\d{2}$/.test(args.date) && ["Breakfast", "Lunch", "Dinner", "Snack", "Meal"].includes(String(args.meal))) {
        proposal = { type: "food_note", note: args.note.trim(), date: args.date, meal: String(args.meal) };
        break;
      }
    }
    const answer = typeof result.output_text === "string" ? result.output_text : "";
    return NextResponse.json({ answer, proposal }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Coach request failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
