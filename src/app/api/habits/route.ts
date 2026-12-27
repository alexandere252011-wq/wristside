import { NextRequest, NextResponse } from "next/server";
import { ensureDriveAccessToken } from "@/lib/drive-oauth";
import { getSession, isConfigured } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const FILE_NAME = "wristside-habits-goals.json";

async function auth() {
  if (!isConfigured()) return { error: NextResponse.json({ error: "not_signed_in" }, { status: 401 }) };
  const session = await getSession();
  if (!session.driveRefreshToken && !session.driveAccessToken) return { error: NextResponse.json({ error: "drive_not_connected" }, { status: 401 }) };
  const accessToken = await ensureDriveAccessToken(session);
  await session.save();
  return { accessToken };
}
async function fileId(token: string): Promise<string | null> {
  const q = new URLSearchParams({ spaces: "appDataFolder", q: `name='${FILE_NAME}' and trashed=false`, pageSize: "1", fields: "files(id)" });
  const res = await fetch(`https://www.googleapis.com/drive/v3/files?${q}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
  if (!res.ok) throw new Error(`Google Drive HTTP ${res.status}`);
  const data = await res.json();
  return typeof data.files?.[0]?.id === "string" ? data.files[0].id : null;
}
export async function GET() {
  try {
    const a = await auth(); if ("error" in a) return a.error;
    const id = await fileId(a.accessToken);
    if (!id) return NextResponse.json({ habits: [], goals: [] }, { headers: { "Cache-Control": "private, no-store" } });
    const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?alt=media`, { headers: { Authorization: `Bearer ${a.accessToken}` }, cache: "no-store" });
    if (!res.ok) throw new Error(`Could not read habits (Google Drive HTTP ${res.status})`);
    const data = await res.json();
    if (!data || !Array.isArray(data.habits) || !Array.isArray(data.goals)) throw new Error("Saved habit data is invalid");
    return NextResponse.json(data, { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : "Habits unavailable" }, { status: 502 }); }
}
export async function PUT(req: NextRequest) {
  try {
    const origin = req.headers.get("origin");
    if (origin && origin !== new URL(req.url).origin) return NextResponse.json({ error: "forbidden" }, { status: 403 });
    const body = await req.json();
    if (!Array.isArray(body.habits) || !Array.isArray(body.goals) || body.habits.length > 50 || body.goals.length > 50) return NextResponse.json({ error: "invalid_data" }, { status: 400 });
    const habits = body.habits.map((h: any) => {
      if (!h || typeof h.id !== "string" || typeof h.name !== "string" || !h.name.trim() || h.name.length > 80 || !Array.isArray(h.completed)) throw new Error("Invalid habit");
      const completed = h.completed.filter((d: unknown) => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d)).slice(-120);
      return { id: h.id.slice(0, 80), name: h.name.trim(), completed: [...new Set(completed)] };
    });
    const goals = body.goals.map((g: any) => {
      if (!g || typeof g.id !== "string" || typeof g.title !== "string" || !g.title.trim() || g.title.length > 100 || typeof g.target !== "number" || !Number.isFinite(g.target) || typeof g.progress !== "number" || !Number.isFinite(g.progress)) throw new Error("Invalid goal");
      return { id: g.id.slice(0, 80), title: g.title.trim(), target: Math.max(1, Math.min(100000, Math.round(g.target))), progress: Math.max(0, Math.min(g.target, Math.round(g.progress))), unit: typeof g.unit === "string" ? g.unit.slice(0, 20) : "" };
    });
    const a = await auth(); if ("error" in a) return a.error;
    let id = await fileId(a.accessToken);
    if (!id) {
      const created = await fetch("https://www.googleapis.com/drive/v3/files", { method: "POST", headers: { Authorization: `Bearer ${a.accessToken}`, "Content-Type": "application/json" }, body: JSON.stringify({ name: FILE_NAME, mimeType: "application/json", parents: ["appDataFolder"] }) });
      if (!created.ok) throw new Error(`Could not create habits storage (Google Drive HTTP ${created.status})`);
      const meta = await created.json(); if (typeof meta.id !== "string") throw new Error("Google Drive did not return a file ID"); id = meta.id;
    }
    const saved = await fetch(`https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(id)}?uploadType=media`, { method: "PATCH", headers: { Authorization: `Bearer ${a.accessToken}`, "Content-Type": "application/json" }, body: JSON.stringify({ habits, goals }) });
    if (!saved.ok) throw new Error(`Could not save habits (Google Drive HTTP ${saved.status})`);
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : "Habit save failed" }, { status: 400 }); }
}
