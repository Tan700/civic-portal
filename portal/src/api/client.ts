import createClient, { type Middleware } from "openapi-fetch";
import type { paths, components } from "@/api/generated/schema";
import { CSRF_HEADER_NAME, CSRF_HEADER_VALUE } from "@/lib/bff/csrf";
import { DEFAULT_LOCALE, isSupportedLocale, LOCALE_COOKIE_NAME, type Locale } from "@/i18n/config";
import { normalizeApiError, type NormalizedApiError } from "./errors";
import { createIdempotencyKey } from "@/lib/utils";

export const SESSION_EXPIRED_EVENT = "civic:session-expired";

export class PortalApiError extends Error {
  public readonly normalized: NormalizedApiError;

  constructor(normalized: NormalizedApiError) {
    super(normalized.serverMessage || normalized.code);
    this.name = "PortalApiError";
    this.normalized = normalized;
  }
}

export function getClientLocale(): Locale {
  if (typeof document === "undefined") return DEFAULT_LOCALE;
  const cookieMatch = document.cookie
    .split("; ")
    .find((row) => row.startsWith(`${LOCALE_COOKIE_NAME}=`));
  const cookieVal = cookieMatch?.split("=")[1];
  if (isSupportedLocale(cookieVal)) return cookieVal;

  const docLang = document.documentElement.lang;
  if (isSupportedLocale(docLang)) return docLang;
  return DEFAULT_LOCALE;
}

export function setClientLocaleCookie(locale: Locale) {
  if (typeof document === "undefined") return;
  document.cookie = `${LOCALE_COOKIE_NAME}=${locale}; path=/; max-age=31536000; samesite=lax`;
}

export function emitSessionExpired() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT));
  }
}

const bffMiddleware: Middleware = {
  async onRequest({ request }) {
    const headers = new Headers(request.headers);
    headers.set("Accept-Language", getClientLocale());
    headers.set("X-Request-Id", headers.get("X-Request-Id") || createIdempotencyKey());

    const method = request.method.toUpperCase();
    if (method === "POST" || method === "PUT" || method === "PATCH" || method === "DELETE") {
      headers.set(CSRF_HEADER_NAME, CSRF_HEADER_VALUE);

      const urlPath = new URL(request.url, "http://localhost").pathname;
      const isNonIdempotentReveal = urlPath.endsWith("/reveal-citizen-phone");
      if (!isNonIdempotentReveal && !headers.has("Idempotency-Key")) {
        headers.set("Idempotency-Key", createIdempotencyKey());
      }
    }

    return new Request(request, { headers });
  },
  async onResponse({ response }) {
    if (response.status === 401) {
      emitSessionExpired();
    }
    return response;
  }
};

export const apiClient = createClient<paths>({
  baseUrl: "/api/proxy",
  credentials: "same-origin"
});

apiClient.use(bffMiddleware);

export async function unwrapApiResult<T>(
  promise: Promise<{ data?: T; error?: unknown; response: Response }>
): Promise<T> {
  let result: { data?: T; error?: unknown; response: Response };
  try {
    result = await promise;
  } catch {
    throw new PortalApiError(normalizeApiError({ code: "NETWORK_ERROR" }, 0));
  }

  if (!result.response.ok || result.error !== undefined) {
    throw new PortalApiError(
      normalizeApiError(
        result.error,
        result.response.status,
        result.response.headers.get("retry-after")
      )
    );
  }

  return result.data as T;
}

export type UserProfile = components["schemas"]["User"];
export type BrandingData = components["schemas"]["BrandingResponse"];
export type ClientConfigData = components["schemas"]["ClientConfigResponse"];
export type NotificationsListData = components["schemas"]["NotificationsListResponse"];
export type ReferenceData = components["schemas"]["ReferenceDataResponse"];

async function postAuthEndpoint<T>(path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: "POST",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "Accept-Language": getClientLocale(),
        "X-Request-Id": createIdempotencyKey(),
        [CSRF_HEADER_NAME]: CSRF_HEADER_VALUE
      },
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
  } catch {
    throw new PortalApiError(normalizeApiError({ code: "NETWORK_ERROR" }, 0));
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new PortalApiError(
      normalizeApiError(data, response.status, response.headers.get("retry-after"))
    );
  }
  return data as T;
}

export async function requestOtp(phone: string) {
  return postAuthEndpoint<{ success?: boolean; message?: string; expiresInSeconds?: number }>(
    "/api/auth/otp/request",
    { phone }
  );
}

export async function verifyOtp(phone: string, code: string) {
  return postAuthEndpoint<{ user: UserProfile | null }>("/api/auth/otp/verify", {
    phone,
    code
  });
}

export async function logoutSession() {
  return postAuthEndpoint<{ success: boolean }>("/api/auth/logout");
}

export async function fetchBranding(): Promise<BrandingData> {
  return unwrapApiResult(apiClient.GET("/branding"));
}

export async function fetchMe(): Promise<UserProfile> {
  return unwrapApiResult(apiClient.GET("/me"));
}

export async function updateMyLanguagePreference(language: Locale) {
  return unwrapApiResult(
    apiClient.PATCH("/me/preferences", {
      body: { language }
    })
  );
}

export async function fetchClientConfig(): Promise<ClientConfigData> {
  return unwrapApiResult(apiClient.GET("/config/client"));
}

export async function fetchReferenceData(): Promise<ReferenceData> {
  return unwrapApiResult(apiClient.GET("/reference-data"));
}

export async function fetchNotifications(params?: {
  unreadOnly?: boolean;
  page?: number;
  limit?: number;
}): Promise<NotificationsListData> {
  return unwrapApiResult(
    apiClient.GET("/notifications", {
      params: { query: params }
    })
  );
}

export async function markNotificationRead(id: string) {
  return unwrapApiResult(
    apiClient.PATCH("/notifications/{id}/read", {
      params: { path: { id } }
    })
  );
}

export async function markAllNotificationsRead() {
  return unwrapApiResult(apiClient.POST("/notifications/read-all"));
}
