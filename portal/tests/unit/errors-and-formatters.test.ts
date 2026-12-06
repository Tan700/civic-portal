import { describe, expect, it } from "vitest";
import { normalizeApiError } from "@/api/errors";
import { formatDateDDMMYYYY, formatDateTimeDDMMYYYY } from "@/i18n/formatters";

describe("Error normalization", () => {
  it("maps known backend error codes and preserves requestId", () => {
    const err = normalizeApiError(
      {
        code: "FORBIDDEN_WARD",
        message: "Outside ward",
        requestId: "req-1234"
      },
      403
    );

    expect(err.code).toBe("FORBIDDEN_WARD");
    expect(err.messageKey).toBe("errors.FORBIDDEN_WARD");
    expect(err.requestId).toBe("req-1234");
  });

  it("parses Retry-After on 429 responses", () => {
    const err = normalizeApiError(
      {
        code: "TOO_MANY_REQUESTS",
        message: "Slow down",
        requestId: "req-429"
      },
      429,
      "45"
    );

    expect(err.messageKey).toBe("errors.TOO_MANY_REQUESTS");
    expect(err.retryAfterSeconds).toBe(45);
  });

  it("falls back to errors.UNKNOWN for unrecognized codes", () => {
    const err = normalizeApiError({ code: "SOME_FUTURE_CODE", requestId: "req-9" }, 400);
    expect(err.messageKey).toBe("errors.UNKNOWN");
    expect(err.requestId).toBe("req-9");
  });
});

describe("Date formatting", () => {
  it("formats dates as dd/MM/yyyy using Western digits", () => {
    const sample = new Date(2026, 10, 5, 9, 4); // 05/11/2026 09:04 local
    expect(formatDateDDMMYYYY(sample)).toBe("05/11/2026");
    expect(formatDateTimeDDMMYYYY(sample)).toBe("05/11/2026, 09:04");
  });

  it("returns em dash for invalid or empty inputs", () => {
    expect(formatDateDDMMYYYY(null)).toBe("—");
    expect(formatDateDDMMYYYY("invalid-date")).toBe("—");
  });
});
