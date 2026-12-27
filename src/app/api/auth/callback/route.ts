import { NextResponse, type NextRequest } from "next/server";
import { appUrl, exchangeCode } from "@/lib/google-oauth";
import { exchangeDriveCode } from "@/lib/drive-oauth";
import { getSession } from "@/lib/session";

export async function GET(req: NextRequest) {
  const params = req.nextUrl.searchParams;
  const session = await getSession();
  const state = params.get("state");
  const code = params.get("code");
  const error = params.get("error");

  // Drive uses a separate, narrowly-scoped token but the same registered callback URI.
  if (state && state === session.driveOauthState) {
    if (error) {
      session.driveOauthState = undefined;
      await session.save();
      return NextResponse.redirect(`${appUrl()}/?error=${encodeURIComponent(error)}`);
    }
    if (!code) return NextResponse.redirect(`${appUrl()}/?error=Missing%20Drive%20authorization%20code`);
    try {
      const tokens = await exchangeDriveCode(code);
      session.driveAccessToken = tokens.access_token;
      session.driveExpiresAt = Date.now() + tokens.expires_in * 1000;
      if (tokens.refresh_token) session.driveRefreshToken = tokens.refresh_token;
      session.driveOauthState = undefined;
      await session.save();
      return NextResponse.redirect(appUrl());
    } catch (e) {
      return NextResponse.redirect(`${appUrl()}/?error=${encodeURIComponent(e instanceof Error ? e.message : "Drive authorization failed")}`);
    }
  }

  const fail = (msg: string) =>
    NextResponse.redirect(`${appUrl()}/?error=${encodeURIComponent(msg)}`);
  if (error) return fail(error);
  if (!code || !state || state !== session.oauthState) {
    return fail("Sign-in state mismatch, please try again");
  }

  try {
    const tokens = await exchangeCode(code);
    session.accessToken = tokens.access_token;
    session.expiresAt = Date.now() + tokens.expires_in * 1000;
    if (tokens.refresh_token) session.refreshToken = tokens.refresh_token;
    session.oauthState = undefined;
    await session.save();
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Token exchange failed");
  }

  // Authorize Drive separately so its scope is never included in the Health token.
  return NextResponse.redirect(`${appUrl()}/api/auth/drive/login`);
}
