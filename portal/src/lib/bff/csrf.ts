import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";

export const CSRF_HEADER_NAME = "x-portal-csrf";
export const CSRF_HEADER_VALUE = "1";

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function isMutatingMethod(method: string): boolean {
  return MUTATING_METHODS.has(method.toUpperCase());
}

function getExpectedOrigin(request: NextRequest): string {
  const forwardedHost = request.headers.get("x-forwarded-host");
  const host = forwardedHost || request.headers.get("host");
  const proto =
    request.headers.get("x-forwarded-proto") ||
    request.nextUrl.protocol.replace(":", "") ||
    "http";

  if (host) {
    return `${proto}://${host}`;
  }
  return request.nextUrl.origin;
}

export function validateCsrfRequest(request: NextRequest): NextResponse | null {
  if (!isMutatingMethod(request.method)) {
    return null;
  }

  const requestId = request.headers.get("x-request-id") || crypto.randomUUID();
  const csrfHeader = request.headers.get(CSRF_HEADER_NAME);
  if (csrfHeader !== CSRF_HEADER_VALUE) {
    return NextResponse.json(
      {
        code: "CSRF_ERROR",
        message: "Missing or invalid CSRF protection header.",
        requestId
      },
      { status: 403 }
    );
  }

  const expectedOrigin = getExpectedOrigin(request);
  const origin = request.headers.get("origin");
  const referer = request.headers.get("referer");

  let callerOrigin: string | null = origin;
  if (!callerOrigin && referer) {
    try {
      callerOrigin = new URL(referer).origin;
    } catch {
      callerOrigin = null;
    }
  }

  if (!callerOrigin || callerOrigin !== expectedOrigin) {
    return NextResponse.json(
      {
        code: "CSRF_ERROR",
        message: "Origin verification failed for mutating request.",
        requestId
      },
      { status: 403 }
    );
  }

  return null;
}
