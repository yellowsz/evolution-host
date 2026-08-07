// vitest.config.ts
// Excludes Playwright E2E tests (tests/e2e/) so `npm test` only runs
// unit + integration. E2E runs separately via `npm run e2e`.

import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    exclude: ["**/node_modules/**", "**/tests/e2e/**", "**/dist/**"],
  },
});
