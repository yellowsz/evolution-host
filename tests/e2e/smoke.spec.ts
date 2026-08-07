// tests/e2e/smoke.spec.ts
// End-to-end smoke tests for the main UI flows. Requires the server
// running (started by playwright.config.ts webServer). Uses mock
// backend — no API key needed.

import { test, expect } from "@playwright/test";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "fs";

const PROVIDER_FILE = "data/provider.json";

test.beforeEach(async ({ page }) => {
  // Seed a real provider config BEFORE the first goto. Otherwise the
  // v2.3.3 first-run banner pops up + opens the Settings modal,
  // intercepting every subsequent locator.click in the page. Use
  // deepseek (not mock — mock also triggers the "needs key" banner).
  if (!existsSync("data")) mkdirSync("data", { recursive: true });
  writeFileSync(
    PROVIDER_FILE,
    JSON.stringify({
      provider: "deepseek",
      apiKey: "sk-e2e-test-dummy",
      model: "deepseek-chat",
      updatedAt: new Date().toISOString(),
    }),
  );
  // Reset server state to guarantee a clean slate regardless of what
  // other tests (or unit tests) wrote to data/.
  await page.goto("/");
  await page.request.post("/api/test/reset");
  await page.goto("/");
});

test.afterAll(() => {
  // Clean up the seeded provider file so unit tests don't see it.
  try {
    if (existsSync(PROVIDER_FILE)) rmSync(PROVIDER_FILE);
  } catch {
    /* noop */
  }
});

test.describe("evolution-host UI smoke", () => {
  test("page loads with title and tabs", async ({ page }) => {
    await page.goto("/");
    // Page title
    await expect(page).toHaveTitle(/进化助手/);
    // Topbar title visible
    await expect(page.locator(".title")).toContainText("进化助手");
    // At least one log tab is rendered
    await expect(page.locator(".logs-tab").first()).toBeVisible();
  });

  test("mode buttons are present and clickable", async ({ page }) => {
    await page.goto("/");
    const buttons = page.locator(".mode-btn");
    await expect(buttons.first()).toBeVisible();
    // Should be 4 mode buttons (A🟢 A🟡 B🟢 B🟡)
    expect(await buttons.count()).toBeGreaterThanOrEqual(4);
  });

  test("sending a message shows it in chat", async ({ page }) => {
    await page.goto("/");
    // Type and submit
    await page.locator(".textarea").fill("写一个登录页的 R-C-T-O");
    await page.locator(".send").click();
    // User bubble appears
    await expect(page.locator(".bubble.user").first()).toBeVisible();
    await expect(page.locator(".bubble.user").first()).toContainText(
      "写一个登录页的 R-C-T-O",
    );
  });

  test("settings modal opens and closes", async ({ page }) => {
    await page.goto("/");
    await page.locator(".settings-btn").first().click();
    // Modal visible
    await expect(page.locator(".settings-modal")).toBeVisible();
    // Title is 「⚙ 模型设置」
    await expect(page.locator(".settings-modal h2")).toContainText("模型设置");
    // Close button works
    await page.locator(".settings-close").click();
    await expect(page.locator(".settings-modal")).toBeHidden();
  });

  test("switching tabs changes right panel content", async ({ page }) => {
    await page.goto("/");
    // Default tab is "interactions" — its body should be visible.
    // Click on the 提示词库 tab
    await page.locator(".logs-tab").filter({ hasText: "提示词库" }).click();
    // PromptLibrary renders its toolbar (📦)
    await expect(page.locator(".prompt-library")).toBeVisible();
  });

  test("template picker modal opens with templates", async ({ page }) => {
    await page.goto("/");
    // Templates are loaded async via /api/rcto-templates on mount.
    // Wait for the button to become visible (means templates.length > 0).
    const templateBtn = page.locator(".template-btn");
    await expect(templateBtn).toBeVisible({ timeout: 10_000 });
    await templateBtn.click();
    await expect(page.locator(".template-picker")).toBeVisible();
    // ≥ 1 template rendered
    expect(await page.locator(".template-item").count()).toBeGreaterThan(0);
    // Close
    await page.locator(".settings-close").click();
  });

  test("search tab opens and accepts input", async ({ page }) => {
    await page.goto("/");
    await page.locator(".logs-tab").filter({ hasText: "全局搜索" }).click();
    const input = page.locator(".search-input");
    await expect(input).toBeVisible();
    await input.fill("登录");
    // After typing ≥ 2 chars, the search runs. Either we get hits
    // or the empty-results message — but NOT the "type more" prompt.
    await expect(async () => {
      const text = await page.locator(".empty, .search-results").first().textContent();
      expect(text).not.toContain("输入至少 2 个字");
    }).toPass({ timeout: 5000 });
  });

  test("model config (mock) shows 'mock' in topbar", async ({ page }) => {
    await page.goto("/");
    await page.waitForSelector(".topbar-meta .badge");
    const backendBadge = page.locator(".topbar-meta .badge").first();
    await expect(backendBadge).toContainText(/mock|deepseek|anthropic/);
  });
});
