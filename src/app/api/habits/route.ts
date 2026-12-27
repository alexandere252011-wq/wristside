import { NextRequest, NextResponse } from "next/server";
import { ensureDriveAccessToken } from "@/lib/drive-oauth";
import { getSession, isConfigured } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const FILE_NAME = "wristside-habits-goals.json";

type Habit = { id: string; name: string; completed: string[] };
type Goal = { id: string; title: string; target: number; progress: number; unit: string };
type SavedData = { habits: Habit[]; goals: Goal[] };

async function auth() {
  if (!isConfigured()) {
    return { error: NextResponse.json({ error: "not_signed_in" }, { status: 401 }) };
  }
  const session = await getSession();
  if (!session.driveRefreshToken && !session.driveAccessToken) {
    return { error: NextResponse.json({ error: "drive_not_connected" }, { status: 401 }) };
  }
  const accessToken = await ensureDriveAccessToken(session);
  await session.save();
  return { accessToken };
}

async function fileId(token: string): Promise<string | null> {
  const query = new URLSearchParams({
    spaces: "appDataFolder",
    q: `name='${FILE_NAME}' and trashed=false`,
    pageSize: "1",
    fields: "files(id)",
  });
  const response = await fetch(`https://www.googleapis.com/drive/v3/files?${query}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`Google Drive HTTP ${response.status}`);
  const data = await response.json();
  return typeof data.files?.[0]?.id === "string" ? data.files[0].id : null;
}

export async function GET() {
  try {
    const authorized = await auth();
    if ("error" in authorized) return authorized.error;

    const id = await fileId(authorized.accessToken);
    if (!id) {
      return NextResponse.json(
        { habits: [], goals: [] },
        { headers: { "Cache-Control": "private, no-store" } },
      );
    }

    const response = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?alt=media`,
      { headers: { Authorization: `Bearer ${authorized.accessToken}` }, cache: "no-store" },
    );
    if (!response.ok) throw new Error(`Could not read habits (Google Drive HTTP ${response.status})`);

    const data = await response.json();
    if (!data || !Array.isArray(data.habits) || !Array.isArray(data.goals)) {
      throw new Error("Saved habit data is invalid");
    }
    return NextResponse.json(data, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Habits unavailable" },
      { status: 502 },
    );
  }
}

export async function PUT(request: NextRequest) {
  try {
    const origin = request.headers.get("origin");
    if (origin && origin !== new URL(request.url).origin) {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }

    const body: unknown = await request.json();
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "invalid_data" }, { status: 400 });
    }

    const candidate = body as { habits?: unknown; goals?: unknown };
    if (
      !Array.isArray(candidate.habits) ||
      !Array.isArray(candidate.goals) ||
      candidate.habits.length > 50 ||
      candidate.goals.length > 50
    ) {
      return NextResponse.json({ error: "invalid_data" }, { status: 400 });
    }

    const habits: Habit[] = [];
    for (const item of candidate.habits) {
      if (!item || typeof item !== "object") {
        return NextResponse.json({ error: "invalid_habit" }, { status: 400 });
      }
      const habit = item as { id?: unknown; name?: unknown; completed?: unknown };
      if (
        typeof habit.id !== "string" ||
        typeof habit.name !== "string" ||
        !habit.name.trim() ||
        habit.name.length > 80 ||
        !Array.isArray(habit.completed)
      ) {
        return NextResponse.json({ error: "invalid_habit" }, { status: 400 });
      }
      const completed = habit.completed
        .filter((date: unknown): date is string =>
          typeof date === "string" && /^\\d{4}-\\d{2}-\\d{2}$/.test(date),
        )
        .slice(-120);
      habits.push({
        id: habit.id.slice(0, 80),
        name: habit.name.trim(),
        completed: [...new Set(completed)],
      });
    }

    const goals: Goal[] = [];
    for (const item of candidate.goals) {
      if (!item || typeof item !== "object") {
        return NextResponse.json({ error: "invalid_goal" }, { status: 400 });
      }
      const goal = item as {
        id?: unknown;
        title?: unknown;
        target?: unknown;
        progress?: unknown;
        unit?: unknown;
      };
      if (
        typeof goal.id !== "string" ||
        typeof goal.title !== "string" ||
        !goal.title.trim() ||
        goal.title.length > 100 ||
        typeof goal.target !== "number" ||
        !Number.isFinite(goal.target) ||
        typeof goal.progress !== "number" ||
        !Number.isFinite(goal.progress)
      ) {
        return NextResponse.json({ error: "invalid_goal" }, { status: 400 });
      }
      const target = Math.max(1, Math.min(100000, Math.round(goal.target)));
      goals.push({
        id: goal.id.slice(0, 80),
        title: goal.title.trim(),
        target,
        progress: Math.max(0, Math.min(target, Math.round(goal.progress))),
        unit: typeof goal.unit === "string" ? goal.unit.slice(0, 20) : "",
      });
    }

    const authorized = await auth();
    if ("error" in authorized) return authorized.error;

    let id = await fileId(authorized.accessToken);
    if (!id) {
      const created = await fetch("https://www.googleapis.com/drive/v3/files", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${authorized.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: FILE_NAME,
          mimeType: "application/json",
          parents: ["appDataFolder"],
        }),
      });
      if (!created.ok) {
        throw new Error(`Could not create habits storage (Google Drive HTTP ${created.status})`);
      }
      const metadata = await created.json();
      if (typeof metadata.id !== "string" || !metadata.id) {
        throw new Error("Google Drive did not return a file ID");
      }
      id = metadata.id as string;
    }

    const savedData: SavedData = { habits, goals };
    const saved = await fetch(
      `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(id)}?uploadType=media`,
      {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${authorized.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(savedData),
      },
    );
    if (!saved.ok) {
      throw new Error(`Could not save habits (Google Drive HTTP ${saved.status})`);
    }

    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Habit save failed" },
      { status: 502 },
    );
  }
}
