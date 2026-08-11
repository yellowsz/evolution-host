// src/web/lib/api.ts
// Types + typed fetch wrappers shared across components.

import type {
  BehaviorStats,
  ModeGrid,
  OptimizationEntry,
  PendingClarification,
  Profile,
  PromptEntry,
  ScenarioKey,
} from "../../types";

export type { Profile } from "../../types";

// Re-export the upstream types so consumers can `import type { ModeGrid } from "..."`
// without having to know the exact relative path back to src/types.ts.
export type { BehaviorStats, ModeGrid, OptimizationEntry, PendingClarification, ScenarioKey };

export type Provider = "mock" | "deepseek" | "anthropic";
export type ProviderId = Provider;

/** Public view of provider config returned by /api/provider */
export interface ProviderInfoView {
  provider: ProviderId;
  model: string;
  baseUrl?: string;
  maskedKey: string;
  hasKey: boolean;
  updatedAt: string;
  availableModels: Record<
    ProviderId,
    Array<{ id: string; label: string }>
  >;
}

export type ChatMessage = {
  role: "user" | "assistant";
  content: string;
  ts?: number;
  /** v2.3: when this is an assistant message that produced a diff, attach it. */
  rctoDiff?: RctoDiff | null;
  /** v2.3.2: lint result of this R-C-T-O message. */
  rctoLint?: LintResult | null;
  /** v2.3: image attachments (base64 data URLs), user-only. */
  images?: string[];
};

export type ConversationMeta = {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
};

export type ConversationListResponse = {
  active_id: string;
  conversations: ConversationMeta[];
};

export type ApiState = {
  apiMode: Provider;
  model: string;
  modeGrid: ModeGrid;
  /** v2.2: active mode in use = pinned_mode ?? mode_grid */
  activeMode?: ModeGrid;
  /** v2.2: user's explicit mode lock; null = no lock, follow mode_grid */
  pinnedMode?: ModeGrid | null;
  interactionCount: number;
  newUser: boolean;
  calibrationPending: boolean;
  counts: BehaviorStats;
  pendingClarification: PendingClarification | null;
  learned_preferences?: {
    default_mode: string;
    hurry_count: number;
    accept_rate: number;
    modify_rate: number;
    top_scenarios: string[];
    recent_optimizations: number;
    total_turns: number;
  };
  backendKind: "node";
  uptime: number;
  promptsCount?: number;
};

export interface RctoDiffLine {
  kind: "same" | "added" | "removed";
  text: string;
}
export interface RctoDiff {
  lines: RctoDiffLine[];
  summary: { added: number; removed: number };
}

export interface LintIssue {
  severity: "error" | "warn" | "info";
  message: string;
  hint?: string;
  dimension?: number;
}

export interface LintResult {
  score: number;
  coverage: number;
  issues: LintIssue[];
}

export type TurnResult = {
  reply: string;
  mode_used: ModeGrid;
  turn: {
    hurry: boolean;
    engaged: boolean;
    accepted: boolean;
    modified: boolean;
    scenario_detected: ScenarioKey | null;
    impatience_count_after: number;
    optimization_event: OptimizationEntry | null;
  };
  /** v2.3: diff vs previous assistant R-C-T-O; null when no prior R-C-T-O. */
  rctoDiff?: RctoDiff | null;
  /** v2.3.2: lint result for the current R-C-T-O; null when not an R-C-T-O reply. */
  rctoLint?: LintResult | null;
};

export type TurnSignals = {
  idx: number;
  ts: string;
  user_input: string;
  mode_used: ModeGrid;
  hurry: boolean;
  engaged: boolean;
  accepted: boolean;
  modified: boolean;
  locked: boolean;
  scenario_detected: ScenarioKey | null;
  impatience_count_after: number;
  active_exp_count: number;
  candidates_count: number;
  reply_len: number;
  optimization_event: OptimizationEntry | null;
};

const HEADERS_JSON = { "Content-Type": "application/json" };

async function getJSON<T>(url: string, signal?: AbortSignal): Promise<T> {
  const r = await fetch(url, { signal });
  if (!r.ok) throw new Error(`GET ${url} → ${r.status}`);
  return (await r.json()) as T;
}

async function postJSON<T>(
  url: string,
  body: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const r = await fetch(url, {
    method: "POST",
    headers: HEADERS_JSON,
    body: JSON.stringify(body ?? {}),
    signal,
  });
  if (!r.ok) throw new Error(`POST ${url} → ${r.status}`);
  return (await r.json()) as T;
}

async function requestJSON<T>(
  url: string,
  method: "PATCH" | "DELETE",
  body: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const r = await fetch(url, {
    method,
    headers: HEADERS_JSON,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal,
  });
  if (!r.ok) throw new Error(`${method} ${url} → ${r.status}`);
  return (await r.json()) as T;
}

export const api = {
  state: (signal?: AbortSignal) => getJSON<ApiState>("/api/state", signal),
  profile: (signal?: AbortSignal) =>
    getJSON<Profile>("/api/profile", signal),
  history: (signal?: AbortSignal) =>
    getJSON<ChatMessage[]>("/api/history", signal),
  send: (content: string, mode?: ModeGrid, images?: string[]) =>
    postJSON<TurnResult>("/api/message", { content, mode, images }),
  reset: () => postJSON<{ ok: true }>("/api/reset", {}),
  calibrateDone: () => postJSON<{ ok: true }>("/api/calibrate-done", {}),
  promote: (body: {
    conclusion: string;
    category: string;
    scope: string;
    raw?: string;
  }) => postJSON<{ id: string; total: number }>("/api/promote", body),
  logsInteractions: (signal?: AbortSignal) =>
    getJSON<TurnSignals[]>("/api/logs/diagnostics", signal),
  logsCandidates: (signal?: AbortSignal) =>
    getJSON<unknown[]>("/api/logs/candidates", signal),
  logsOptimization: (signal?: AbortSignal) =>
    getJSON<OptimizationEntry[]>("/api/logs/optimization", signal),
  clearLogs: (
    kind: "interactions" | "candidates" | "optimization" | "all",
  ) =>
    postJSON<{ ok: true; targets: string[] }>("/api/logs/clear", { kind }),

  // ── conversations (Phase C) ──────────────────────────────────
  conversations: (signal?: AbortSignal) =>
    getJSON<ConversationListResponse>("/api/conversations", signal),
  createConversation: (title?: string) =>
    postJSON<ConversationMeta>("/api/conversations", { title }),
  renameConversation: (id: string, title: string) =>
    requestJSON<ConversationMeta>(
      `/api/conversations/${id}`,
      "PATCH",
      { title },
    ),
  deleteConversation: (id: string) =>
    requestJSON<{ ok: true; newActiveId: string }>(
      `/api/conversations/${id}`,
      "DELETE",
      undefined,
    ),
  activateConversation: (id: string) =>
    postJSON<{ ok: true; active_id: string }>(
      `/api/conversations/${id}/activate`,
      {},
    ),
  setConversationMode: (id: string, mode: ModeGrid | null) =>
    requestJSON<unknown>(
      `/api/conversations/${id}/mode`,
      "PATCH",
      { mode },
    ),
  learned: (signal?: AbortSignal) =>
    getJSON<
      ApiState["learned_preferences"] & { summary: string }
    >("/api/learned", signal),

  // ── prompt library ───────────────────────────────────────────
  prompts: (signal?: AbortSignal) =>
    getJSON<{ entries: PromptEntry[] }>("/api/prompts", signal),
  examples: (signal?: AbortSignal) =>
    getJSON<{ entries: PromptEntry[] }>("/api/examples", signal),
  toggleExample: (id: string, isExample: boolean) =>
    requestJSON<PromptEntry>(
      `/api/prompts/${encodeURIComponent(id)}/example`,
      "PATCH",
      { isExample },
    ),
  deletePrompt: (id: string) =>
    requestJSON<{ ok: true }>(
      `/api/prompts/${encodeURIComponent(id)}`,
      "DELETE",
      undefined,
    ),
  clearPrompts: () =>
    postJSON<{ ok: true; removed: number }>("/api/prompts/clear", {}),
  exportPromptsUrl: () => `/api/prompts/export.md`,
  exportDataUrl: () => `/api/data/export`,
  feedback: (
    kind: "positive" | "negative",
    msgIndex?: number,
  ) =>
    postJSON<{
      ok: true;
      counts: ApiState["counts"];
      autoSediment?: { conclusion: string; category: string; scope: string } | null;
    }>("/api/feedback", {
      kind,
      msgIndex,
    }),

  // ── first-run key check (v2.3.3) ────────────────────────────
  requiresProviderKey: (signal?: AbortSignal) =>
    getJSON<{
      needsKey: boolean;
      provider: ProviderId;
      model: string;
      hasKey: boolean;
    }>("/api/requires-provider-key", signal),

  // ── provider (runtime config) ────────────────────────────────
  provider: (signal?: AbortSignal) =>
    getJSON<ProviderInfoView>("/api/provider", signal),
  patchProvider: (patch: {
    provider?: ProviderId;
    apiKey?: string;
    model?: string;
    baseUrl?: string;
  }) =>
    requestJSON<ProviderInfoView>("/api/provider", "PATCH", patch),
  testProvider: () =>
    postJSON<{ ok: boolean; message: string; latencyMs?: number }>(
      "/api/provider/test",
      {},
    ),

  // ── provider presets (v2.3) ─────────────────────────────────
  providerPresets: (signal?: AbortSignal) =>
    getJSON<{ presets: Array<{
      name: string;
      provider: ProviderId;
      model: string;
      apiKey: string;
      baseUrl?: string;
      updatedAt: string;
    }> }>("/api/provider/presets", signal),
  saveProviderPreset: (name: string) =>
    postJSON<{ name: string }>("/api/provider/presets", { name }),
  activateProviderPreset: (name: string) =>
    postJSON<ProviderInfoView>(
      `/api/provider/presets/${encodeURIComponent(name)}/activate`,
      {},
    ),
  deleteProviderPreset: (name: string) =>
    requestJSON<{ ok: true }>(
      `/api/provider/presets/${encodeURIComponent(name)}`,
      "DELETE",
      undefined,
    ),

  // ── free chat (v2.4: independent of prompt framework) ────────
  chatHistory: (signal?: AbortSignal) =>
    getJSON<ChatMessage[]>("/api/chat/history", signal),
  chatReset: () => postJSON<{ ok: true }>("/api/chat/reset", {}),
  chatSend: (content: string, images?: string[]) =>
    postJSON<{ reply: string }>("/api/chat/message", { content, images }),
  chatStream: (
    content: string,
    handlers: {
      onToken: (cumulative: string) => void;
      onDone?: (payload: { reply: string }) => void;
      onError?: (msg: string) => void;
    },
    images?: string[],
  ): { promise: Promise<void>; cancel: () => void } => {
    const ac = new AbortController();
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "text/event-stream",
    };
    let buf = "";
    let cancelled = false;
    let settle!: (kind: "resolve" | "reject", err?: Error) => void;
    let settled = false;
    const promise = new Promise<void>((res, rej) => {
      settle = (kind, err) => {
        if (settled) return;
        settled = true;
        if (kind === "reject" && err) rej(err);
        else res();
      };
    });

    (async () => {
      let outcome: "ok" | "abort" | "error" = "ok";
      let errorMsg = "";
      try {
        const resp = await fetch("/api/chat/stream", {
          method: "POST",
          headers,
          body: JSON.stringify({ content, images }),
          signal: ac.signal,
        });
        if (!resp.ok || !resp.body) {
          outcome = "error";
          errorMsg = `HTTP ${resp.status}`;
        } else {
          const reader = resp.body.getReader();
          const decoder = new TextDecoder("utf-8");
          while (true) {
            if (cancelled) {
              outcome = "abort";
              break;
            }
            const { value, done } = await reader.read();
            if (done) break;
            buf += decoder.decode(value, { stream: true });
            let nl: number;
            let cumulative = "";
            while ((nl = buf.indexOf("\n\n")) !== -1) {
              const frame = buf.slice(0, nl);
              buf = buf.slice(nl + 2);
              for (const line of frame.split("\n")) {
                if (!line.startsWith("data:")) continue;
                const payload = line.slice(5).trim();
                if (!payload) continue;
                try {
                  const ev = JSON.parse(payload);
                  if (ev.type === "token" && typeof ev.data === "string") {
                    cumulative += ev.data;
                    handlers.onToken(cumulative);
                  } else if (ev.type === "done") {
                    handlers.onDone?.({ reply: ev.reply });
                  } else if (ev.type === "error") {
                    outcome = "error";
                    errorMsg = ev.message ?? "stream error";
                  }
                } catch {
                  /* ignore malformed frame */
                }
              }
            }
          }
        }
      } catch (e) {
        const msg = (e as Error)?.message ?? String(e);
        if (
          (e as Error)?.name === "AbortError" ||
          cancelled ||
          msg.toLowerCase().includes("abort")
        ) {
          outcome = "abort";
        } else {
          outcome = "error";
          errorMsg = msg;
        }
      } finally {
        if (outcome === "abort") {
          const err = new Error("aborted");
          err.name = "AbortError";
          settle("reject", err);
        } else if (outcome === "error") {
          handlers.onError?.(errorMsg);
          settle("reject", new Error(errorMsg));
        } else {
          settle("resolve");
        }
      }
    })();

    return {
      promise,
      cancel: () => {
        if (cancelled) return;
        cancelled = true;
        try {
          ac.abort();
        } catch {
          /* noop */
        }
      },
    };
  },

  // ── R-C-T-O templates (built-in) ────────────────────────────
  rctoTemplates: (signal?: AbortSignal) =>
    getJSON<{ templates: RctoTemplate[] }>("/api/rcto-templates", signal),

  // ── global search (v2.3) ─────────────────────────────────────
  search: (q: string, signal?: AbortSignal) =>
    getJSON<{
      query: string;
      messages: Array<{
        kind: "message";
        id: string;
        label: string;
        snippet: string;
        ts: string;
        mode?: string;
      }>;
      prompts: Array<{
        kind: "prompt";
        id: string;
        label: string;
        snippet: string;
        ts: string;
        mode?: string;
      }>;
    }>(`/api/search?q=${encodeURIComponent(q)}`, signal),
  patchProfile: (body: {
    style?: { verbosity?: string; tone?: string; lang?: string };
    learning?: { preference?: string; proactivity?: string };
    skill?: Record<string, string>;
  }) =>
    requestJSON<Profile>(
      "/api/profile",
      "PATCH",
      body,
    ),
  /**
   * Streaming send (live providers only). Returns:
   *   - promise  : resolves once the stream finishes successfully; rejects
   *                with an AbortError on cancel() / network abort; rejects
   *                with an Error on stream-level failure.
   *   - cancel() : abort the upstream fetch + reject the promise.
   *
   * Implementation note: every code path is funneled through a single
   * settle point at the end of the async function — earlier versions
   * had settle calls scattered across event handlers, which left the
   * promise unsettled if any path threw early. Always settling once
   * here guarantees `await handle.promise` always returns.
   */
  streamSend: (
    content: string,
    mode: ModeGrid | undefined,
    handlers: {
      onToken: (cumulative: string) => void;
      onDone?: (payload: { reply: string; mode_used: ModeGrid }) => void;
      onError?: (msg: string) => void;
    },
    images?: string[],
  ): { promise: Promise<void>; cancel: () => void } => {
    const ac = new AbortController();
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "text/event-stream",
    };
    let buf = "";
    let cancelled = false;
    let settle!: (kind: "resolve" | "reject", err?: Error) => void;
    let settled = false;
    const promise = new Promise<void>((res, rej) => {
      settle = (kind, err) => {
        if (settled) return; // hard guard: at-most-once
        settled = true;
        if (kind === "reject" && err) rej(err);
        else res();
      };
    });

    (async () => {
      let outcome: "ok" | "abort" | "error" = "ok";
      let errorMsg = "";
      try {
        const resp = await fetch("/api/stream", {
          method: "POST",
          headers,
          body: JSON.stringify({ content, mode, images }),
          signal: ac.signal,
        });
        if (!resp.ok || !resp.body) {
          outcome = "error";
          errorMsg = `HTTP ${resp.status}`;
        } else {
          const reader = resp.body.getReader();
          const decoder = new TextDecoder("utf-8");
          while (true) {
            if (cancelled) {
              outcome = "abort";
              break;
            }
            const { value, done } = await reader.read();
            if (done) break;
            buf += decoder.decode(value, { stream: true });
            let nl: number;
            let cumulative = "";
            while ((nl = buf.indexOf("\n\n")) !== -1) {
              const frame = buf.slice(0, nl);
              buf = buf.slice(nl + 2);
              for (const line of frame.split("\n")) {
                if (!line.startsWith("data:")) continue;
                const payload = line.slice(5).trim();
                if (!payload) continue;
                try {
                  const ev = JSON.parse(payload);
                  if (ev.type === "token" && typeof ev.data === "string") {
                    cumulative += ev.data;
                    handlers.onToken(cumulative);
                  } else if (ev.type === "done") {
                    handlers.onDone?.({
                      reply: ev.reply,
                      mode_used: ev.mode_used,
                    });
                  } else if (ev.type === "error") {
                    outcome = "error";
                    errorMsg = ev.message ?? "stream error";
                  }
                } catch {
                  /* ignore malformed frame */
                }
              }
            }
          }
        }
      } catch (e) {
        const msg = (e as Error)?.message ?? String(e);
        if (
          (e as Error)?.name === "AbortError" ||
          cancelled ||
          msg.toLowerCase().includes("abort")
        ) {
          outcome = "abort";
        } else {
          outcome = "error";
          errorMsg = msg;
        }
      } finally {
        if (outcome === "abort") {
          const err = new Error("aborted");
          err.name = "AbortError";
          settle("reject", err);
        } else if (outcome === "error") {
          handlers.onError?.(errorMsg);
          settle("reject", new Error(errorMsg));
        } else {
          settle("resolve");
        }
      }
    })();

    return {
      promise,
      cancel: () => {
        if (cancelled) return;
        cancelled = true;
        try {
          ac.abort();
        } catch {
          /* noop */
        }
      },
    };
  },
};

export const MODES: ModeGrid[] = ["A🟢", "A🟡", "B🟢", "B🟡"];

/** Built-in R-C-T-O template (parsed from prompts/TEMPLATES/*.md). */
export interface RctoTemplate {
  id: string;
  title: string;
  description: string;
  variables: Array<{ key: string; description: string }>;
  body: string;
}
