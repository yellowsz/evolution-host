// src/provider-config.ts
// Runtime provider configuration. Replaces the old .env-only setup so
// users can switch between Mock / DeepSeek / Anthropic (and pick a
// specific model version) from the web UI without restarting the
// server.
//
// Storage: `data/provider.json`. NOT committed (see .gitignore).
// Fallback chain when the file is absent:
//   1. env var DEEPSEEK_API_KEY → provider=deepseek, model=DEEPSEEK_MODEL
//   2. env var ANTHROPIC_API_KEY → provider=anthropic, model=ANTHROPIC_MODEL
//   3. otherwise → provider=mock

import { existsSync, readFileSync, writeFileSync, mkdirSync, readdirSync, unlinkSync } from "fs";
import { dirname } from "path";

export type ProviderId = "mock" | "deepseek" | "anthropic";

export interface ProviderConfig {
  provider: ProviderId;
  apiKey: string; // never sent back to the browser in clear
  model: string;
  baseUrl?: string; // DeepSeek only; empty ⇒ use default
  updatedAt: string;
}

export interface ProviderInfo {
  mode: ProviderId;
  model: string;
  /** true if an api key is configured and non-empty */
  hasKey: boolean;
  /** effective base URL for this provider (DeepSeek only) */
  baseUrl: string;
}

const FILE = "data/provider.json";

/** Mock never needs a key, so model label is fixed. */
export const AVAILABLE_MODELS: Record<
  ProviderId,
  Array<{ id: string; label: string }>
> = {
  mock: [{ id: "(mock)", label: "内置 Mock（无需 key）" }],
  deepseek: [
    { id: "deepseek-chat", label: "DeepSeek-V3 通用对话" },
    { id: "deepseek-coder", label: "DeepSeek-Coder 代码专用" },
    { id: "deepseek-reasoner", label: "DeepSeek-R1 推理" },
  ],
  anthropic: [
    { id: "claude-3-5-sonnet-20241022", label: "Claude 3.5 Sonnet（推荐）" },
    { id: "claude-3-5-haiku-20241022", label: "Claude 3.5 Haiku（更快）" },
    { id: "claude-3-opus-20240229", label: "Claude 3 Opus（更强）" },
  ],
};

const DEFAULT_BASE_URLS: Record<ProviderId, string> = {
  mock: "",
  deepseek: "https://api.deepseek.com/v1",
  anthropic: "",
};

export function defaultBaseUrl(p: ProviderId): string {
  return DEFAULT_BASE_URLS[p] ?? "";
}

export const DEFAULT_MODEL: Record<ProviderId, string> = {
  mock: "(mock)",
  deepseek: "deepseek-chat",
  anthropic: "claude-3-5-sonnet-20241022",
};

/**
 * Pure helper: derive initial config from environment variables when
 * `data/provider.json` is missing. This keeps the boot path identical
 * to the v2.0 behaviour (env wins) but lets users override at runtime.
 */
function configFromEnv(): ProviderConfig {
  if (process.env.DEEPSEEK_API_KEY) {
    return {
      provider: "deepseek",
      apiKey: process.env.DEEPSEEK_API_KEY,
      model: process.env.DEEPSEEK_MODEL || DEFAULT_MODEL.deepseek,
      baseUrl:
        process.env.DEEPSEEK_BASE_URL || DEFAULT_BASE_URLS.deepseek,
      updatedAt: new Date(0).toISOString(),
    };
  }
  if (
    process.env.ANTHROPIC_API_KEY &&
    process.env.ANTHROPIC_API_KEY !== "sk-ant-..."
  ) {
    return {
      provider: "anthropic",
      apiKey: process.env.ANTHROPIC_API_KEY,
      model: process.env.ANTHROPIC_MODEL || DEFAULT_MODEL.anthropic,
      updatedAt: new Date(0).toISOString(),
    };
  }
  return {
    provider: "mock",
    apiKey: "",
    model: DEFAULT_MODEL.mock,
    updatedAt: new Date(0).toISOString(),
  };
}

/** Load config from disk. Falls back to env-derived defaults. */
export function loadProviderConfig(): ProviderConfig {
  if (!existsSync(FILE)) return configFromEnv();
  try {
    const raw = JSON.parse(readFileSync(FILE, "utf-8")) as ProviderConfig;
    if (
      raw &&
      typeof raw === "object" &&
      (raw.provider === "mock" ||
        raw.provider === "deepseek" ||
        raw.provider === "anthropic") &&
      typeof raw.model === "string"
    ) {
      return {
        provider: raw.provider,
        apiKey: typeof raw.apiKey === "string" ? raw.apiKey : "",
        model: raw.model || DEFAULT_MODEL[raw.provider],
        baseUrl:
          raw.baseUrl ||
          (raw.provider === "deepseek"
            ? DEFAULT_BASE_URLS.deepseek
            : undefined),
        updatedAt: raw.updatedAt || new Date().toISOString(),
      };
    }
  } catch {
    /* fall through to env */
  }
  return configFromEnv();
}

// ─── Provider Presets (v2.3) ───────────────────────────────────
// Save / load named config presets. Useful for users with multiple
// API keys (work vs personal, prod vs staging).

export const PRESETS_DIR = "data/providers";

export interface ProviderPreset {
  name: string;
  provider: ProviderId;
  model: string;
  apiKey: string;
  baseUrl?: string;
  updatedAt: string;
}

function safeName(name: string): string {
  // Trim + reject path traversal. Allowed chars: alphanumeric, _ - .
  // Strip leading dots + collapse ".." to avoid ../../etc/passwd attacks.
  let n = name.trim();
  while (n.startsWith(".") || n.startsWith("/") || n.startsWith("\\")) {
    n = n.slice(1);
  }
  n = n.replace(/[^a-zA-Z0-9_\-.]/g, "_");
  n = n.replace(/\.\.+/g, ".");
  n = n.replace(/^\.+/, "");
  return n.slice(0, 64) || "default";
}

function presetPath(name: string): string {
  return `${PRESETS_DIR}/${safeName(name)}.json`;
}

export function listPresets(): ProviderPreset[] {
  if (!existsSync(PRESETS_DIR)) return [];
  const out: ProviderPreset[] = [];
  for (const f of readdirSync(PRESETS_DIR)) {
    if (!f.endsWith(".json")) continue;
    try {
      const raw = readFileSync(`${PRESETS_DIR}/${f}`, "utf-8");
      const p = JSON.parse(raw) as ProviderPreset;
      if (p && typeof p.name === "string") out.push(p);
    } catch {
      /* skip */
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

export function getPreset(name: string): ProviderPreset | null {
  const p = presetPath(name);
  if (!existsSync(p)) return null;
  try {
    return JSON.parse(readFileSync(p, "utf-8")) as ProviderPreset;
  } catch {
    return null;
  }
}

/** Save current config as a named preset (overwrites if exists). */
export function savePreset(name: string, cfg?: ProviderConfig): ProviderPreset {
  const c = cfg ?? loadProviderConfig();
  const preset: ProviderPreset = {
    name: safeName(name),
    provider: c.provider,
    model: c.model,
    apiKey: c.apiKey,
    baseUrl: c.baseUrl,
    updatedAt: new Date().toISOString(),
  };
  mkdirSync(PRESETS_DIR, { recursive: true });
  writeFileSync(presetPath(name), JSON.stringify(preset, null, 2));
  return preset;
}

export function deletePreset(name: string): boolean {
  const p = presetPath(name);
  if (!existsSync(p)) return false;
  try {
    unlinkSync(p);
  } catch {
    return false;
  }
  return true;
}

/** Load a named preset as the current active config. */
export function activatePreset(name: string): ProviderConfig | null {
  const p = getPreset(name);
  if (!p) return null;
  const cfg: ProviderConfig = {
    provider: p.provider,
    apiKey: p.apiKey,
    model: p.model,
    baseUrl: p.baseUrl,
    updatedAt: new Date().toISOString(),
  };
  saveProviderConfig(cfg);
  return cfg;
}

/** Persist config. Creates `data/` if absent. */
export function saveProviderConfig(cfg: ProviderConfig): void {
  mkdirSync(dirname(FILE), { recursive: true });
  const out: ProviderConfig = {
    ...cfg,
    updatedAt: new Date().toISOString(),
  };
  writeFileSync(FILE, JSON.stringify(out, null, 2));
}

/**
 * Mask an api key for UI display: show only first 3 + last 4 chars.
 * Returns "—" when the key is empty.
 */
export function maskKey(k: string): string {
  if (!k) return "—";
  if (k.length <= 8) return "•".repeat(k.length);
  return `${k.slice(0, 3)}…${k.slice(-4)}`;
}

/**
 * Lightweight projection used by /api/state and the host runtime —
 * avoids callers having to inspect `apiKey` directly.
 */
export function getActiveProviderInfo(): ProviderInfo {
  const cfg = loadProviderConfig();
  return {
    mode: cfg.provider,
    model: cfg.model,
    hasKey: cfg.apiKey.length > 0 || cfg.provider === "mock",
    baseUrl: cfg.baseUrl || DEFAULT_BASE_URLS[cfg.provider] || "",
  };
}

/**
 * Read the live api key for a provider — only safe to use in the
 * server process. Returns "" if no key is configured.
 */
export function getActiveApiKey(provider?: ProviderId): string {
  const cfg = loadProviderConfig();
  if (provider && provider !== cfg.provider) return "";
  return cfg.apiKey;
}

/**
 * Validate a partial update before saving. Throws on bad input.
 * Allowed: provider ∈ enum, apiKey ∈ string (empty ok ⇒ preserve),
 * model ∈ string (non-empty), baseUrl ∈ string or undefined.
 */
export function validatePatch(patch: Partial<ProviderConfig>): void {
  if (
    patch.provider !== undefined &&
    patch.provider !== "mock" &&
    patch.provider !== "deepseek" &&
    patch.provider !== "anthropic"
  ) {
    throw new Error("provider must be 'mock' | 'deepseek' | 'anthropic'");
  }
  if (patch.apiKey !== undefined && typeof patch.apiKey !== "string") {
    throw new Error("apiKey must be a string");
  }
  if (patch.model !== undefined) {
    if (typeof patch.model !== "string" || patch.model.length === 0) {
      throw new Error("model must be a non-empty string");
    }
  }
  if (patch.baseUrl !== undefined && typeof patch.baseUrl !== "string") {
    throw new Error("baseUrl must be a string");
  }
}

/** Apply a partial patch on top of the current config. */
export function applyPatch(patch: Partial<ProviderConfig>): ProviderConfig {
  validatePatch(patch);
  const cur = loadProviderConfig();
  const next: ProviderConfig = {
    provider: patch.provider ?? cur.provider,
    apiKey:
      patch.apiKey !== undefined && patch.apiKey.length > 0
        ? patch.apiKey
        : cur.apiKey,
    model: patch.model ?? cur.model ?? DEFAULT_MODEL[cur.provider],
    baseUrl: patch.baseUrl ?? cur.baseUrl,
    updatedAt: cur.updatedAt,
  };
  saveProviderConfig(next);
  return next;
}

/**
 * Sanitise a ProviderConfig for the wire — never expose raw apiKey.
 */
export function publicView(cfg: ProviderConfig): {
  provider: ProviderId;
  model: string;
  baseUrl: string | undefined;
  maskedKey: string;
  hasKey: boolean;
  updatedAt: string;
} {
  return {
    provider: cfg.provider,
    model: cfg.model,
    baseUrl: cfg.baseUrl,
    maskedKey: maskKey(cfg.apiKey),
    hasKey: cfg.apiKey.length > 0 || cfg.provider === "mock",
    updatedAt: cfg.updatedAt,
  };
}

/**
 * Probe the active provider with a minimal request. For mock returns
 * immediately with `{ ok: true }`. For DeepSeek / Anthropic returns
 * the network outcome (never throws — caller renders the message).
 */
export async function testActiveProvider(): Promise<{
  ok: boolean;
  message: string;
  latencyMs?: number;
}> {
  const cfg = loadProviderConfig();
  const t0 = Date.now();
  if (cfg.provider === "mock") {
    return { ok: true, message: "Mock 后端无需连接，已就绪", latencyMs: 0 };
  }
  if (!cfg.apiKey) {
    return {
      ok: false,
      message: `未配置 ${cfg.provider} 的 API Key`,
    };
  }
  try {
    if (cfg.provider === "deepseek") {
      const base = cfg.baseUrl || DEFAULT_BASE_URLS.deepseek;
      const resp = await fetch(`${base}/models`, {
        method: "GET",
        headers: { Authorization: `Bearer ${cfg.apiKey}` },
        signal: AbortSignal.timeout(15_000),
      });
      const dt = Date.now() - t0;
      if (!resp.ok) {
        const body = await resp.text().catch(() => "");
        return {
          ok: false,
          message: `DeepSeek ${resp.status} ${resp.statusText}: ${body.slice(0, 160)}`,
          latencyMs: dt,
        };
      }
      return {
        ok: true,
        message: `连通成功 · ${cfg.model}`,
        latencyMs: dt,
      };
    }
    if (cfg.provider === "anthropic") {
      // Anthropic has no free models-list endpoint; send a tiny ping via
      // /v1/messages with max_tokens=1. Any HTTP-level success is "ok".
      const resp = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "x-api-key": cfg.apiKey,
          "anthropic-version": "2023-06-01",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: cfg.model,
          max_tokens: 1,
          messages: [{ role: "user", content: "ping" }],
        }),
        signal: AbortSignal.timeout(15_000),
      });
      const dt = Date.now() - t0;
      if (resp.ok || resp.status === 400 /* bad request is still auth-ok */) {
        return {
          ok: true,
          message: `连通成功 · ${cfg.model}`,
          latencyMs: dt,
        };
      }
      const body = await resp.text().catch(() => "");
      return {
        ok: false,
        message: `Anthropic ${resp.status} ${resp.statusText}: ${body.slice(0, 160)}`,
        latencyMs: dt,
      };
    }
    return { ok: false, message: "未知的 provider" };
  } catch (e) {
    return {
      ok: false,
      message: `网络错误：${(e as Error)?.message ?? String(e)}`,
      latencyMs: Date.now() - t0,
    };
  }
}
