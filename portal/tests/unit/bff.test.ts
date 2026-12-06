import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { CSRF_HEADER_NAME, CSRF_HEADER_VALUE, validateCsrfRequest } from "@/lib/bff/csrf";
import { resolveUpstreamUrl } from "@/lib/bff/upstream";
import { refreshTokensSingleFlight } from "@/lib/bff/refresh";

describe("BFF CSRF validation", () => {
  it("allows GET requests without CSRF header or Origin", () => {
    const req = new NextRequest("http://127.0.0.1:3001/api/proxy/me", { method: "GET" });
    expect(validateCsrfRequest(req)).toBeNull();
  });

  it("rejects POST requests missing X-Portal-CSRF header", async () => {
    const req = new NextRequest("http://127.0.0.1:3001/api/proxy/me/preferences", {
      method: "PATCH",
      headers: { origin: "http://127.0.0.1:3001", host: "127.0.0.1:3001" }
    });
    const res = validateCsrfRequest(req);
    expect(res).not.toBeNull();
    expect(res?.status).toBe(403);
    const body = await res?.json();
    expect(body.code).toBe("CSRF_ERROR");
  });

  it("rejects POST requests with mismatched Origin", async () => {
    const req = new NextRequest("http://127.0.0.1:3001/api/proxy/me/preferences", {
      method: "POST",
      headers: {
        origin: "https://evil.example",
        host: "127.0.0.1:3001",
        [CSRF_HEADER_NAME]: CSRF_HEADER_VALUE
      }
    });
    const res = validateCsrfRequest(req);
    expect(res).not.toBeNull();
    expect(res?.status).toBe(403);
  });

  it("allows mutating request with matching Origin and X-Portal-CSRF header", () => {
    const req = new NextRequest("http://127.0.0.1:3001/api/proxy/me/preferences", {
      method: "PATCH",
      headers: {
        origin: "http://127.0.0.1:3001",
        host: "127.0.0.1:3001",
        [CSRF_HEADER_NAME]: CSRF_HEADER_VALUE
      }
    });
    expect(validateCsrfRequest(req)).toBeNull();
  });
});

describe("BFF real vs mock upstream routing", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("routes paths to API_BASE_URL by default", () => {
    process.env.API_BASE_URL = "http://127.0.0.1:3000/api/v1";
    process.env.MOCK_BASE_URL = "http://127.0.0.1:4010";
    process.env.MOCKED_PATH_PREFIXES = "";

    const resolved = resolveUpstreamUrl("/me", "?include=all");
    expect(resolved).toEqual({
      url: "http://127.0.0.1:3000/api/v1/me?include=all",
      isMock: false
    });
  });

  it("routes paths matching MOCKED_PATH_PREFIXES to MOCK_BASE_URL", () => {
    process.env.API_BASE_URL = "http://127.0.0.1:3000/api/v1";
    process.env.MOCK_BASE_URL = "http://127.0.0.1:4010";
    process.env.MOCKED_PATH_PREFIXES = "/saved-views, /search";

    expect(resolveUpstreamUrl("/saved-views/123")).toEqual({
      url: "http://127.0.0.1:4010/saved-views/123",
      isMock: true
    });
    expect(resolveUpstreamUrl("/complaints")).toEqual({
      url: "http://127.0.0.1:3000/api/v1/complaints",
      isMock: false
    });
  });
});

describe("BFF single-flight token refresh", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("coalesces concurrent refresh calls for the same refresh token into one upstream request", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          accessToken: "new-access-token",
          refreshToken: "new-refresh-token",
          expiresIn: 900
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    const [r1, r2, r3] = await Promise.all([
      refreshTokensSingleFlight("refresh-token-abc", "req-1", "en"),
      refreshTokensSingleFlight("refresh-token-abc", "req-2", "en"),
      refreshTokensSingleFlight("refresh-token-abc", "req-3", "mr")
    ]);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(r1.ok).toBe(true);
    expect(r2.ok).toBe(true);
    expect(r3.ok).toBe(true);
    if (r1.ok && r2.ok) {
      expect(r1.accessToken).toBe("new-access-token");
      expect(r2.refreshToken).toBe("new-refresh-token");
    }
  });
});
