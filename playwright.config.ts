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
  timeout: 30_000,
  fullyParallel: false,
  workers: 1,
  reporter: process.env.CI ? "list" : [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: "http://localhost:3940",
    headless: true,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "npm run web:build && npx tsx src/server.ts",
    port: 3940,
    timeout: 60_000,
    reuseExistingServer: !process.env.CI,
    env: {
      WEB_BOOT: "1",
      PORT: "3940",
    },
  },
});
