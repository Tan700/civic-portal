import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { validateCsrfRequest } from "@/lib/bff/csrf";
import { setAuthCookies } from "@/lib/bff/cookies";
import { getApiBaseUrl } from "@/lib/bff/upstream";
import { DEFAULT_LOCALE, isSupportedLocale, LOCALE_COOKIE_NAME } from "@/i18n/config";

export async function POST(request: NextRequest) {
  const csrfError = validateCsrfRequest(request);
  if (csrfError) return csrfError;

  const requestId = request.headers.get("x-request-id") || crypto.randomUUID();
  const cookieLocale = request.cookies.get(LOCALE_COOKIE_NAME)?.value;
  const acceptLanguage =
    request.headers.get("accept-language") ||
    (isSupportedLocale(cookieLocale) ? cookieLocale : DEFAULT_LOCALE);

  let payload: Record<string, unknown>;
  try {
    payload = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { code: "VALIDATION_ERROR", message: "Invalid JSON request body.", requestId },
      { status: 400 }
    );
  }

  // Enforce clientType: PORTAL per integration architecture
  const upstreamBody = {
    phone: payload.phone,
    code: payload.code,
    clientType: "PORTAL" as const
  };

  try {
    const upstream = await fetch(`${getApiBaseUrl()}/auth/otp/verify`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "Accept-Language": acceptLanguage,
        "X-Request-Id": requestId
      },
      body: JSON.stringify(upstreamBody),
      cache: "no-store"
    });

    const data = (await upstream.json().catch(() => null)) as Record<string, unknown> | null;

    if (!upstream.ok || !data) {
      const headers = new Headers();
      const retryAfter = upstream.headers.get("retry-after");
      if (retryAfter) {
        headers.set("Retry-After", retryAfter);
      }
      return NextResponse.json(
        data ?? { code: "UNAUTHORIZED", message: "OTP verification failed.", requestId },
        { status: upstream.status, headers }
      );
    }

    const accessToken = typeof data.accessToken === "string" ? data.accessToken : "";
    const refreshToken = typeof data.refreshToken === "string" ? data.refreshToken : "";
    const expiresIn = typeof data.expiresIn === "number" ? data.expiresIn : 900;

    if (!accessToken || !refreshToken) {
      return NextResponse.json(
        { code: "INTERNAL_ERROR", message: "Authentication response missing tokens.", requestId },
        { status: 502 }
      );
    }

    // Never expose tokens to client JavaScript; return user profile only.
    const response = NextResponse.json({ user: data.user ?? null }, { status: 200 });
    setAuthCookies(response, { accessToken, refreshToken, expiresIn });

    // If user hasn't explicitly chosen a locale cookie yet, sync from profile language
    const userObj = data.user as Record<string, unknown> | undefined;
    if (!cookieLocale && typeof userObj?.language === "string" && isSupportedLocale(userObj.language)) {
      response.cookies.set(LOCALE_COOKIE_NAME, userObj.language, {
        httpOnly: false,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 60 * 60 * 24 * 365
      });
    }

    return response;
  } catch {
    return NextResponse.json(
      { code: "NETWORK_ERROR", message: "Unable to reach backend authentication service.", requestId },
      { status: 503 }
    );
  }
}
