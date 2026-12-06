import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { validateCsrfRequest } from "@/lib/bff/csrf";
import { ACCESS_TOKEN_COOKIE, clearAuthCookies, REFRESH_TOKEN_COOKIE } from "@/lib/bff/cookies";
import { getApiBaseUrl } from "@/lib/bff/upstream";

export async function POST(request: NextRequest) {
  const csrfError = validateCsrfRequest(request);
  if (csrfError) return csrfError;

  const requestId = request.headers.get("x-request-id") || crypto.randomUUID();
  const accessToken = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;
  const refreshToken = request.cookies.get(REFRESH_TOKEN_COOKIE)?.value;

  if (accessToken) {
    try {
      await fetch(`${getApiBaseUrl()}/auth/logout`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
          "X-Request-Id": requestId
        },
        body: JSON.stringify(refreshToken ? { refreshToken } : {}),
        cache: "no-store"
      });
    } catch {
      // Best-effort upstream logout; cookies are always cleared below.
    }
  }

  const response = NextResponse.json({ success: true }, { status: 200 });
  clearAuthCookies(response);
  return response;
}
