// src/server.ts
// Local single-user web server for evolution-host.
//
// Architecture:
//   - One Node process. After `vite build` produces dist/, Express serves
//     both the React bundle and the JSON API from port 3939.
//   - One in-memory HostState per createApp() call. Persisted to
//     data/profile.json on every turn by host.onUserMessage.
//   - Per-state Promise chain serializes concurrent POSTs so history
//     stays in deterministic order.
//
// Endpoints (all JSON unless noted):
//   GET  /                            → static dist/
//   GET  /api/history                 → state.history
//   GET  /api/profile                 → toPromptProfile(state.profile)
//   GET  /api/state                   → { apiMode, modeGrid, counts, ... }
//   POST /api/message                 → { content, mode? } → { reply, mode_used, turn }
//   POST /api/reset                   → reload profile, clear history
//   POST /api/promote                 → { conclusion, category, scope } → { id }
//   GET  /api/logs/interactions       → JSONL lines parsed
//   GET  /api/logs/candidates         → JSONL lines parsed
//   GET  /api/logs/optimization       → state.profile.optimization_log
//   GET  /api/logs/diagnostics        → full per-turn signals

import express, { type Request, type Response } from "express";
import { existsSync, readFileSync, writeFileSync, unlinkSync, appendFileSync } from "fs";
import { createServer } from "http";
import {
  initState,
  onUserMessage,
  onUserMessageStream,
  onUserResponseToCalibration,
  getBackendMode,
  getActiveModel,
  onChatMessage,
  onChatMessageStream,
  type HostState,
  type ChatState,
} from "./host.js";
import {
  sseHeaders,
  writeTokenEvent,
  writeDoneEvent,
  writeErrorEvent,
  endSse,
} from "./stream.js";
import {
  listConversations,
  getConversation,
  createConversation,
  renameConversation,
  deleteConversation,
  setActive,
  setConversationMode,
  loadConversation,
  appendTurn,
  activeConversationId,
  getRegistry,
} from "./conversations.js";
import {
  toPromptProfile,
  loadProfile,
  saveProfile,
} from "./profile.js";
import { readDiagnostics } from "./log-format.js";
import { summarize, renderSummary } from "./learned.js";
import { promoteCandidate } from "./promote.js";
import {
  listPrompts,
  getPrompt,
  deletePrompt,
  clearPrompts,
  exportPromptsAsMarkdown,
  setExample,
  listExamples,
} from "./prompt-library.js";
import {
  loadProviderConfig,
  applyPatch,
  testActiveProvider,
  publicView,
  getActiveProviderInfo,
  AVAILABLE_MODELS,
  listPresets,
  savePreset,
  deletePreset,
  activatePreset,
} from "./provider-config.js";
import { listTemplates } from "./rcto-templates.js";
import { diffRcto, extractRctoBody, type RctoDiff } from "./rcto-diff.js";
import {
  buildAutoSediment,
  persistAutoSediment,
} from "./sediment-analyzer.js";
import { globalSearch } from "./search.js";
import { buildOpenApiSpec, SWAGGER_UI_HTML } from "./openapi-spec.js";
import { lintRcto, type LintResult } from "./rcto-lint.js";
import type { ModeGrid, Profile, Message } from "./types.js";

// ─── Mode-prefix helper ──────────────────────────────────────────
// Mirrors the regex used by src/mock-model.ts. Single source of truth so
// the React mode-bar injection matches what the mock-model parser expects.
const MODE_PREFIX_RE = /^([AB][🟢🟡])\s/u;
const ALL_MODES: ModeGrid[] = ["A🟢", "A🟡", "B🟢", "B🟡"];

function applyModePrefix(
  _state: HostState,
  content: string,
  mode: ModeGrid | undefined,
): { content: string } {
  if (!mode) return { content };
  const m = content.match(MODE_PREFIX_RE);
  if (m && m[1] === mode) return { content };
  return { content: `${mode} ${content}` };
}

/**
 * v2.3: Resolve the effective mode for an outgoing message.
 * Priority: explicit mode in request body → active conv pinned_mode
 * → undefined (let model decide). Also handles pin-on-send side-effect.
 */
function resolveEffectiveMode(
  explicitMode: ModeGrid | undefined,
): { mode: ModeGrid | undefined; pinned: boolean } {
  const aid = activeConversationId();
  if (explicitMode) {
    const conv = getConversation(aid);
    if (conv && conv.pinned_mode !== explicitMode) {
      setConversationMode(aid, explicitMode);
    }
    return { mode: explicitMode, pinned: true };
  }
  const conv = getConversation(aid);
  if (conv?.pinned_mode) {
    return { mode: conv.pinned_mode, pinned: false };
  }
  return { mode: undefined, pinned: false };
}

// ─── JSONL reader ────────────────────────────────────────────────
function readJsonl(path: string): unknown[] {
  if (!existsSync(path)) return [];
  try {
    return readFileSync(path, "utf-8")
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line));
  } catch {
    return [];
  }
}

// ─── App factory ─────────────────────────────────────────────────
// State is created PER `createApp()` call so tests can hold isolated
// copies in the same process; in production we boot once and listen.

export function createApp(opts: { state?: HostState } = {}) {
  const state = opts.state ?? initState();
  const bootTime = Date.now();

  // Per-state serialization. Two concurrent POST /api/message MUST NOT
  // interleave on state.history; chain them.
  let inflight: Promise<unknown> = Promise.resolve();
  const withState = <T>(fn: () => Promise<T> | T): Promise<T> => {
    const next = inflight.then(fn) as Promise<T>;
    inflight = next.catch(() => {});
    return next;
  };

  const app = express();
  app.use(express.json({ limit: "256kb" }));
  app.disable("x-powered-by");

  // Static UI (only served if `npm run web` was used; web:dev serves via
  // Vite at :5173).
  if (existsSync("dist")) {
    app.use(express.static("dist"));
  }

  // Initial conversation bootstrap. `listConversations()` runs the
  // migration (reads existing JSONL logs into a "Default" conv) the
  // first time it's called. After this, we mirror the active conv's
  // history into memory.
  {
    const convs = listConversations();
    let activeId = activeConversationId();
    if (!activeId) {
      activeId = createConversation().id;
    }
    state.history = loadConversation(activeId);
    void convs;
  }

  // ── /api/conversations ────────────────────────────────────────
  app.get("/api/conversations", (_req, res) => {
    const reg = getRegistry();
    res.json({ active_id: reg.active_id, conversations: reg.conversations });
  });

  app.post("/api/conversations", (req, res) => {
    const { title } = (req.body ?? {}) as { title?: unknown };
    const meta = createConversation(typeof title === "string" ? title : undefined);
    state.history = loadConversation(meta.id);
    res.json(meta);
  });

  app.patch("/api/conversations/:id", (req, res) => {
    const { title } = (req.body ?? {}) as { title?: unknown };
    if (typeof title !== "string") {
      return res.status(400).json({ error: "需要提供 title（字符串）" });
    }
    try {
      const meta = renameConversation(req.params.id, title);
      res.json(meta);
    } catch (e) {
      return res.status(404).json({ error: (e as Error).message });
    }
  });

  app.delete("/api/conversations/:id", (req, res) => {
    try {
      const r = deleteConversation(req.params.id);
      const newActive = activeConversationId();
      state.history = newActive ? loadConversation(newActive) : [];
      res.json({ ok: true, newActiveId: r.newActive });
    } catch (e) {
      return res.status(404).json({ error: (e as Error).message });
    }
  });

  app.post("/api/conversations/:id/activate", (req, res) => {
    try {
      const reg = setActive(req.params.id);
      state.history = loadConversation(reg.active_id);
      res.json({ ok: true, active_id: reg.active_id });
    } catch (e) {
      return res.status(404).json({ error: (e as Error).message });
    }
  });

  // v2.3: set / clear per-conversation pinned mode.
  // Body: { mode: "A🟢" | ... | null }
  app.patch("/api/conversations/:id/mode", (req: Request, res: Response) => {
    const { mode } = (req.body ?? {}) as { mode?: unknown };
    if (
      mode !== null &&
      mode !== undefined &&
      !ALL_MODES.includes(mode as ModeGrid)
    ) {
      return res
        .status(400)
        .json({ error: `mode 必须是 ${ALL_MODES.join("/")} 之一 或 null` });
    }
    try {
      const meta = setConversationMode(
        req.params.id,
        mode === undefined ? null : (mode as ModeGrid | null),
      );
      res.json(meta);
    } catch (e) {
      return res.status(404).json({ error: (e as Error).message });
    }
  });

  // GET /api/conversations/:id/export.md — returns the conversation as
  // markdown suitable for download / paste into another tool.
  app.get("/api/conversations/:id/export.md", (req, res) => {
    const meta = getConversation(req.params.id);
    if (!meta) return res.status(404).json({ error: "未找到" });
    const msgs = loadConversation(req.params.id);
    const lines: string[] = [
      `# ${meta.title}`,
      "",
      `> conversation id: \`${meta.id}\`  ·  created ${meta.created_at}  ·  updated ${meta.updated_at}`,
      "",
    ];
    for (const m of msgs) {
      const who = m.role === "user" ? "## 你" : "## 助手";
      lines.push(who, "", m.content, "", "---", "");
    }
    res.setHeader("Content-Type", "text/markdown; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${encodeURIComponent(meta.title)}.md"`,
    );
    res.send(lines.join("\n"));
  });

  // ── /api/state ───────────────────────────────────────────────
  app.get("/api/state", (_req, res) => {
    const p = state.profile;
    const learned = summarize(p, readDiagnostics());
    const aid = activeConversationId();
    const activeConv = getConversation(aid);
    const pinnedMode = activeConv?.pinned_mode ?? null;
    res.json({
      apiMode: getBackendMode(),
      model: getActiveModel(),
      modeGrid: p.mode_grid,
      // v2.3: active mode comes from the active conversation's pin
      activeMode: pinnedMode ?? p.mode_grid,
      pinnedMode,
      conversationId: aid,
      interactionCount: p.interaction_count,
      newUser: p.new_user,
      calibrationPending: p.calibration_pending,
      counts: p.behavior_stats,
      pendingClarification: p.pending_clarification,
      learned_preferences: learned,
      backendKind: "node",
      uptime: Date.now() - bootTime,
      promptsCount: listPrompts().length,
    });
  });

  // ── /api/learned ────────────────────────────────────────────
  // Standalone endpoint — same payload as /api/state.learned_preferences.
  app.get("/api/learned", (_req, res) => {
    const learned = summarize(state.profile, readDiagnostics());
    res.json({ ...learned, summary: renderSummary(learned) });
  });

  // ── /api/profile (slim) ──────────────────────────────────────
  app.get("/api/profile", (_req, res) => {
    res.json(toPromptProfile(state.profile));
  });

  // PATCH /api/profile — partial update of editable fields.
  // Allowed: style.{verbosity,tone,lang,examples},
  //          learning.{preference,proactivity},
  //          skill: { Topic: SkillLevel, ... }
  app.patch("/api/profile", (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const style = body.style as Partial<Profile["style"]> | undefined;
    const learning = body.learning as
      | Partial<Profile["learning"]>
      | undefined;
    const skill = body.skill as Record<string, unknown> | undefined;
    if (
      style &&
      (style.verbosity !== undefined || style.tone !== undefined || style.lang !== undefined)
    ) {
      if (style.verbosity !== undefined) {
        state.profile.style.verbosity = style.verbosity as Profile["style"]["verbosity"];
      }
      if (style.tone !== undefined) {
        state.profile.style.tone = style.tone as Profile["style"]["tone"];
      }
      if (style.lang !== undefined) {
        state.profile.style.lang = style.lang as Profile["style"]["lang"];
      }
    }
    if (learning && (learning.preference !== undefined || learning.proactivity !== undefined)) {
      if (learning.preference !== undefined) {
        state.profile.learning.preference =
          learning.preference as Profile["learning"]["preference"];
      }
      if (learning.proactivity !== undefined) {
        state.profile.learning.proactivity =
          learning.proactivity as Profile["learning"]["proactivity"];
      }
    }
    // v2.3: skill dict merge (topic → SkillLevel)
    if (skill && typeof skill === "object") {
      const VALID: ReadonlyArray<Profile["skill"][string]> = [
        "novice",
        "intermediate",
        "advanced",
        "expert",
      ];
      const next: Profile["skill"] = { ...state.profile.skill };
      for (const [topic, raw] of Object.entries(skill)) {
        if (!topic) continue;
        if (raw === null || raw === undefined || raw === "") {
          delete next[topic];
          continue;
        }
        if (typeof raw !== "string") continue;
        const lvl = raw as Profile["skill"][string];
        if (!VALID.includes(lvl)) continue;
        next[topic] = lvl;
      }
      state.profile.skill = next;
    }
    saveProfile(state.profile);
    res.json(toPromptProfile(state.profile));
  });

  // ── /api/history (for Chat rehydration on reload) ────────────
  app.get("/api/history", (_req, res) => {
    res.json(state.history);
  });

  // ── /api/message ─────────────────────────────────────────────
  // Returns the assistant reply string plus per-turn metadata captured
  // by reading the just-pushed history entry and counters.
  app.post("/api/message", async (req: Request, res: Response) => {
    try {
      const { content, mode, images } = req.body as {
        content?: unknown;
        mode?: unknown;
        images?: unknown;
      };
      if (typeof content !== "string" || content.length === 0) {
        return res.status(400).json({ error: "需要提供 content（字符串）" });
      }
      if (mode !== undefined && !ALL_MODES.includes(mode as ModeGrid)) {
        return res
          .status(400)
          .json({ error: `mode 必须是 ${ALL_MODES.join("/")} 之一` });
      }
      // v2.3: validate images (array of data:image/...;base64,... strings)
      const validImages = Array.isArray(images)
        ? images.filter(
            (s): s is string =>
              typeof s === "string" && /^data:image\/[a-z]+;base64,/i.test(s),
          )
        : [];
      // v2.3: resolve effective mode (explicit > per-conv pin > none)
      // and persist the pin side-effect.
      const { mode: effectiveMode } = resolveEffectiveMode(mode as ModeGrid);
      const { content: finalContent } = applyModePrefix(
        state,
        content,
        effectiveMode,
      );
      const prevOptLen = state.profile.optimization_log.length;

      const reply = await withState(() =>
        onUserMessage(
          state,
          finalContent,
          validImages.map((d) => ({ dataUrl: d })),
        ),
      );
      // Persist the just-pushed (user, assistant) pair to the active conv
      const lastPair = state.history.slice(-2);
      if (lastPair.length === 2) {
        appendTurn(
          activeConversationId(),
          lastPair[0].content,
          lastPair[1].content,
        );
      }
      const counts = state.profile.behavior_stats;
      const lastOpt =
        state.profile.optimization_log.length > prevOptLen
          ? state.profile.optimization_log.at(-1)
          : null;

      // v2.3: compute R-C-T-O diff vs the previous assistant message (if any).
      // Skip the just-pushed pair; look at the one before it.
      const rctoDiff = computeRctoDiff(reply, state.history);
      // v2.3.2: lint the R-C-T-O (if present) for quality issues.
      let rctoLint: LintResult | null = null;
      const lintedBody = extractRctoBody(reply);
      if (lintedBody) {
        rctoLint = lintRcto(lintedBody);
      }
      return res.json({
        reply,
        mode_used: state.profile.mode_grid,
        turn: {
          hurry: counts.hurry_signals > 0,
          engaged: counts.engaged_answers > 0,
          accepted: counts.accepted > 0,
          modified: counts.modified > 0,
          scenario_detected: null,
          impatience_count_after: state.profile.interaction_count,
          optimization_event: lastOpt,
        },
        rctoDiff,
        rctoLint,
      });
    } catch (e) {
      console.error("[POST /api/message]", e);
      return res.status(500).json({ error: String((e as Error).message ?? e) });
    }
  });

  // ── /api/stream (SSE) ────────────────────────────────────────
  // Live providers only. Streams tokens as they arrive. Mock /api/message
  // is still used for the mock backend (instant).
  app.post("/api/stream", async (req: Request, res: Response) => {
    if (getBackendMode() === "mock") {
      return res
        .status(400)
        .json({ error: "当前 mock 后端不支持 /api/stream，请用 /api/message" });
    }
    const { content, mode, images: streamImagesRaw } = req.body as {
      content?: unknown;
      mode?: unknown;
      images?: unknown;
    };
    if (typeof content !== "string" || content.length === 0) {
      return res.status(400).json({ error: "需要提供 content（字符串）" });
    }
    if (mode !== undefined && !ALL_MODES.includes(mode as ModeGrid)) {
      return res.status(400).json({
        error: `mode 必须是 ${ALL_MODES.join("/")} 之一`,
      });
    }
    const streamImages = Array.isArray(streamImagesRaw)
      ? (streamImagesRaw as unknown[]).filter(
          (s): s is string =>
            typeof s === "string" && /^data:image\/[a-z]+;base64,/i.test(s),
        )
      : [];
    // v2.3: same per-conv pin-on-send contract as /api/message.
    resolveEffectiveMode(mode as ModeGrid);
    const { content: finalContent } = applyModePrefix(
      state,
      content,
      mode as ModeGrid,
    );

    // Per-stream AbortController — closed when the RESPONSE closes (client
    // disconnected mid-stream). NB: `req.on("close")` fires too early in
    // Node 18+ — it fires as soon as the request body is fully parsed,
    // BEFORE the route handler even runs. We use `res.on("close")`
    // which fires when the underlying TCP connection is dropped or the
    // response stream ends.
    const ac = new AbortController();
    let clientDisconnected = false;
    res.on("close", () => {
      clientDisconnected = true;
      ac.abort();
    });

    sseHeaders(res);
    try {
      const result = await withState(() =>
        onUserMessageStream(
          state,
          finalContent,
          (chunk) => {
            writeTokenEvent(res, chunk);
          },
          ac.signal,
          streamImages.map((d: string) => ({ dataUrl: d })),
        ),
      );
      // Persist the (user, assistant) pair to the active conv's JSONL
      const lastPair = state.history.slice(-2);
      if (lastPair.length === 2) {
        appendTurn(
          activeConversationId(),
          lastPair[0].content,
          lastPair[1].content,
        );
      }
      writeDoneEvent(res, {
        reply: result.reply,
        turn: result.turn,
        mode_used: result.mode_used,
      });
    } catch (e) {
      // Only emit an error event if the client is still listening.
      // `req.on("close")` already flipped clientDisconnected; we also
      // re-check via `res.writableEnded` as a belt-and-suspenders.
      if (!clientDisconnected && !res.writableEnded) {
        const msg = (e as Error)?.message ?? String(e);
        writeErrorEvent(res, msg);
      }
    } finally {
      endSse(res);
    }
  });

  // ── /api/reset ───────────────────────────────────────────────
  app.post("/api/reset", async (_req, res) => {
    await withState(async () => {
      state.history = [];
      state.profile = loadProfile();
    });
    res.json({ ok: true });
  });

  // ── /api/promote ─────────────────────────────────────────────
  app.post("/api/promote", async (req: Request, res: Response) => {
    const { conclusion, category, scope, raw } = req.body as {
      conclusion?: unknown;
      category?: unknown;
      scope?: unknown;
      raw?: unknown;
    };
    if (
      typeof conclusion !== "string" ||
      typeof category !== "string" ||
      typeof scope !== "string"
    ) {
      return res.status(400).json({
        error: "需要提供 conclusion / category / scope（字符串）",
      });
    }
    const { id, total } = promoteCandidate({
      conclusion,
      category,
      scope,
      raw: typeof raw === "string" ? raw : undefined,
    });
    res.json({ id, total });
  });

  // ── /api/calibrate-done ──────────────────────────────────────
  app.post("/api/calibrate-done", async (_req, res) => {
    await withState(() => Promise.resolve(onUserResponseToCalibration(state)));
    res.json({ ok: true });
  });

  // ── /api/feedback ───────────────────────────────────────────
  // POST { kind: "positive" | "negative", msgIndex?: number }
  // Increments counts.accepted / counts.modified. msgIndex is for
  // future per-message granularity; for now we just bump the global
  // counter (the bubble index is for UI optimistic feedback).
  app.post("/api/feedback", (req: Request, res: Response) => {
    const { kind, msgIndex } = (req.body ?? {}) as {
      kind?: unknown;
      msgIndex?: unknown;
    };
    if (kind !== "positive" && kind !== "negative") {
      return res
        .status(400)
        .json({ error: "kind 必须是 positive 或 negative" });
    }
    void msgIndex; // accepted but unused for now
    state.profile.behavior_stats.accepted += kind === "positive" ? 1 : 0;
    state.profile.behavior_stats.modified += kind === "negative" ? 1 : 0;
    saveProfile(state.profile);

    // v2.3: on positive feedback, auto-write a sediment candidate if
    // the 👍'd message contains an R-C-T-O. The candidate summarizes
    // the 8-dim coverage of the prompt; user reviews it in the
    // 沉淀候选 tab and promotes via /api/promote.
    let autoSediment: { conclusion: string; category: string; scope: string } | null = null;
    if (kind === "positive" && typeof msgIndex === "number") {
      const idx = msgIndex;
      if (idx >= 0 && idx < state.history.length) {
        const m = state.history[idx];
        if (m && m.role === "assistant") {
          const body = extractRctoBody(m.content);
          if (body) {
            const sed = buildAutoSediment(body, {
              conversationId: activeConversationId(),
            });
            if (sed) {
              persistAutoSediment(sed);
              autoSediment = {
                conclusion: sed.conclusion,
                category: sed.category,
                scope: sed.scope,
              };
            }
          }
        }
      }
    }

    res.json({
      ok: true,
      counts: state.profile.behavior_stats,
      autoSediment,
    });
  });

  // ── /api/logs/* ──────────────────────────────────────────────
  app.get("/api/logs/interactions", (_req, res) => {
    res.json(readJsonl("data/interaction_log.jsonl"));
  });
  app.get("/api/logs/candidates", (_req, res) => {
    res.json(readJsonl("data/candidates.jsonl"));
  });
  app.get("/api/logs/optimization", (_req, res) => {
    res.json(state.profile.optimization_log);
  });
  app.get("/api/logs/diagnostics", (_req, res) => {
    res.json(readDiagnostics());
  });

  // v2.4: per-kind log clearer. Lets the UI add a "🧹 清空" button to
  // each tab without losing the user's profile / learning data.
  //   kind = "interactions" → wipe interaction_log.jsonl + turn_diagnostics.jsonl
  //   kind = "candidates"   → wipe candidates.jsonl
  //   kind = "optimization" → wipe state.profile.optimization_log + persist
  //   kind = "all"          → all of the above
  app.post("/api/logs/clear", async (req: Request, res: Response) => {
    const { kind } = (req.body ?? {}) as { kind?: unknown };
    const VALID = new Set(["interactions", "candidates", "optimization", "all"]);
    if (typeof kind !== "string" || !VALID.has(kind)) {
      return res.status(400).json({
        error: "kind 必须是 interactions / candidates / optimization / all 之一",
      });
    }
    const targets: string[] = [];
    try {
      if (kind === "interactions" || kind === "all") {
        for (const f of [
          "data/interaction_log.jsonl",
          "data/turn_diagnostics.jsonl",
        ]) {
          if (existsSync(f)) {
            writeFileSync(f, "");
            targets.push(f);
          }
        }
      }
      if (kind === "candidates" || kind === "all") {
        const f = "data/candidates.jsonl";
        if (existsSync(f)) {
          writeFileSync(f, "");
          targets.push(f);
        }
      }
      if (kind === "optimization" || kind === "all") {
        state.profile.optimization_log = [];
        saveProfile(state.profile);
        targets.push("profile.optimization_log");
      }
      return res.json({ ok: true, targets });
    } catch (e) {
      console.error("[POST /api/logs/clear]", e);
      return res
        .status(500)
        .json({ error: String((e as Error).message ?? e) });
    }
  });

  // ── /api/prompts (prompt library) ────────────────────────────────
  app.get("/api/prompts", (_req, res) => {
    res.json({ entries: listPrompts() });
  });

  // NOTE: static sub-paths must come BEFORE /api/prompts/:id, otherwise
  // Express matches ":id" against "export.md" and returns 404 here.
  app.get("/api/prompts/export.md", (_req, res) => {
    const md = exportPromptsAsMarkdown();
    const date = new Date().toISOString().slice(0, 10);
    res.setHeader("Content-Type", "text/markdown; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="prompts-${date}.md"`,
    );
    res.send(md);
  });

  app.post("/api/prompts/clear", (_req, res) => {
    const removed = clearPrompts();
    res.json({ ok: true, removed });
  });

  app.get("/api/prompts/:id", (req, res) => {
    const p = getPrompt(req.params.id);
    if (!p) return res.status(404).json({ error: "未找到" });
    res.json(p);
  });

  app.delete("/api/prompts/:id", (req, res) => {
    const ok = deletePrompt(req.params.id);
    if (!ok) return res.status(404).json({ error: "未找到" });
    res.json({ ok: true });
  });

  // v2.3: mark/unmark a prompt as a few-shot example.
  app.patch("/api/prompts/:id/example", (req: Request, res: Response) => {
    const { isExample } = (req.body ?? {}) as { isExample?: unknown };
    if (typeof isExample !== "boolean") {
      return res.status(400).json({ error: "isExample (boolean) required" });
    }
    const updated = setExample(req.params.id, isExample);
    if (!updated) return res.status(404).json({ error: "未找到" });
    res.json(updated);
  });

  // v2.3: list only the few-shot examples (for UI + injection).
  app.get("/api/examples", (_req, res) => {
    res.json({ entries: listExamples() });
  });

  // ── /api/provider (runtime provider configuration) ───────────
  // GET   → 返回当前 config（apiKey 脱敏）+ 可用模型列表
  // PATCH → 应用部分更新；空 apiKey 视为保留旧值
  // POST /api/provider/test → 用当前 config 探活
  app.get("/api/provider", (_req, res) => {
    const cfg = loadProviderConfig();
    res.json({
      ...publicView(cfg),
      availableModels: AVAILABLE_MODELS,
    });
  });

  app.get("/api/provider/models", (_req, res) => {
    res.json({ models: AVAILABLE_MODELS });
  });

  app.patch("/api/provider", (req: Request, res: Response) => {
    try {
      const patch = (req.body ?? {}) as Record<string, unknown>;
      const next = applyPatch(patch as any);
      res.json(publicView(next));
    } catch (e) {
      res.status(400).json({ error: (e as Error).message });
    }
  });

  app.post("/api/provider/test", async (_req, res) => {
    const result = await testActiveProvider();
    res.json(result);
  });

  // ── /api/provider/presets (v2.3) ────────────────────────────
  app.get("/api/provider/presets", (_req, res) => {
    res.json({ presets: listPresets() });
  });

  app.post("/api/provider/presets", (req: Request, res: Response) => {
    const { name } = (req.body ?? {}) as { name?: unknown };
    if (typeof name !== "string" || name.trim().length === 0) {
      return res.status(400).json({ error: "name (string) required" });
    }
    try {
      const saved = savePreset(name);
      res.status(201).json(saved);
    } catch (e) {
      res.status(500).json({ error: (e as Error).message });
    }
  });

  app.post("/api/provider/presets/:name/activate", (req: Request, res: Response) => {
    const cfg = activatePreset(req.params.name);
    if (!cfg) return res.status(404).json({ error: "preset not found" });
    res.json(publicView(cfg));
  });

  app.delete("/api/provider/presets/:name", (req: Request, res: Response) => {
    const ok = deletePreset(req.params.name);
    if (!ok) return res.status(404).json({ error: "preset not found" });
    res.json({ ok: true });
  });

  // ── /api/test/reset (E2E only) ───────────────────────────────
  // Wipes all runtime data files AND resets in-memory state. Safe
  // because there's no auth yet (single-user); meant for Playwright
  // beforeEach hooks so each test starts from a clean slate.
  //
  // Keeps `data/provider.json` so the first-run key check stays
  // satisfied — otherwise the v2.3.3 banner pops up + opens the
  // Settings modal, intercepting every subsequent locator.click.
  app.post("/api/test/reset", async (_req, res) => {
    const { existsSync, rmSync, readdirSync } = await import("fs");
    if (existsSync("data")) {
      for (const f of readdirSync("data")) {
        if (f === ".gitkeep" || f === "provider.json" || f === "providers") continue;
        try {
          rmSync(`data/${f}`, { recursive: true, force: true });
        } catch {
          /* noop */
        }
      }
    }
    state.profile = loadProfile();
    state.history = [];
    res.json({ ok: true });
  });

  // ── /api/rcto-templates (built-in R-C-T-O templates) ─────────
  app.get("/api/rcto-templates", (_req, res) => {
    res.json({ templates: listTemplates() });
  });

  // ── /api/requires-provider-key (v2.3.3) ─────────────────────
  // First-run check: new users MUST add a provider key before they can
  // chat. The default mode stays "mock" so the server can boot, but
  // the UI shows a blocking overlay until the user enters a real key.
  app.get("/api/requires-provider-key", (_req, res) => {
    let info;
    try {
      info = getActiveProviderInfo();
    } catch {
      info = { mode: "mock" as const, model: "(mock)", hasKey: false, baseUrl: "" };
    }
    // `hasKey` from getActiveProviderInfo is true for mock too (mock
    // needs no key). For this endpoint, we want "has a real LLM key".
    const isMock = info.mode === "mock";
    const hasRealKey = !isMock && info.hasKey;
    res.json({
      needsKey: isMock || !hasRealKey,
      provider: info.mode,
      model: info.model,
      hasKey: hasRealKey,
    });
  });

  // ── /api/openapi.json + /api/docs (v2.3 Swagger UI) ────────
  app.get("/api/openapi.json", (_req, res) => {
    res.json(buildOpenApiSpec());
  });
  app.get("/api/docs", (_req, res) => {
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.send(SWAGGER_UI_HTML);
  });

  // ── /api/search (global search across conversations + prompts) ─
  app.get("/api/search", (req: Request, res: Response) => {
    const q = String((req.query?.q as string) ?? "").trim();
    if (q.length < 2) {
      return res
        .status(400)
        .json({ error: "query (string, >= 2 chars) required" });
    }
    const r = globalSearch(q);
    res.json({ query: q, ...r });
  });

  // ── /api/data/export (v2.3) ─────────────────────────────────
  // Single JSON dump of everything in data/ + the in-memory profile.
  // Use this for backups or migrating to a new machine. Provider API
  // keys are MASKED — we never expose raw secrets in the export.
  app.get("/api/data/export", (_req, res) => {
    const out: Record<string, unknown> = {
      meta: {
        exportedAt: new Date().toISOString(),
        version: "v2.3",
      },
      profile: toPromptProfile(state.profile),
    };
    out.prompts = listPrompts();
    const convs: Record<string, unknown[]> = {};
    try {
      const reg = getRegistry();
      for (const c of reg.conversations) {
        convs[c.id] = loadConversation(c.id);
      }
      out.conversations_meta = reg.conversations;
      out.conversations = convs;
    } catch {
      out.conversations = {};
    }
    out.logs = {
      interactions: readJsonl("data/interaction_log.jsonl"),
      candidates: readJsonl("data/candidates.jsonl"),
      diagnostics: readDiagnostics(),
    };
    try {
      const cfg = loadProviderConfig();
      out.provider = publicView(cfg);
    } catch {
      out.provider = null;
    }
    const date = new Date().toISOString().slice(0, 10);
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="evolution-host-backup-${date}.json"`,
    );
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.send(JSON.stringify(out, null, 2));
  });

  // ── /api/chat/* (v2.4: free chat, isolated from prompt framework) ──
  // Independent history file. Same provider key. No mode pins, no
  // R-C-T-O, no self-optimization, no profile injection.

  app.get("/api/chat/history", (_req, res) => {
    res.json(loadChatHistory());
  });

  app.post("/api/chat/reset", async (_req, res) => {
    clearChatHistory();
    res.json({ ok: true });
  });

  app.post("/api/chat/message", async (req: Request, res: Response) => {
    try {
      const { content, images } = req.body as {
        content?: unknown;
        images?: unknown;
      };
      if (typeof content !== "string" || content.length === 0) {
        return res.status(400).json({ error: "需要提供 content（字符串）" });
      }
      const validImages = Array.isArray(images)
        ? images.filter(
            (s): s is string =>
              typeof s === "string" && /^data:image\/[a-z]+;base64,/i.test(s),
          )
        : [];
      const chatState: ChatState = {
        history: loadChatHistory().map((m) => ({
          role: m.role,
          content: m.content,
        })),
      };
      const reply = await withState(() =>
        onChatMessage(chatState, content, validImages.map((d) => ({ dataUrl: d }))),
      );
      // Persist AFTER successful reply; the state.history now contains
      // the (user, assistant) pair from this turn.
      const lastPair = chatState.history.slice(-2);
      if (lastPair.length === 2) {
        appendChatTurn(lastPair[0].content, lastPair[1].content, validImages);
      }
      return res.json({ reply });
    } catch (e) {
      console.error("[POST /api/chat/message]", e);
      return res.status(500).json({ error: String((e as Error).message ?? e) });
    }
  });

  app.post("/api/chat/stream", async (req: Request, res: Response) => {
    if (getBackendMode() === "mock") {
      return res
        .status(400)
        .json({ error: "当前 mock 后端不支持 /api/chat/stream，请用 /api/chat/message" });
    }
    const { content, images: streamImagesRaw } = req.body as {
      content?: unknown;
      images?: unknown;
    };
    if (typeof content !== "string" || content.length === 0) {
      return res.status(400).json({ error: "需要提供 content（字符串）" });
    }
    const streamImages = Array.isArray(streamImagesRaw)
      ? (streamImagesRaw as unknown[]).filter(
          (s): s is string =>
            typeof s === "string" && /^data:image\/[a-z]+;base64,/i.test(s),
        )
      : [];

    const ac = new AbortController();
    let clientDisconnected = false;
    res.on("close", () => {
      clientDisconnected = true;
      ac.abort();
    });

    sseHeaders(res);
    try {
      const chatState: ChatState = {
        history: loadChatHistory().map((m) => ({
          role: m.role,
          content: m.content,
        })),
      };
      const result = await withState(() =>
        onChatMessageStream(
          chatState,
          content,
          (chunk) => writeTokenEvent(res, chunk),
          ac.signal,
          streamImages.map((d) => ({ dataUrl: d })),
        ),
      );
      const lastPair = chatState.history.slice(-2);
      if (lastPair.length === 2) {
        appendChatTurn(lastPair[0].content, lastPair[1].content, streamImages);
      }
      writeDoneEvent(res, {
        reply: result.reply,
        turn: {
          hurry: false,
          engaged: false,
          accepted: false,
          modified: false,
          scenario_detected: null,
          impatience_count_after: 0,
          optimization_event: null,
        },
        mode_used: "A🟢",
      });
    } catch (e) {
      if (!clientDisconnected && !res.writableEnded) {
        const msg = (e as Error)?.message ?? String(e);
        writeErrorEvent(res, msg);
      }
    } finally {
      endSse(res);
    }
  });

  app.use("/api", (_req, res) => res.status(404).json({ error: "未找到" }));

  return app;
}

// ─── Free-chat persistence (independent of prompt framework) ──────
// v2.4: chat-mode messages live in their own JSONL so they never
// pollute the prompt-mode conversation history. Same provider key
// (data/provider.json) is used by both modes.
const CHAT_HISTORY_FILE = "data/chat_history.jsonl";

function loadChatHistory(): Message[] {
  if (!existsSync(CHAT_HISTORY_FILE)) return [];
  try {
    return readFileSync(CHAT_HISTORY_FILE, "utf-8")
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line) as Message);
  } catch {
    return [];
  }
}

function appendChatTurn(
  userMsg: string,
  asstMsg: string,
  images?: string[],
): void {
  try {
    const u = JSON.stringify({
      role: "user",
      content: userMsg,
      ts: Date.now(),
      images: images && images.length > 0 ? images : undefined,
    });
    const a = JSON.stringify({
      role: "assistant",
      content: asstMsg,
      ts: Date.now(),
    });
    appendFileSync(CHAT_HISTORY_FILE, u + "\n" + a + "\n");
  } catch {
    /* best-effort */
  }
}

function clearChatHistory(): void {
  if (existsSync(CHAT_HISTORY_FILE)) {
    try {
      unlinkSync(CHAT_HISTORY_FILE);
    } catch {
      /* noop */
    }
  }
}

/**
 * Compute diff between current reply and the previous assistant message
 * in history. Returns null when there's nothing meaningful to compare
 * (no prior R-C-T-O, or the bodies are identical).
 */
function computeRctoDiff(
  currentReply: string,
  history: HostState["history"],
): RctoDiff | null {
  const current = extractRctoBody(currentReply);
  if (!current) return null;
  // Walk back through history to find the prior assistant message
  let prev: string | undefined;
  for (let i = history.length - 1; i >= 0; i--) {
    if (history[i].role === "assistant") {
      prev = history[i].content;
      break;
    }
  }
  if (!prev) return null;
  const prevBody = extractRctoBody(prev);
  if (!prevBody) return null;
  if (prevBody === current) return null;
  return diffRcto(prevBody, current);
}

// ─── Production boot ──────────────────────────────────────────────
// Skip when running under vitest; we want test isolation, not module
// side-effects. Use `WEB_BOOT=0` to also suppress (for advanced uses).
if (
  process.env.NODE_ENV !== "test" &&
  !process.env.VITEST_WORKER_ID &&
  process.env.WEB_BOOT !== "0"
) {
  const app = createApp();
  const port = Number(process.env.PORT) || 3939;
  createServer(app).listen(port, () => {
    console.log(`evolution-host · http://localhost:${port}`);
    console.log(`  backend=${getBackendMode()} · model=${getActiveModel()}`);
  });
}
