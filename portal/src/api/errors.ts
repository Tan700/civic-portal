import type { components } from "@/api/generated/schema";

export type ApiErrorResponse = components["schemas"]["ErrorResponse"];

export const KNOWN_ERROR_CODES = new Set([
  "UNAUTHORIZED",
  "FORBIDDEN",
  "FORBIDDEN_WARD",
  "FORBIDDEN_CROSS_TENANT",
  "NOT_FOUND",
  "VALIDATION_ERROR",
  "INVALID_TRANSITION",
  "INVALID_REASON_CODE",
  "INVALID_TARGET_WARD",
  "FORWARD_LIMIT_REACHED",
  "GEOFENCE_BREACH",
  "MOCK_LOCATION_REJECTED",
  "MISSING_EVIDENCE",
  "FILE_REQUIRED",
  "INVALID_ACTION",
  "INVALID_ASSIGNEE",
  "INVALID_METADATA",
  "INVALID_SETTING_SHAPE",
  "DEVICE_NOT_FOUND",
  "DEVICE_REVOKED",
  "DEVICE_PENDING_APPROVAL",
  "DEVICE_REGISTRATION_REQUIRED",
  "DEVICE_MISMATCH",
  "TOO_MANY_REQUESTS",
  "CONCURRENT_REQUEST",
  "IDEMPOTENCY_KEY_REUSED",
  "INTERNAL_ERROR",
  "NETWORK_ERROR",
  "CSRF_ERROR"
]);

export interface NormalizedApiError {
  status: number;
  code: string;
  messageKey: string;
  serverMessage?: string;
  requestId: string;
  retryAfterSeconds?: number;
}

export function normalizeApiError(
  payload: unknown,
  status: number,
  retryAfterHeader?: string | null
): NormalizedApiError {
  const record =
    payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {};

  const rawCode = typeof record.code === "string" ? record.code : "";
  const code = rawCode || (status === 429 ? "TOO_MANY_REQUESTS" : status === 403 ? "FORBIDDEN" : "UNKNOWN");
  const messageKey = KNOWN_ERROR_CODES.has(code) ? `errors.${code}` : "errors.UNKNOWN";
  const serverMessage = typeof record.message === "string" ? record.message : undefined;
  const requestId = typeof record.requestId === "string" ? record.requestId : "unavailable";

  let retryAfterSeconds: number | undefined;
  if (retryAfterHeader) {
    const parsed = Number.parseInt(retryAfterHeader, 10);
    if (!Number.isNaN(parsed) && parsed > 0) {
      retryAfterSeconds = parsed;
    }
  }

  return {
    status,
    code,
    messageKey,
    serverMessage,
    requestId,
    retryAfterSeconds
  };
}
