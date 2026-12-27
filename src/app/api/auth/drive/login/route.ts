import { NextResponse } from "next/server";
import { buildDriveAuthUrl } from "@/lib/drive-oauth";
import { getSession, isConfigured } from "@/lib/session";

export async function GET() {
  if (!isConfigured()) {
    return NextResponse.json({ error: "Sign-in is not configured" }, { status: 500 });
  }
  const session = await getSession();
  if (!session.refreshToken && !session.accessToken) {
    return NextResponse.redirect("/");
  }
  session.driveOauthState = crypto.randomUUID();
  await session.save();
  return NextResponse.redirect(buildDriveAuthUrl(session.driveOauthState));
}
