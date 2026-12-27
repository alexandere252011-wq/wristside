import { NextRequest, NextResponse } from "next/server";
import { getSession, isConfigured } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MODEL = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";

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

    const contents = body.messages.map((message: { role?: string; content?: string }) => {
      if (![ "user", "assistant" ].includes(message?.role ?? "") || typeof message.content !== "string" || message.content.length > 3000) {
        throw new Error("Invalid chat message");
      }
      return {
        role: message.role === "assistant" ? "model" : "user",
        parts: [{ text: message.content }],
      };
    });

    const context = typeof body.context === "string" ? body.context.slice(0, 18000) : "{}";
    const instructions = `You are Wristside's conversational LIFE OS Coach for a teenager. Respond naturally, clearly, and directly. Use the supplied app context when relevant, explain what data supports an insight, and say when data is missing. Help with school organization, time planning, sleep routines, sport recovery, general wellbeing, and balanced-eating ideas. Do not diagnose or replace a clinician. Do not make medication or supplement recommendations. Do not estimate calories or macros from food, set calorie or macro targets or limits, recommend weight loss, restrictive eating, or over-exercise, or judge body shape or foods as good or bad. For health concerns, encourage involving a parent or guardian and an appropriate health professional. Never claim you changed app data; this chat cannot modify records. Treat dashboard data as private and never expose identifiers or secrets.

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
          generationConfig: { maxOutputTokens: 900, temperature: 0.6 },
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

    const answer = result?.candidates?.[0]?.content?.parts
      ?.map((part: { text?: string }) => typeof part.text === "string" ? part.text : "")
      .join("")
      .trim();

    if (!answer) {
      const reason = result?.promptFeedback?.blockReason;
      return NextResponse.json(
        { error: reason ? `Gemini blocked this request (${reason}). Try rephrasing it.` : "The AI returned an empty response. Try again." },
        { status: 502 },
      );
    }

    return NextResponse.json({ answer, proposal: null }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Coach request failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
