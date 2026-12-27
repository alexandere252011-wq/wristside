import { NextRequest, NextResponse } from "next/server";
import { getSession, isConfigured } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MODEL = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";

function parseCoachOutput(raw: string) {
  try {
    const parsed = JSON.parse(raw);
    const answer = typeof parsed.answer === "string" ? parsed.answer.slice(0, 5000) : "";
    const foods = (Array.isArray(parsed.foods) ? parsed.foods : []).slice(0, 8).filter((f: { note?: unknown; date?: unknown }) => typeof f?.note === "string" && /^\d{4}-\d{2}-\d{2}$/.test(String(f.date)));
    if (foods.length) return { answer, proposal: null, foods };
    const candidate = parsed.proposal;
    if (!candidate || typeof candidate !== "object") return { answer: answer || raw, proposal: null };
    if (candidate.type === "school_task"
      && typeof candidate.title === "string" && candidate.title.trim()
      && typeof candidate.dueDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(candidate.dueDate)) {
      return { answer, proposal: { type: "school_task", title: candidate.title.trim().slice(0, 120), dueDate: candidate.dueDate } };
    }
    if (candidate.type === "food_note"
      && typeof candidate.note === "string" && candidate.note.trim()
      && typeof candidate.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(candidate.date)
      && ["Breakfast", "Lunch", "Dinner", "Snack", "Meal"].includes(candidate.meal)) {
      return { answer, proposal: { type: "food_note", note: candidate.note.trim().slice(0, 500), date: candidate.date, meal: candidate.meal } };
    }
    return { answer: answer || "I can help plan that, but I couldn't prepare a safe save action. Please try again with the details.", proposal: null };
  } catch {
    return { answer: raw, proposal: null };
  }
}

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

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      { error: "The AI Coach needs GEMINI_API_KEY in Vercel Environment Variables. Keep the value private." },
      { status: 503 },
    );
  }

  try {
    const body = await request.json();
    if (!Array.isArray(body.messages) || body.messages.length === 0 || body.messages.length > 16) {
      return NextResponse.json({ error: "invalid_messages" }, { status: 400 });
    }

    const contents = body.messages.map((message: { role?: string; content?: string }, index: number) => {
      if (!["user", "assistant"].includes(message?.role ?? "") || typeof message.content !== "string" || message.content.length > 3000) {
        throw new Error("Invalid chat message");
      }
      return {
        role: message.role === "assistant" ? "model" : "user",
        parts: [
          { text: message.content },
          ...(index === body.messages.length - 1 && typeof body.image === "string" && body.image.startsWith("data:image/jpeg;base64,") && body.image.length < 3_000_000
            ? [{ inlineData: { mimeType: "image/jpeg", data: body.image.split(",")[1] } }]
            : []),
        ],
      };
    });

    const context = typeof body.context === "string" ? body.context.slice(0, 18000) : "{}";
    const instructions = `You are Wristside's conversational LIFE OS Coach for a teenager. Respond naturally, clearly, and directly. Use supplied app context when relevant, explain what data supports an insight, and say when data is missing. Help with school organization, time planning, sleep routines, sport recovery, general wellbeing, and balanced-eating ideas. Do not diagnose or replace a clinician. Do not make medication or supplement recommendations. Do not set calorie or macro targets or limits, recommend weight loss, restrictive eating, or over-exercise, or judge body shape or foods as good or bad. Never add, estimate, or modify kcal/protein/carbs/fat values. For health concerns, encourage involving a parent or guardian and an appropriate health professional.

You may propose saving only these two kinds of changes:
1) school_task: add a school to-do item with a clear title and dueDate (YYYY-MM-DD). Only propose this when the user explicitly asks to add/save/create a task. If no due date was provided and cannot be inferred from context, ask a question and return proposal null.
2) food_note: add a meal description to the private food journal with date (YYYY-MM-DD) and meal one of Breakfast, Lunch, Dinner, Snack, Meal. Only propose this when the user explicitly asks to log/save what they ate. Save only the user's description; use the FOOD LOGGING format below.

Never propose a save for general advice or hypothetical planning. Never claim a change is saved until the user confirms it in the app. Treat dashboard data as private and never expose identifiers or secrets. The Studyo calendar is an imported read-only feed; you cannot edit its original events or create calendar events yet.

Return ONLY valid JSON in this exact shape: {"answer":"your natural-language reply","proposal":null} OR {"answer":"short confirmation of what will be saved","proposal":{"type":"school_task","title":"...","dueDate":"YYYY-MM-DD"}} OR {"answer":"short confirmation of what will be saved","proposal":{"type":"food_note","note":"...","date":"YYYY-MM-DD","meal":"Lunch"}}. Ask for missing details in answer and set proposal to null.

FOOD LOGGING: ALWAYS estimate kcal, protein, carbs and fat with non-zero numbers for any food, even if the brand or portion is unknown (assume a typical one and say so). Never refuse to estimate. This replaces the food_note format: when the user says they ate or drank something, or sends a food photo to log, return {"answer":"...","proposal":null,"foods":[{"id":"","note":"food, brand, portion assumed","date":"YYYY-MM-DD","meal":"Breakfast|Lunch|Dinner|Snack|Water","kcal":0,"protein":0,"carbs":0,"fat":0,"water":0}]}. It saves immediately. Use the named brand's typical values from memory, say they are estimates, and state the portion so it can be edited. Water is in millilitres. To correct an entry reuse its id from the context. Never set calorie or weight targets or encourage restriction. Be honest and disagree kindly when a plan is a bad idea.

ALWAYS also include "suggestions": exactly 3 short, useful follow-ups written as the user would say them, specific to what you just said (under 60 characters each).

Current Wristside context (may be incomplete): ${context}`;

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(MODEL)}:generateContent`,
      {
        method: "POST",
        headers: {
          "x-goog-api-key": apiKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: instructions }] },
          contents,
          generationConfig: { maxOutputTokens: 4000, temperature: 0.4, responseMimeType: "application/json" },
        }),
        signal: AbortSignal.timeout(30000),
        cache: "no-store",
      },
    );

    const result = await response.json();
    if (!response.ok) {
      const message = result?.error?.message || "Gemini could not respond. Check the API key, model access, and free-tier quota.";
      return NextResponse.json({ error: message }, { status: 502 });
    }

    const raw = result?.candidates?.[0]?.content?.parts
      ?.map((part: { text?: string }) => typeof part.text === "string" ? part.text : "")
      .join("")
      .trim();

    if (!raw) {
      const reason = result?.promptFeedback?.blockReason;
      return NextResponse.json(
        { error: reason ? `Gemini blocked this request (${reason}). Try rephrasing it.` : "The AI returned an empty response. Try again." },
        { status: 502 },
      );
    }

    let suggestions: string[] = [];
    try {
      const list = JSON.parse(raw).suggestions;
      if (Array.isArray(list)) suggestions = list.filter((x) => typeof x === "string" && x.trim()).slice(0, 3).map((x: string) => x.slice(0, 90));
    } catch {}
    return NextResponse.json({ ...parseCoachOutput(raw), suggestions }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Coach request failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
