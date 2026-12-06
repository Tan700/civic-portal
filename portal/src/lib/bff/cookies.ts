import type { NextResponse } from "next/server";

export const ACCESS_TOKEN_COOKIE = "civic_access_token";
export const REFRESH_TOKEN_COOKIE = "civic_refresh_token";

const DEFAULT_ACCESS_TTL_SECONDS = 900;
const REFRESH_TTL_SECONDS = 60 * 60 * 24 * 7;

export function getAuthCookieOptions(maxAgeSeconds: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: maxAgeSeconds
  };
}

export function setAuthCookies(
  response: NextResponse,
  tokens: { accessToken: string; refreshToken: string; expiresIn?: number }
) {
  const accessTtl =
    typeof tokens.expiresIn === "number" && tokens.expiresIn > 0
      ? tokens.expiresIn
      : DEFAULT_ACCESS_TTL_SECONDS;

  response.cookies.set(ACCESS_TOKEN_COOKIE, tokens.accessToken, getAuthCookieOptions(accessTtl));
  response.cookies.set(REFRESH_TOKEN_COOKIE, tokens.refreshToken, getAuthCookieOptions(REFRESH_TTL_SECONDS));
}

export function clearAuthCookies(response: NextResponse) {
  response.cookies.set(ACCESS_TOKEN_COOKIE, "", getAuthCookieOptions(0));
  response.cookies.set(REFRESH_TOKEN_COOKIE, "", getAuthCookieOptions(0));
}
