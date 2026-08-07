// playwright.config.ts
// E2E test config. We spin up a fresh server on port 3940 (chosen to
// avoid colliding with the main dev server on 3939). The server
// command builds the dist then runs tsx src/server.ts.
//
// Strategy: single browser (chromium), fresh server per run via
// webServer.webServer. CI caches the Playwright browser under
// ~/.cache/ms-playwright to skip the 100MB download on subsequent
// runs.

import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  testIgnore: ["**/node_modules/**"],
  exclude: ["**/e2e/**"],
  // Generous timeout: in CI the first test pays the cold-start cost
  // (Chromium boot + tsx warmup). 60s per test was too tight.
  timeout: 60_000,
  // Retry once on CI to absorb first-run flakes (server cold boot,
  // chromium warmup). Local runs fail-fast for quick feedback.
  retries: process.env.CI ? 1 : 0,
  fullyParallel: false,
  workers: 1,
  reporter: process.env.CI ? "list" : [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: "http://localhost:3940",
    headless: true,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    // Per-action timeout — protects against hangs in the page
    navigationTimeout: 30_000,
    actionTimeout: 15_000,
  },
  webServer: {
    command: "npm run web:build && npx tsx src/server.ts",
    port: 3940,
    // Reuse an existing server when one is already on the port.
    // - Local dev with `npm run web` running: Playwright skips boot.
    // - CI: the e2e job starts the server manually + waits for
    //   /api/state to respond before invoking playwright, so this
    //   block is a fallback only.
    // - Local dev with no server: Playwright starts one with the
    //   command above.
    reuseExistingServer: true,
    timeout: 120_000,
    env: {
      WEB_BOOT: "1",
      PORT: "3940",
    },
  },
});
