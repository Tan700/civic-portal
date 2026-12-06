import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { validateCsrfRequest } from "@/lib/bff/csrf";
import { clearAuthCookies, REFRESH_TOKEN_COOKIE, setAuthCookies } from "@/lib/bff/cookies";
import { refreshTokensSingleFlight } from "@/lib/bff/refresh";
import { DEFAULT_LOCALE, isSupportedLocale, LOCALE_COOKIE_NAME } from "@/i18n/config";

export async function POST(request: NextRequest) {
  const csrfError = validateCsrfRequest(request);
  if (csrfError) return csrfError;

  const requestId = request.headers.get("x-request-id") || crypto.randomUUID();
  const refreshToken = request.cookies.get(REFRESH_TOKEN_COOKIE)?.value;

  if (!refreshToken) {
    const response = NextResponse.json(
      { code: "UNAUTHORIZED", message: "Refresh token missing.", requestId },
      { status: 401 }
    );
    clearAuthCookies(response);
    return response;
  }

  const cookieLocale = request.cookies.get(LOCALE_COOKIE_NAME)?.value;
  const acceptLanguage =
    request.headers.get("accept-language") ||
    (isSupportedLocale(cookieLocale) ? cookieLocale : DEFAULT_LOCALE);

  const result = await refreshTokensSingleFlight(refreshToken, requestId, acceptLanguage);
  if (!result.ok) {
    const response = NextResponse.json(result.errorBody, { status: result.status });
    clearAuthCookies(response);
    return response;
  }

  const response = NextResponse.json({ success: true }, { status: 200 });
  setAuthCookies(response, {
    accessToken: result.accessToken,
    refreshToken: result.refreshToken,
    expiresIn: result.expiresIn
  });
  return response;
}
