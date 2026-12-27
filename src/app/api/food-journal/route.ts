import { NextRequest, NextResponse } from "next/server";
import { ensureAccessToken } from "@/lib/google-oauth";
import { getSession, isConfigured } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const FILE_NAME = "wristside-food-journal.json";
type FoodNote = { id: string; date: string; meal: string; note: string; createdAt: number };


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
  const query = new URLSearchParams({ spaces: "appDataFolder", q: `name='${FILE_NAME}' and trashed=false`, pageSize: "1", fields: "files(id)" });
  const response = await fetch(`https://www.googleapis.com/drive/v3/files?${query}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
  if (!response.ok) throw await googleError(response, "Finding the private food journal");
  const data = await response.json();
  return typeof data.files?.[0]?.id === "string" ? data.files[0].id : null;
}
export async function GET() {
  try {
    const auth = await authorizedSession();
    if ("error" in auth) return auth.error;
    const id = await getFileId(auth.accessToken);
    if (!id) return NextResponse.json({ entries: [] }, { headers: { "Cache-Control": "private, no-store" } });
    const response = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?alt=media`, { headers: { Authorization: `Bearer ${auth.accessToken}` }, cache: "no-store" });
    if (!response.ok) throw await googleError(response, "Reading the food journal");
    const entries = await response.json();
    if (!Array.isArray(entries)) throw new Error("Food journal data is invalid");
    return NextResponse.json({ entries }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Food journal unavailable" }, { status: 502 });
  }
}
export async function PUT(request: NextRequest) {
  try {
    const origin = request.headers.get("origin");
    if (origin && origin !== new URL(request.url).origin) return NextResponse.json({ error: "forbidden" }, { status: 403 });
    const body = await request.json();
    if (!Array.isArray(body.entries) || body.entries.length > 200) return NextResponse.json({ error: "invalid_entries" }, { status: 400 });
    const entries: FoodNote[] = [];
    for (const entry of body.entries) {
      if (!entry || typeof entry.id !== "string" || typeof entry.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(entry.date) || typeof entry.meal !== "string" || !["Breakfast", "Lunch", "Dinner", "Snack", "Meal"].includes(entry.meal) || typeof entry.note !== "string" || !entry.note.trim() || entry.note.length > 500 || typeof entry.createdAt !== "number") return NextResponse.json({ error: "invalid_entry" }, { status: 400 });
      entries.push({ id: entry.id.slice(0, 100), date: entry.date, meal: entry.meal, note: entry.note.trim(), createdAt: entry.createdAt });
    }
    const auth = await authorizedSession();
    if ("error" in auth) return auth.error;
    let id = await getFileId(auth.accessToken);
    if (!id) {
      const created = await fetch("https://www.googleapis.com/drive/v3/files", { method: "POST", headers: { Authorization: `Bearer ${auth.accessToken}`, "Content-Type": "application/json" }, body: JSON.stringify({ name: FILE_NAME, mimeType: "application/json", parents: ["appDataFolder"] }) });
      if (!created.ok) throw await googleError(created, "Creating private food journal storage");
      const metadata = await created.json();
      if (typeof metadata.id !== "string" || !metadata.id) throw new Error("Google Drive returned an invalid file ID");
      id = metadata.id;
    }
    if (typeof id !== "string" || !id) throw new Error("Google Drive returned an invalid file ID");
    const fileId: string = id;
    const saved = await fetch(`https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(fileId)}?uploadType=media`, { method: "PATCH", headers: { Authorization: `Bearer ${auth.accessToken}`, "Content-Type": "application/json" }, body: JSON.stringify(entries) });
    if (!saved.ok) throw await googleError(saved, "Saving the food journal");
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Food journal save failed" }, { status: 502 });
  }
}
