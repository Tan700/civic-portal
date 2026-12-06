export function getApiBaseUrl(): string {
  return (process.env.API_BASE_URL || "http://127.0.0.1:3000/api/v1").replace(/\/+$/, "");
}

export function getMockBaseUrl(): string {
  return (process.env.MOCK_BASE_URL || "http://127.0.0.1:4010").replace(/\/+$/, "");
}

export function getMockedPathPrefixes(): string[] {
  const raw = process.env.MOCKED_PATH_PREFIXES || "";
  return raw
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
    .map((prefix) => (prefix.startsWith("/") ? prefix.replace(/\/+$/, "") : `/${prefix.replace(/\/+$/, "")}`));
}

export function isPathMocked(apiPath: string, mockedPrefixes = getMockedPathPrefixes()): boolean {
  const normalized = apiPath.startsWith("/") ? apiPath : `/${apiPath}`;
  return mockedPrefixes.some(
    (prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`)
  );
}

export function resolveUpstreamUrl(apiPath: string, search = ""): { url: string; isMock: boolean } {
  const normalized = apiPath.startsWith("/") ? apiPath : `/${apiPath}`;
  const isMock = isPathMocked(normalized);
  const baseUrl = isMock ? getMockBaseUrl() : getApiBaseUrl();
  const query = search ? (search.startsWith("?") ? search : `?${search}`) : "";
  return {
    url: `${baseUrl}${normalized}${query}`,
    isMock
  };
}
