import type { HealthSession } from "./session";
import { appUrl } from "./google-oauth";

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.appdata";
const callbackUri = () => `${appUrl()}/api/auth/callback`;

type TokenResponse = {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  error?: string;
  error_description?: string;
};

export function buildDriveAuthUrl(state: string) {
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!,
    redirect_uri: callbackUri(),
    response_type: "code",
    scope: DRIVE_SCOPE,
    access_type: "offline",
    prompt: "consent",
    state,
  });
  return `${AUTH_URL}?${params}`;
}

async function tokenRequest(body: Record<string, string>): Promise<TokenResponse> {
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      ...body,
    }),
    cache: "no-store",
  });
  const tokens = (await response.json()) as TokenResponse;
  if (!response.ok) {
    throw new Error(`Google Drive authorization failed (${tokens.error ?? response.status}): ${tokens.error_description ?? ""}`);
  }
  return tokens;
}

export function exchangeDriveCode(code: string) {
  return tokenRequest({ code, grant_type: "authorization_code", redirect_uri: callbackUri() });
}

export async function ensureDriveAccessToken(session: HealthSession): Promise<string> {
  if (session.driveAccessToken && session.driveExpiresAt && session.driveExpiresAt - Date.now() > 60_000) {
    return session.driveAccessToken;
  }
  if (!session.driveRefreshToken) throw new Error("Google Drive is not connected. Please sign in again.");
  const tokens = await tokenRequest({
    refresh_token: session.driveRefreshToken,
    grant_type: "refresh_token",
  });
  session.driveAccessToken = tokens.access_token;
  session.driveExpiresAt = Date.now() + tokens.expires_in * 1000;
  if (tokens.refresh_token) session.driveRefreshToken = tokens.refresh_token;
  return tokens.access_token;
}
