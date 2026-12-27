import { NextRequest, NextResponse } from "next/server";
import { ensureDriveAccessToken } from "@/lib/drive-oauth";
import { getSession, isConfigured } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const FILE_NAME = "wristside-school-tasks.json";
type SchoolTask = {
  id: string;
  title: string;
  dueDate: string;
  done: boolean;
  createdAt: number;
};

async function getDriveFileId(accessToken: string): Promise<string | null> {
  const query = new URLSearchParams({
    spaces: "appDataFolder",
    q: `name='${FILE_NAME}' and trashed=false`,
    pageSize: "1",
    fields: "files(id,name)",
  });
  const response = await fetch(`https://www.googleapis.com/drive/v3/files?${query}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });
  if (!response.ok) throw new Error("Google Drive could not be reached");
  const body = await response.json();
  return body.files?.[0]?.id ?? null;
}

async function authorizedSession() {
  if (!isConfigured()) return { error: NextResponse.json({ error: "not_configured" }, { status: 401 }) };
  const session = await getSession();
  if (!session.driveRefreshToken && !session.driveAccessToken) {
    return { error: NextResponse.json({ error: "drive_not_connected" }, { status: 401 }) };
  }
  const accessToken = await ensureDriveAccessToken(session);
  await session.save();
  return { accessToken };
}

export async function GET() {
  try {
    const auth = await authorizedSession();
    if ("error" in auth) return auth.error;
    const fileId = await getDriveFileId(auth.accessToken);
    if (!fileId) return NextResponse.json({ tasks: [] }, { headers: { "Cache-Control": "private, no-store" } });
    const response = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`, {
      headers: { Authorization: `Bearer ${auth.accessToken}` },
      cache: "no-store",
    });
    if (!response.ok) throw new Error("Could not read your saved school checklist");
    const tasks = await response.json();
    if (!Array.isArray(tasks)) throw new Error("Saved school checklist is invalid");
    return NextResponse.json({ tasks }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "School task sync failed";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const origin = request.headers.get("origin");
    if (origin && origin !== new URL(request.url).origin) {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }
    const payload = await request.json();
    if (!Array.isArray(payload.tasks) || payload.tasks.length > 500) {
      return NextResponse.json({ error: "invalid_tasks" }, { status: 400 });
    }
    const tasks: SchoolTask[] = [];
    for (const task of payload.tasks) {
      if (
        !task || typeof task.id !== "string" || typeof task.title !== "string" ||
        task.title.length > 120 || typeof task.dueDate !== "string" ||
        typeof task.done !== "boolean" || typeof task.createdAt !== "number"
      ) return NextResponse.json({ error: "invalid_task" }, { status: 400 });
      tasks.push({
        id: task.id.slice(0, 100),
        title: task.title.trim(),
        dueDate: task.dueDate.slice(0, 10),
        done: task.done,
        createdAt: task.createdAt,
      });
    }

    const auth = await authorizedSession();
    if ("error" in auth) return auth.error;
    let fileId = await getDriveFileId(auth.accessToken);
    if (!fileId) {
      const created = await fetch("https://www.googleapis.com/drive/v3/files", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${auth.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ name: FILE_NAME, mimeType: "application/json", parents: ["appDataFolder"] }),
      });
      if (!created.ok) throw new Error("Could not create private school checklist storage");
      const metadata = await created.json();
      const createdFileId: unknown = metadata.id;
      if (typeof createdFileId !== "string" || !createdFileId) {
        throw new Error("Google Drive returned an invalid school checklist file ID");
      }
      fileId = createdFileId;
    }
    if (!fileId) throw new Error("School checklist file ID is missing");

    const uploaded = await fetch(`https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(fileId)}?uploadType=media`, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${auth.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(tasks),
    });
    if (!uploaded.ok) throw new Error("Could not save your school checklist");
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "School task sync failed";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
