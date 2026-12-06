import crypto from "node:crypto";
import { getApiBaseUrl } from "./upstream";

export interface RefreshSuccess {
  ok: true;
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export interface RefreshFailure {
  ok: false;
  status: number;
  errorBody: {
    code: string;
    message: string;
    requestId: string;
  };
}

export type RefreshResult = RefreshSuccess | RefreshFailure;

const inflightRefreshes = new Map<string, Promise<RefreshResult>>();

function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

async function executeRefresh(
  refreshToken: string,
  requestId: string,
  acceptLanguage: string
): Promise<RefreshResult> {
  const url = `${getApiBaseUrl()}/auth/refresh`;
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "Accept-Language": acceptLanguage,
        "X-Request-Id": requestId
      },
      body: JSON.stringify({ refreshToken }),
      cache: "no-store"
    });

    const data = (await response.json().catch(() => null)) as Record<string, unknown> | null;

    if (!response.ok || !data || typeof data.accessToken !== "string" || typeof data.refreshToken !== "string") {
      return {
        ok: false,
        status: response.status || 401,
        errorBody: {
          code: typeof data?.code === "string" ? data.code : "UNAUTHORIZED",
          message: typeof data?.message === "string" ? data.message : "Session expired",
          requestId: typeof data?.requestId === "string" ? data.requestId : requestId
        }
      };
    }

    return {
      ok: true,
      accessToken: data.accessToken,
      refreshToken: data.refreshToken,
      expiresIn: typeof data.expiresIn === "number" ? data.expiresIn : 900
    };
  } catch {
    return {
      ok: false,
      status: 503,
      errorBody: {
        code: "NETWORK_ERROR",
        message: "Unable to reach authentication service.",
        requestId
      }
    };
  }
}

/**
 * Single-flight refresh: concurrent 401 responses sharing the same refresh token
 * share a single upstream /auth/refresh request so token rotation does not race.
 */
export function refreshTokensSingleFlight(
  refreshToken: string,
  requestId: string,
  acceptLanguage = "en"
): Promise<RefreshResult> {
  const key = hashToken(refreshToken);
  const existing = inflightRefreshes.get(key);
  if (existing) {
    return existing;
  }

  const promise = executeRefresh(refreshToken, requestId, acceptLanguage).finally(() => {
    inflightRefreshes.delete(key);
  });

  inflightRefreshes.set(key, promise);
  return promise;
}
