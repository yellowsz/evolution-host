// tests/provider.test.ts
// Provider selection has moved to runtime config (`src/provider-config.ts`)
// — env vars are now only a *fallback* when `data/provider.json` is
// absent. We verify:
//   - provider-config module exposes the right surface
//   - host.ts dispatches on the runtime provider, not a constant
//   - server exposes apiMode/model + provider CRUD endpoints
//   - .env.example documents the env fallback

import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "fs";

// ── provider-config surface ─────────────────────────────────────

describe("provider-config module", () => {
  it("exports the expected functions", async () => {
    const mod = await import("../src/provider-config.js");
    expect(typeof mod.loadProviderConfig).toBe("function");
    expect(typeof mod.saveProviderConfig).toBe("function");
    expect(typeof mod.applyPatch).toBe("function");
    expect(typeof mod.publicView).toBe("function");
    expect(typeof mod.testActiveProvider).toBe("function");
    expect(typeof mod.maskKey).toBe("function");
    expect(mod.AVAILABLE_MODELS).toBeTruthy();
  });

  it("AVAILABLE_MODELS covers all three providers", async () => {
    const { AVAILABLE_MODELS } = await import("../src/provider-config.js");
    for (const p of ["mock", "deepseek", "anthropic"] as const) {
      expect(AVAILABLE_MODELS[p].length).toBeGreaterThan(0);
    }
  });
});

// ── host.ts reads runtime config ────────────────────────────────

describe("host live dispatch (runtime provider)", () => {
  it("DeepSeek URL defaults to api.deepseek.com/v1", () => {
    // After the runtime-config refactor, the URL lives in
    // src/provider-config.ts (DEFAULT_BASE_URLS) and host.ts reads it
    // via `defaultBaseUrl("deepseek")`. Verify both ends.
    const pcfg = readFileSync("src/provider-config.ts", "utf-8");
    expect(pcfg).toContain("https://api.deepseek.com/v1");
    const host = readFileSync("src/host.ts", "utf-8");
    expect(host).toMatch(/defaultBaseUrl\(["']deepseek["']\)/);
  });

  it("DeepSeek branch sends Authorization: Bearer header", () => {
    const src = readFileSync("src/host.ts", "utf-8");
    expect(src).toMatch(/Authorization.*Bearer/);
  });

  it("DeepSeek dispatch block exists and embeds 'system' role", () => {
    const src = readFileSync("src/host.ts", "utf-8");
    // New code uses a local `const backendMode = providerCfg.provider`
    // and dispatches on that — verify the DeepSeek branch still has the
    // OpenAI-style "system" message role.
    const re = /if\s*\(\s*backendMode\s*===\s*["']deepseek["']\s*\)\s*\{/;
    const m = re.exec(src);
    expect(m, "DeepSeek dispatch block not found").toBeTruthy();
    if (!m) return;
    const slice = src.slice(m.index, m.index + 1200);
    expect(slice).toMatch(/role:\s*["']system["']/);
  });

  it("Anthropic dispatch block exists and uses system: prompt", () => {
    const src = readFileSync("src/host.ts", "utf-8");
    const re = /else\s+if\s*\(\s*backendMode\s*===\s*["']anthropic["']/;
    const m = re.exec(src);
    expect(m, "Anthropic dispatch block not found").toBeTruthy();
    if (!m) return;
    const slice = src.slice(m.index, m.index + 800);
    expect(slice).toMatch(/system:\s*prompt/);
  });

  it("host loads provider config on every request (no module-level constants)", () => {
    const src = readFileSync("src/host.ts", "utf-8");
    // Each branch must call loadProviderConfig (or receive providerCfg)
    expect((src.match(/loadProviderConfig\(\)/g) ?? []).length).toBeGreaterThanOrEqual(2);
  });

  it("Anthropic SDK still imported (legacy fallback intact)", () => {
    const src = readFileSync("src/host.ts", "utf-8");
    expect(src).toMatch(/from\s+["']@anthropic-ai\/sdk["']/);
  });

  it("BACKEND_MODE / ACTIVE_MODEL are still exported (back-compat shim)", async () => {
    const mod = await import("../src/host.js");
    expect(["mock", "deepseek", "anthropic"]).toContain(mod.BACKEND_MODE);
    expect(typeof mod.ACTIVE_MODEL).toBe("string");
    expect(typeof mod.getBackendMode).toBe("function");
    expect(typeof mod.getActiveModel).toBe("function");
  });
});

// ── server endpoints ────────────────────────────────────────────

describe("server provider endpoints", () => {
  it("createApp is exported", async () => {
    const srv = await import("../src/server.js");
    expect(typeof srv.createApp).toBe("function");
  });

  it("/api/provider routes are wired", () => {
    const src = readFileSync("src/server.ts", "utf-8");
    expect(src).toMatch(/app\.get\(["']\/api\/provider["']/);
    expect(src).toMatch(/app\.patch\(["']\/api\/provider["']/);
    expect(src).toMatch(/app\.post\(["']\/api\/provider\/test["']/);
  });
});

// ── .env.example still documents env fallback ───────────────────

describe(".env.example documents provider set", () => {
  it("lists DEEPSEEK_API_KEY + ANTHROPIC_API_KEY + DEEPSEEK_MODEL", () => {
    expect(existsSync(".env.example")).toBe(true);
    const txt = readFileSync(".env.example", "utf-8");
    expect(txt).toContain("DEEPSEEK_API_KEY");
    expect(txt).toContain("ANTHROPIC_API_KEY");
    expect(txt).toContain("DEEPSEEK_MODEL");
  });

  it(".env is gitignored", () => {
    const g = readFileSync(".gitignore", "utf-8");
    expect(g).toContain(".env");
  });

  it("data/provider.json is gitignored", () => {
    const g = readFileSync(".gitignore", "utf-8");
    expect(g).toContain("data/provider.json");
  });
});
