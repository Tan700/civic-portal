import path from "node:path";
import fs from "node:fs";
import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const SCREENSHOT_DIR = path.resolve(process.cwd(), "screenshots", "stage0");
const VIEWPORTS = [1440, 1024, 390] as const;

function getDevOtpCode(): string {
  // Matches backend/src/modules/auth/authController.ts dev stub ('123456')
  return process.env.TEST_OTP_CODE || "123456";
}

async function assertAxeClean(page: Page, contextLabel: string) {
  const results = await new AxeBuilder({ page }).analyze();
  const seriousOrCritical = results.violations.filter(
    (v) => v.impact === "serious" || v.impact === "critical"
  );
  expect(
    seriousOrCritical,
    `Axe violations on ${contextLabel}: ${JSON.stringify(seriousOrCritical, null, 2)}`
  ).toEqual([]);
}

async function captureResponsiveScreenshots(page: Page, screenName: string, lang: "en" | "mr") {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  for (const width of VIEWPORTS) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(150);
    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(hasOverflow, `Horizontal overflow on ${screenName} (${lang}, ${width}px)`).toBe(false);
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, `${screenName}-${width}-${lang}.png`),
      fullPage: true
    });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
}

async function loginThroughUi(page: Page, phone: string) {
  await page.goto("/login");
  await page.getByLabel(/mobile number|मोबाइल क्रमांक/i).fill(phone);
  await page.getByTestId("request-otp-button").click();
  await page.getByLabel(/verification code|पडताळणी कोड/i).fill(getDevOtpCode());
  await page.getByTestId("verify-otp-button").click();
  await page.waitForURL("**/overview");
}

test.describe("Stage 0 — Real Backend Auth, Shell, Accessibility & i18n", () => {
  test("redirects unauthenticated user to /login, renders branding, passes axe, and captures login screenshots", async ({
    page
  }) => {
    await page.goto("/overview");
    await page.waitForURL("**/login**");

    await expect(page.getByText("Municipal Civic Corporation")).toBeVisible();
    await expect(page.getByText("महानगरपालिका नागरी सेवा")).toBeVisible();

    await assertAxeClean(page, "/login (en)");
    await captureResponsiveScreenshots(page, "login", "en");

    await page.getByTestId("lang-switch-mr").click();
    await expect(page.locator("html")).toHaveAttribute("lang", "mr");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("साइन इन");

    await assertAxeClean(page, "/login (mr)");
    await captureResponsiveScreenshots(page, "login", "mr");
  });

  test("logs in as Ward Officer against real backend, verifies HTTP-only cookies, zero JS tokens, role-gated nav, language persistence, 200% text resize, and screenshots", async ({
    page,
    context
  }) => {
    await loginThroughUi(page, "+919000000101");

    // Ensure English mode first for consistent checks
    const currentLang = await page.locator("html").getAttribute("lang");
    if (currentLang !== "en") {
      await page.getByTestId("lang-switch-en").click();
      await expect(page.locator("html")).toHaveAttribute("lang", "en");
    }

    await expect(page.getByRole("heading", { level: 1 })).toContainText("Ward Officer Sanjay Hegde");

    // Verify cookies are HttpOnly and SameSite=Lax, and zero tokens live in JS storage/cookies
    const cookies = await context.cookies();
    const accessCookie = cookies.find((c) => c.name === "civic_access_token");
    const refreshCookie = cookies.find((c) => c.name === "civic_refresh_token");
    expect(accessCookie).toBeDefined();
    expect(accessCookie?.httpOnly).toBe(true);
    expect(accessCookie?.sameSite).toBe("Lax");
    expect(refreshCookie).toBeDefined();
    expect(refreshCookie?.httpOnly).toBe(true);
    expect(refreshCookie?.sameSite).toBe("Lax");

    const clientStorageAudit = await page.evaluate(() => ({
      documentCookie: document.cookie,
      localStorageLen: window.localStorage.length,
      sessionStorageLen: window.sessionStorage.length
    }));
    expect(clientStorageAudit.documentCookie).not.toContain("civic_access_token");
    expect(clientStorageAudit.documentCookie).not.toContain("civic_refresh_token");
    expect(clientStorageAudit.localStorageLen).toBe(0);
    expect(clientStorageAudit.sessionStorageLen).toBe(0);

    // Role-based sidebar verification for Ward Officer
    const nav = page.getByRole("navigation", { name: "Primary navigation" });
    await expect(nav.getByRole("link", { name: "Inbox" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Review queue" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Devices" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Catalogue" })).toHaveCount(0);
    await expect(nav.getByRole("link", { name: "Audit log" })).toHaveCount(0);

    // Direct navigation to admin-only route renders 403 state
    await page.goto("/admin/catalogue");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Access denied");

    await page.goto("/overview");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Welcome");

    await assertAxeClean(page, "/overview (en)");
    await captureResponsiveScreenshots(page, "overview", "en");

    // Switch to Marathi and confirm persistence across reload (PATCH /me/preferences)
    await page.getByTestId("lang-switch-mr").click();
    await expect(page.locator("html")).toHaveAttribute("lang", "mr");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("स्वागत आहे");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("lang", "mr");

    await assertAxeClean(page, "/overview (mr)");
    await captureResponsiveScreenshots(page, "overview", "mr");

    // Switch back to English and test 200% text scaling with zero horizontal overflow
    await page.getByTestId("lang-switch-en").click();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    const increaseBtn = page.getByRole("button", { name: "Increase text size" });
    while (await increaseBtn.isEnabled()) {
      await increaseBtn.click();
    }
    const overflowAt200 = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(overflowAt200).toBe(false);
    await page.getByRole("button", { name: "Default text size" }).click();

    // Test token refresh via BFF and logout
    const refreshStatus = await page.evaluate(async () => {
      const res = await fetch("/api/auth/refresh", {
        method: "POST",
        headers: { "X-Portal-CSRF": "1" }
      });
      return res.status;
    });
    expect(refreshStatus).toBe(200);

    await page.getByTestId("user-menu-trigger").click();
    await page.getByTestId("logout-button").click();
    await page.waitForURL("**/login**");

    const cookiesAfterLogout = await context.cookies();
    const activeAccessAfterLogout = cookiesAfterLogout.find(
      (c) => c.name === "civic_access_token" && c.value.length > 0
    );
    expect(activeAccessAfterLogout).toBeUndefined();
  });

  test("verifies Commissioner role navigation and accessibility/403/404 pages", async ({ page }) => {
    await loginThroughUi(page, "+919000000002");

    const nav = page.getByRole("navigation", { name: /Primary navigation|मुख्य नेव्हिगेशन/i });
    await expect(nav.getByRole("link", { name: /Flags|तपासणी नोंदी/i })).toBeVisible();
    await expect(nav.getByRole("link", { name: /Audit log|लेखापरीक्षण नोंद/i })).toBeVisible();
    await expect(nav.getByRole("link", { name: /Organisation|संघटना रचना/i })).toBeVisible();

    await page.goto("/accessibility");
    await assertAxeClean(page, "/accessibility");

    await page.goto("/forbidden");
    await assertAxeClean(page, "/forbidden");

    await page.goto("/this-page-does-not-exist");
    await expect(page.getByText("404")).toBeVisible();
    await assertAxeClean(page, "/404");
  });

  test("renders rate-limit countdown message with requestId when OTP request returns 429", async ({
    page
  }) => {
    await page.route("**/api/auth/otp/request", async (route) => {
      await route.fulfill({
        status: 429,
        contentType: "application/json",
        headers: { "Retry-After": "45" },
        body: JSON.stringify({
          code: "TOO_MANY_REQUESTS",
          message: "Rate limit exceeded",
          requestId: "req-e2e-429"
        })
      });
    });

    await page.goto("/login");
    await page.getByTestId("lang-switch-en").click();
    await page.getByLabel(/mobile number/i).fill("+919000000101");
    await page.getByTestId("request-otp-button").click();

    await expect(page.getByTestId("login-api-error")).toContainText("45 seconds");
    await expect(page.getByTestId("login-api-error")).toContainText("req-e2e-429");
  });
});
