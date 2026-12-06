import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { validateCsrfRequest } from "@/lib/bff/csrf";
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

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { code: "VALIDATION_ERROR", message: "Invalid JSON request body.", requestId },
      { status: 400 }
    );
  }

  try {
    const upstream = await fetch(`${getApiBaseUrl()}/auth/otp/request`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "Accept-Language": acceptLanguage,
        "X-Request-Id": requestId
      },
      body: JSON.stringify(body),
      cache: "no-store"
    });

    const data = await upstream.json().catch(() => ({
      code: "INTERNAL_ERROR",
      message: "Unexpected response from authentication server.",
      requestId
    }));

    const headers = new Headers();
    const retryAfter = upstream.headers.get("retry-after");
    if (retryAfter) {
      headers.set("Retry-After", retryAfter);
    }

    return NextResponse.json(data, { status: upstream.status, headers });
  } catch {
    return NextResponse.json(
      { code: "NETWORK_ERROR", message: "Unable to reach backend authentication service.", requestId },
      { status: 503 }
    );
  }
}
