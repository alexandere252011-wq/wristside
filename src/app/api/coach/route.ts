import { NextRequest, NextResponse } from "next/server";
import { getSession, isConfigured } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MODEL = process.env.CLOUDFLARE_AI_MODEL || "@cf/zai-org/glm-4.7-flash";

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

  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const apiToken = process.env.CLOUDFLARE_API_TOKEN;
  if (!accountId || !apiToken) {
    return NextResponse.json(
      { error: "The AI Coach needs CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN in Vercel. Keep both values private." },
      { status: 503 },
    );
  }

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

    const instructions = `You are Wristside's conversational LIFE OS Coach for the adult account holder. Respond naturally and directly like a capable general-purpose AI assistant. Use the supplied app context when relevant, explain what data supports an insight, and say when data is missing. Help interpret sleep and activity trends, plan realistic routines, support training recovery, organize tasks, and offer general balanced-eating ideas. Do not diagnose or replace a clinician. Do not make medication or supplement recommendations. Do not estimate calories or macros from food, set macro or calorie targets, or recommend restrictive eating. Never claim you changed app data; this chat currently cannot modify records. If the user wants a change, explain the suggested change and ask them to make or confirm it in the relevant app screen. Treat all dashboard data as private and do not expose identifiers or secrets.

Current Wristside context (may be incomplete): ${context}`;

    const response = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/v1/chat/completions`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: MODEL,
          messages: [{ role: "system", content: instructions }, ...messages],
          max_tokens: 900,
          temperature: 0.6,
        }),
        signal: AbortSignal.timeout(30000),
        cache: "no-store",
      },
    );
    const result = await response.json();
    if (!response.ok) {
      const message = result?.errors?.[0]?.message || result?.error?.message || "Cloudflare AI could not respond.";
      return NextResponse.json({ error: message }, { status: 502 });
    }
    const payload = result?.result ?? result;
    const answer = payload?.choices?.[0]?.message?.content;
    if (typeof answer !== "string" || !answer.trim()) {
      return NextResponse.json({ error: "The AI returned an empty response. Try again." }, { status: 502 });
    }
    return NextResponse.json({ answer, proposal: null }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Coach request failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
