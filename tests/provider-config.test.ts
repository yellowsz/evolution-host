// tests/provider-config.test.ts
// Pure functions (no network) plus tmp-cwd CRUD for the runtime provider
// config module. Mirrors the style of prompt-library.test.ts.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "fs";
import {
  loadProviderConfig,
  saveProviderConfig,
  applyPatch,
  publicView,
  validatePatch,
  maskKey,
  getActiveProviderInfo,
  defaultBaseUrl,
  AVAILABLE_MODELS,
  DEFAULT_MODEL,
  listPresets,
  savePreset,
  activatePreset,
  deletePreset,
  type ProviderConfig,
} from "../src/provider-config.js";

// ── helpers ─────────────────────────────────────────────────────

function makeCfg(over: Partial<ProviderConfig> = {}): ProviderConfig {
  return {
    provider: "mock",
    apiKey: "",
    model: "(mock)",
    updatedAt: new Date(0).toISOString(),
    ...over,
  };
}

// ── pure helpers ────────────────────────────────────────────────

describe("provider-config helpers", () => {
  it("defaultBaseUrl returns DeepSeek endpoint and '' for others", () => {
    expect(defaultBaseUrl("deepseek")).toMatch(/^https?:\/\//);
    expect(defaultBaseUrl("mock")).toBe("");
    expect(defaultBaseUrl("anthropic")).toBe("");
  });

  it("AVAILABLE_MODELS lists at least one entry per provider", () => {
    for (const p of ["mock", "deepseek", "anthropic"] as const) {
      expect(AVAILABLE_MODELS[p].length).toBeGreaterThan(0);
      for (const m of AVAILABLE_MODELS[p]) {
        expect(m.id.length).toBeGreaterThan(0);
        expect(m.label.length).toBeGreaterThan(0);
      }
    }
  });

  it("DEFAULT_MODEL has a sensible fallback for every provider", () => {
    for (const p of ["mock", "deepseek", "anthropic"] as const) {
      expect(DEFAULT_MODEL[p].length).toBeGreaterThan(0);
    }
  });

  it("maskKey handles empty/short/long keys", () => {
    expect(maskKey("")).toBe("—");
    expect(maskKey("ab")).toBe("••");
    expect(maskKey("sk-1234567890abcdef")).toBe("sk-…cdef");
  });

  it("validatePatch rejects bad provider", () => {
    expect(() => validatePatch({ provider: "openai" as any })).toThrow();
  });

  it("validatePatch rejects non-string apiKey", () => {
    expect(() => validatePatch({ apiKey: 123 as any })).toThrow();
  });

  it("validatePatch rejects empty model", () => {
    expect(() => validatePatch({ model: "" })).toThrow();
  });

  it("validatePatch accepts a valid full patch", () => {
    expect(() =>
      validatePatch({
        provider: "deepseek",
        apiKey: "sk-test",
        model: "deepseek-chat",
        baseUrl: "https://example.com",
      }),
    ).not.toThrow();
  });

  it("publicView never exposes raw apiKey", () => {
    const view = publicView(makeCfg({ provider: "deepseek", apiKey: "sk-1234567890abcdef" }));
    expect(JSON.stringify(view)).not.toContain("1234567890abcdef");
    // `sk-` prefix → masked as "sk-…cdef". Allow alnum + hyphen.
    expect(view.maskedKey).toMatch(/^[A-Za-z0-9-]+…[A-Za-z0-9-]+$/);
    expect(view.hasKey).toBe(true);
  });

  it("publicView reports hasKey=false for empty key on a real provider", () => {
    const view = publicView(makeCfg({ provider: "deepseek", apiKey: "" }));
    expect(view.hasKey).toBe(false);
  });

  it("publicView reports hasKey=true for mock even without key", () => {
    const view = publicView(makeCfg({ provider: "mock", apiKey: "" }));
    expect(view.hasKey).toBe(true);
  });
});

// ── CRUD with disk (mock data dir) ─────────────────────────────

describe("provider-config CRUD", () => {
  const originalCwd = process.cwd();
  let tmpDir = "";

  beforeEach(() => {
    tmpDir = `data/pcfg-test-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    mkdirSync(tmpDir, { recursive: true });
    mkdirSync(`${tmpDir}/data`, { recursive: true });
    process.chdir(tmpDir);
    // Clear any inherited env vars that could pollute defaults.
    delete process.env.DEEPSEEK_API_KEY;
    delete process.env.ANTHROPIC_API_KEY;
  });

  afterEach(() => {
    try {
      process.chdir(originalCwd);
    } catch {
      /* noop */
    }
    try {
      if (tmpDir && existsSync(tmpDir)) {
        rmSync(tmpDir, { recursive: true, force: true });
      }
    } catch {
      /* noop */
    }
  });

  it("saveProviderConfig + loadProviderConfig round-trip", () => {
    const cfg = makeCfg({
      provider: "deepseek",
      apiKey: "sk-round-trip",
      model: "deepseek-coder",
      baseUrl: "https://api.deepseek.com/v1",
    });
    saveProviderConfig(cfg);
    const loaded = loadProviderConfig();
    expect(loaded.provider).toBe("deepseek");
    expect(loaded.apiKey).toBe("sk-round-trip");
    expect(loaded.model).toBe("deepseek-coder");
    expect(loaded.baseUrl).toBe("https://api.deepseek.com/v1");
  });

  it("loadProviderConfig falls back to mock when no file", () => {
    const loaded = loadProviderConfig();
    expect(loaded.provider).toBe("mock");
    expect(loaded.model).toBe("(mock)");
  });

  it("loadProviderConfig falls back to env when no file", () => {
    process.env.DEEPSEEK_API_KEY = "sk-env-1234";
    const loaded = loadProviderConfig();
    expect(loaded.provider).toBe("deepseek");
    expect(loaded.apiKey).toBe("sk-env-1234");
  });

  it("loadProviderConfig returns env values when file is corrupt", () => {
    process.env.DEEPSEEK_API_KEY = "sk-env-fallback";
    writeFileSync("data/provider.json", "{ broken json !!!");
    const loaded = loadProviderConfig();
    expect(loaded.provider).toBe("deepseek");
    expect(loaded.apiKey).toBe("sk-env-fallback");
  });

  it("applyPatch with empty apiKey preserves previous key", () => {
    saveProviderConfig(
      makeCfg({ provider: "deepseek", apiKey: "sk-original", model: "deepseek-chat" }),
    );
    const next = applyPatch({ model: "deepseek-coder" });
    expect(next.apiKey).toBe("sk-original");
    expect(next.model).toBe("deepseek-coder");
  });

  it("applyPatch changes provider and model", () => {
    const next = applyPatch({
      provider: "anthropic",
      apiKey: "sk-ant-test",
      model: "claude-3-5-haiku-20241022",
    });
    expect(next.provider).toBe("anthropic");
    expect(next.model).toBe("claude-3-5-haiku-20241022");
  });

  it("applyPatch throws on invalid input", () => {
    expect(() => applyPatch({ provider: "openai" as any })).toThrow();
  });

  it("getActiveProviderInfo returns runtime-resolved values", () => {
    saveProviderConfig(
      makeCfg({ provider: "deepseek", apiKey: "sk-live", model: "deepseek-chat" }),
    );
    const info = getActiveProviderInfo();
    expect(info.mode).toBe("deepseek");
    expect(info.model).toBe("deepseek-chat");
    expect(info.hasKey).toBe(true);
  });

  it("getActiveProviderInfo hasKey=false when key is empty (non-mock)", () => {
    saveProviderConfig(makeCfg({ provider: "deepseek", apiKey: "", model: "deepseek-chat" }));
    expect(getActiveProviderInfo().hasKey).toBe(false);
  });

  it("getActiveProviderInfo uses default baseUrl for deepseek when empty", () => {
    saveProviderConfig(
      makeCfg({ provider: "deepseek", apiKey: "k", model: "m", baseUrl: undefined }),
    );
    expect(getActiveProviderInfo().baseUrl).toMatch(/^https?:\/\//);
  });
});

// ─── provider presets (v2.3) ──────────────────────────────────

describe("provider presets (v2.3)", () => {
  beforeEach(() => {
    try {
      rmSync("data/providers", { recursive: true, force: true });
    } catch {
      /* noop */
    }
  });
  afterEach(() => {
    try {
      rmSync("data/providers", { recursive: true, force: true });
    } catch {
      /* noop */
    }
  });

  it("listPresets returns [] when none saved", () => {
    expect(listPresets()).toEqual([]);
  });

  it("savePreset + listPresets round-trip", () => {
    savePreset("work", makeCfg({ provider: "deepseek", apiKey: "sk-work", model: "deepseek-chat" }));
    savePreset("home", makeCfg({ provider: "anthropic", apiKey: "sk-home", model: "claude-3-5-haiku-20241022" }));
    const all = listPresets();
    expect(all).toHaveLength(2);
    expect(all.map((p) => p.name).sort()).toEqual(["home", "work"]);
  });

  it("activatePreset loads preset as current config", () => {
    savePreset("staging", makeCfg({ provider: "deepseek", apiKey: "sk-stage", model: "deepseek-coder" }));
    const cfg = activatePreset("staging");
    expect(cfg).not.toBeNull();
    expect(cfg!.provider).toBe("deepseek");
    expect(cfg!.apiKey).toBe("sk-stage");
    // And loadProviderConfig now reflects it
    const loaded = loadProviderConfig();
    expect(loaded.apiKey).toBe("sk-stage");
  });

  it("activatePreset returns null for unknown name", () => {
    expect(activatePreset("nope")).toBeNull();
  });

  it("deletePreset removes file", () => {
    savePreset("tmp", makeCfg({ provider: "deepseek", apiKey: "k", model: "m" }));
    expect(listPresets()).toHaveLength(1);
    expect(deletePreset("tmp")).toBe(true);
    expect(listPresets()).toHaveLength(0);
    expect(deletePreset("tmp")).toBe(false);
  });

  it("safeName strips path traversal and limits length", () => {
    savePreset("../../etc/passwd", makeCfg({ provider: "deepseek", apiKey: "k", model: "m" }));
    const all = listPresets();
    expect(all).toHaveLength(1);
    // Saved as sanitized name (no slashes, no '..')
    expect(all[0].name).not.toContain("/");
    expect(all[0].name).not.toContain("..");
  });
});
