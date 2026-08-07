// playwright.config.ts
// E2E test config for the local web UI. We hit the dev server on
// port 3939 (started by `npm run web:dev`) or use a built dist via
// `npm run web`.
//
// Strategy: run a single browser (chromium), start a fresh server
// per worker (webServer.webServer), point tests at the dev URL.
// Skip browser install if the binary is missing — CI can pre-install.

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
