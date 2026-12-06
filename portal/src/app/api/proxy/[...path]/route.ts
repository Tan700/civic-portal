import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { validateCsrfRequest } from "@/lib/bff/csrf";
import {
  ACCESS_TOKEN_COOKIE,
  clearAuthCookies,
  REFRESH_TOKEN_COOKIE,
  setAuthCookies
} from "@/lib/bff/cookies";
import { refreshTokensSingleFlight } from "@/lib/bff/refresh";
import { resolveUpstreamUrl } from "@/lib/bff/upstream";
import { DEFAULT_LOCALE, isSupportedLocale, LOCALE_COOKIE_NAME } from "@/i18n/config";

const PUBLIC_PROXY_PATHS = new Set(["/branding"]);

function buildUpstreamHeaders(
  request: NextRequest,
  requestId: string,
  acceptLanguage: string,
  accessToken?: string
): Headers {
  const headers = new Headers();
  headers.set("Accept", request.headers.get("accept") || "application/json");
  headers.set("Accept-Language", acceptLanguage);
  headers.set("X-Request-Id", requestId);

  if (accessToken) {
    headers.set("Authorization", `Bearer ${accessToken}`);
  }

  const contentType = request.headers.get("content-type");
  if (contentType) {
    headers.set("Content-Type", contentType);
  }

  const idempotencyKey = request.headers.get("idempotency-key");
  if (idempotencyKey) {
    headers.set("Idempotency-Key", idempotencyKey);
  }

  const ifNoneMatch = request.headers.get("if-none-match");
  if (ifNoneMatch) {
    headers.set("If-None-Match", ifNoneMatch);
  }

  // Never forward browser Cookie header to upstream backend.
  return headers;
}

async function handleProxy(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  const csrfError = validateCsrfRequest(request);
  if (csrfError) return csrfError;

  const { path: pathSegments } = await context.params;
  const apiPath = `/${(pathSegments || []).join("/")}`;
  const isPublicPath = PUBLIC_PROXY_PATHS.has(apiPath);

  const requestId = request.headers.get("x-request-id") || crypto.randomUUID();
  const cookieLocale = request.cookies.get(LOCALE_COOKIE_NAME)?.value;
  const acceptLanguage =
    request.headers.get("accept-language") ||
    (isSupportedLocale(cookieLocale) ? cookieLocale : DEFAULT_LOCALE);

  let accessToken = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;
  const refreshToken = request.cookies.get(REFRESH_TOKEN_COOKIE)?.value;
  let rotatedTokens: { accessToken: string; refreshToken: string; expiresIn: number } | null = null;

  if (!isPublicPath && !accessToken && refreshToken) {
    const refreshed = await refreshTokensSingleFlight(refreshToken, requestId, acceptLanguage);
    if (!refreshed.ok) {
      const response = NextResponse.json(refreshed.errorBody, { status: 401 });
      clearAuthCookies(response);
      return response;
    }
    accessToken = refreshed.accessToken;
    rotatedTokens = {
      accessToken: refreshed.accessToken,
      refreshToken: refreshed.refreshToken,
      expiresIn: refreshed.expiresIn
    };
  }

  if (!isPublicPath && !accessToken) {
    return NextResponse.json(
      { code: "UNAUTHORIZED", message: "Authentication required.", requestId },
      { status: 401 }
    );
  }

  const bodyBuffer =
    request.method === "GET" || request.method === "HEAD"
      ? undefined
      : await request.arrayBuffer();

  const { url } = resolveUpstreamUrl(apiPath, request.nextUrl.search);

  const forwardOnce = async (token?: string) => {
    return fetch(url, {
      method: request.method,
      headers: buildUpstreamHeaders(request, requestId, acceptLanguage, token),
      body: bodyBuffer && bodyBuffer.byteLength > 0 ? bodyBuffer : undefined,
      cache: "no-store"
    });
  };

  let upstream: Response;
  try {
    upstream = await forwardOnce(accessToken);
  } catch {
    return NextResponse.json(
      { code: "NETWORK_ERROR", message: "Unable to reach upstream API.", requestId },
      { status: 503 }
    );
  }

  // On 401, attempt single-flight refresh once and retry the upstream call.
  if (upstream.status === 401 && !isPublicPath && refreshToken && !rotatedTokens) {
    const refreshed = await refreshTokensSingleFlight(refreshToken, requestId, acceptLanguage);
    if (!refreshed.ok) {
      const errorData = await upstream.json().catch(() => refreshed.errorBody);
      const response = NextResponse.json(errorData, { status: 401 });
      clearAuthCookies(response);
      return response;
    }

    rotatedTokens = {
      accessToken: refreshed.accessToken,
      refreshToken: refreshed.refreshToken,
      expiresIn: refreshed.expiresIn
    };

    try {
      upstream = await forwardOnce(refreshed.accessToken);
    } catch {
      return NextResponse.json(
        { code: "NETWORK_ERROR", message: "Unable to reach upstream API after refresh.", requestId },
        { status: 503 }
      );
    }
  }

  const responseHeaders = new Headers();
  const passthroughHeaders = ["content-type", "retry-after", "etag", "cache-control"];
  for (const name of passthroughHeaders) {
    const value = upstream.headers.get(name);
    if (value) responseHeaders.set(name, value);
  }

  const upstreamBuffer = await upstream.arrayBuffer();
  const response = new NextResponse(upstream.status === 204 || upstream.status === 304 ? null : upstreamBuffer, {
    status: upstream.status,
    headers: responseHeaders
  });

  if (rotatedTokens) {
    setAuthCookies(response, rotatedTokens);
  } else if (upstream.status === 401 && !isPublicPath) {
    clearAuthCookies(response);
  }

  return response;
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return handleProxy(request, context);
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return handleProxy(request, context);
}

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return handleProxy(request, context);
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return handleProxy(request, context);
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return handleProxy(request, context);
}
