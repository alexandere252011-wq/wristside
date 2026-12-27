import { getIronSession, type SessionOptions } from "iron-session";
import { cookies } from "next/headers";

export type HealthSession = {
  // Google Health credentials
  accessToken?: string;
  refreshToken?: string;
  expiresAt?: number;
  oauthState?: string;
  // Google Drive app-data credentials, separate from Health scopes
  driveAccessToken?: string;
  driveRefreshToken?: string;
  driveExpiresAt?: number;
  driveOauthState?: string;
};

function sessionOptions(): SessionOptions {
  const password = process.env.SESSION_SECRET;
  if (!password || password.length < 32) {
    throw new Error("SESSION_SECRET must be set and at least 32 characters long");
  }
  return {
    password,
    cookieName: "health_session",
    cookieOptions: {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 60 * 60 * 24 * 90,
    },
  };
}

export async function getSession() {
  return getIronSession<HealthSession>(await cookies(), sessionOptions());
}

export function isDemoOnly() {
  return process.env.DEMO_ONLY === "1" || process.env.DEMO_ONLY === "true";
}

export function isConfigured() {
  if (isDemoOnly()) return false;
  return Boolean(
    process.env.GOOGLE_CLIENT_ID &&
      process.env.GOOGLE_CLIENT_SECRET &&
      process.env.SESSION_SECRET &&
      process.env.SESSION_SECRET.length >= 32,
  );
}
