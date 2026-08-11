// src/host.ts
// The 7 host contract moments (see IMPLEMENTATION_GUIDE.md §3).

import Anthropic from "@anthropic-ai/sdk";
import type { Profile, PromptVars, ModeGrid } from "./types.js";
import {
  loadProfile,
  saveProfile,
  toPromptProfile,
} from "./profile.js";
import {
  matchKeywords,
  saveExperience,
  detectImpatience,
} from "./experience.js";
import { renderPrompt } from "./renderer.js";
import {
  parseSedimentCandidates,
  persistCandidates,
} from "./parser.js";
import {
  maybeTripCalibration,
  resetCalibration,
} from "./calibrator.js";
import {
  checkLockedModuleTouched,
  appendLockConfirmation,
} from "./lock-check.js";
import { observeAndOptimize } from "./self-optimize.js";
import { callMock } from "./mock-model.js";
import {
  HURRY_REGEX,
  MODIFY_REGEX,
  detectScenario,
} from "./keywords.js";
import { appendEnrichedLog } from "./log-format.js";
import { extractRCTO, addPrompt, topExamples } from "./prompt-library.js";
import { activeConversationId, getConversation } from "./conversations.js";
import {
  loadProviderConfig,
  getActiveProviderInfo,
  defaultBaseUrl,
  type ProviderId,
} from "./provider-config.js";

// ─── Provider selection (runtime, hot-swappable) ─────────────────
// Provider is now read on every request from `data/provider.json` (with
// env-var fallback). The `BACKEND_MODE` / `ACTIVE_MODEL` constants are
// kept as backward-compat shims that resolve to the current state —
// call sites that need to know "are we live right now?" should use
// `getBackendMode()` / `getActiveModel()` instead.
export type BackendMode = ProviderId;

export function getBackendMode(): BackendMode {
  return getActiveProviderInfo().mode;
}
export function getActiveModel(): string {
  return getActiveProviderInfo().model;
}

/** @deprecated use getBackendMode() instead */
export const BACKEND_MODE: BackendMode = getBackendMode();
/** @deprecated use getActiveModel() instead */
export const ACTIVE_MODEL: string = getActiveModel();

// Anthropic SDK client cache. Keyed by apiKey so we re-instantiate when
// the user updates the key via /api/provider.
let anthropicClientCache: { apiKey: string; client: Anthropic } | null = null;
function getAnthropicClient(apiKey: string): Anthropic {
  if (anthropicClientCache && anthropicClientCache.apiKey === apiKey) {
    return anthropicClientCache.client;
  }
  const client = new Anthropic({ apiKey });
  anthropicClientCache = { apiKey, client };
  return client;
}

// Heuristic markers used to decide whether the user "accepted" the prior
// R-C-T-O with no changes requested. We deliberately keep both substring
// forms ("🎯 R") so we remain robust to font-related whitespace tweaks.
const RCTO_HEADER_MARKERS = ["## 🎯 R", "## 🎯R"];

// Result of a streaming turn. Identical shape to what the SSE `done`
// event carries (server wraps it via writeDoneEvent).
export interface StreamTurnResult {
  reply: string;
  mode_used: ModeGrid;
  turn: TurnSignalsLite;
}

/** v2.3: optional image attachments (base64 data URLs). */
export interface ImageAttachment {
  /** base64 data URL, e.g. "data:image/png;base64,..." */
  dataUrl: string;
}
// Lightweight version of TurnSignals for the `done` envelope (the full
// diagnostics live in /api/logs/diagnostics; we don't ship them through
// SSE every turn).
export interface TurnSignalsLite {
  hurry: boolean;
  engaged: boolean;
  accepted: boolean;
  modified: boolean;
  scenario_detected: string | null;
  impatience_count_after: number;
  optimization_event: OptimizationEntryLite | null;
}
export interface OptimizationEntryLite {
  action: string;
  old_mode?: ModeGrid;
  new_mode?: ModeGrid;
}

export interface HostState {
  profile: Profile;
  history: Array<{ role: "user" | "assistant"; content: string }>;
}

export function initState(): HostState {
  return {
    profile: loadProfile(),
    history: [],
  };
}

// ─── Free-chat (independent of the prompt framework) ──────────────
// v2.4: a parallel code path used by the "💬 聊天模式" UI. Deliberately
// DOES NOT touch profile, behavior_stats, optimization_log, locked_modules,
// experience, calibration, R-C-T-O extraction, sedment candidates, or
// self-optimization. The model is invoked directly with a minimal system
// prompt and the raw conversation history. Same provider config as the
// prompt-mode (the user's API key in data/provider.json).
export interface ChatState {
  history: Array<{ role: "user" | "assistant"; content: string }>;
}

export function initChatState(): ChatState {
  return { history: [] };
}

const CHAT_SYSTEM_PROMPT = `你是用户的闲聊助手，可以自由回答任何问题；没有特定框架或行为约束。\n当前日期：{DATE}\n请用简洁、自然、口语化的中文回答，除非用户用其他语言提问。`;

function buildChatSystemPrompt(): string {
  return CHAT_SYSTEM_PROMPT.replace(
    "{DATE}",
    new Date().toISOString().slice(0, 10),
  );
}

/**
 * Synchronous chat reply. No streaming; no prompt-framework side effects.
 * Pushes (user, assistant) onto state.history on success.
 */
export async function onChatMessage(
  state: ChatState,
  userInput: string,
  images?: ImageAttachment[],
): Promise<string> {
  const prompt = buildChatSystemPrompt();
  const cfg = loadProviderConfig();
  const backendMode = cfg.provider;
  const activeModel = cfg.model;
  const userMessage = buildVisionMessage(userInput, images, "openai");
  let reply = "";
  if (backendMode === "deepseek" && cfg.apiKey) {
    const base = cfg.baseUrl || defaultBaseUrl("deepseek");
    const resp = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify({
        model: activeModel,
        max_tokens: 4096,
        temperature: 0.7,
        messages: [
          { role: "system", content: prompt },
          ...state.history,
          userMessage,
        ],
      }),
    });
    if (!resp.ok) {
      const errBody = await resp.text().catch(() => "");
      throw new Error(
        `DeepSeek ${resp.status} ${resp.statusText}: ${errBody.slice(0, 200)}`,
      );
    }
    const data = (await resp.json()) as {
      choices: Array<{ message?: { content?: string } }>;
    };
    reply = data.choices?.[0]?.message?.content ?? "";
  } else if (backendMode === "anthropic" && cfg.apiKey) {
    const client = getAnthropicClient(cfg.apiKey);
    const userBlock = buildVisionMessage(userInput, images, "anthropic");
    const resp = await client.messages.create({
      model: activeModel,
      max_tokens: 4096,
      system: prompt,
      messages: [
        ...state.history,
        userBlock,
      ] as any,
    });
    reply = resp.content[0].type === "text" ? resp.content[0].text : "";
  } else {
    // mock fallback — echo with a small prefix so the user can tell mock
    // chat from real chat in the bubble.
    const imgPrefix = images && images.length > 0
      ? `[收到 ${images.length} 张图片] `
      : "";
    reply = `${imgPrefix}（mock 回复）你说：${userInput}`;
  }
  state.history.push({ role: "user", content: userInput });
  state.history.push({ role: "assistant", content: reply });
  return reply;
}

/**
 * Streaming chat reply. Same isolation as onChatMessage. Streams tokens
 * via the supplied `onToken` callback.
 */
export async function onChatMessageStream(
  state: ChatState,
  userInput: string,
  onToken: (chunk: string) => void,
  signal?: AbortSignal,
  images?: ImageAttachment[],
): Promise<{ reply: string }> {
  const prompt = buildChatSystemPrompt();
  const cfg = loadProviderConfig();
  const backendMode = cfg.provider;
  const activeModel = cfg.model;
  let reply = "";

  if (backendMode === "deepseek" && cfg.apiKey) {
    const base = cfg.baseUrl || defaultBaseUrl("deepseek");
    const userMessage = buildVisionMessage(userInput, images, "openai");
    const resp = await fetch(`${base}/chat/completions`, {
      method: "POST",
      signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify({
        model: activeModel,
        max_tokens: 4096,
        temperature: 0.7,
        stream: true,
        messages: [
          { role: "system", content: prompt },
          ...state.history,
          userMessage,
        ],
      }),
    });
    if (!resp.ok || !resp.body) {
      const errBody = await resp.text().catch(() => "");
      throw new Error(
        `DeepSeek ${resp.status} ${resp.statusText}: ${errBody.slice(0, 200)}`,
      );
    }
    reply = await streamFromSseBody(resp.body, onToken, signal);
  } else if (backendMode === "anthropic" && cfg.apiKey) {
    const client = getAnthropicClient(cfg.apiKey);
    const userBlock = buildVisionMessage(userInput, images, "anthropic");
    const collected: string[] = [];
    const stream = client.messages.stream({
      model: activeModel,
      max_tokens: 4096,
      system: prompt,
      messages: [
        ...state.history,
        userBlock,
      ] as any,
    });
    if (signal) {
      const onAbort = () => {
        try {
          stream.controller?.abort();
        } catch {
          /* ignore */
        }
      };
      if (signal.aborted) onAbort();
      else signal.addEventListener("abort", onAbort, { once: true });
    }
    for await (const ev of stream) {
      if (
        ev.type === "content_block_delta" &&
        "delta" in ev &&
        (ev.delta as any)?.type === "text_delta" &&
        typeof (ev.delta as any).text === "string"
      ) {
        const t = (ev.delta as any).text as string;
        collected.push(t);
        onToken(t);
      }
    }
    reply = collected.join("");
  } else {
    // mock: emit whole reply in one chunk
    const imgPrefix = images && images.length > 0
      ? `[收到 ${images.length} 张图片] `
      : "";
    reply = `${imgPrefix}（mock 回复）你说：${userInput}`;
    onToken(reply);
  }

  state.history.push({ role: "user", content: userInput });
  state.history.push({ role: "assistant", content: reply });
  return { reply };
}

export async function onUserMessage(
  state: HostState,
  userInput: string,
  images?: ImageAttachment[],
): Promise<string> {
  const { profile } = state;

  // ② trip calibration if it's time
  maybeTripCalibration(profile);

  // ③ build experience context (keywords)
  const activeExperience = matchKeywords(profile.experience, userInput);
  const activePayload = activeExperience.map((e) => ({
    id: e.id,
    title: e.title,
    body: e.body,
  }));

  // ④ assemble variables
  const vars: PromptVars = {
    USER_PROFILE: JSON.stringify(toPromptProfile(profile), null, 2),
    ACTIVE_EXPERIENCE: JSON.stringify(activePayload, null, 2),
    CURRENT_DATE: new Date().toISOString().slice(0, 10),
    IMPATIENCE_COUNT: String(detectImpatience(userInput, profile.interaction_count)),
    MODE: (process.env.MODE as PromptVars["MODE"]) || "normal",
    FEW_SHOT_EXAMPLES: buildFewShot(),
  };

  // ⑤ render prompt
  const prompt = renderPrompt("prompts/SYSTEM_PROMPT.md", vars);

  // ⑥ call model — DeepSeek → Anthropic → mock. Each branch reads the
  // CURRENT provider config so a /api/provider update takes effect on
  // the very next request, no restart needed.
  const providerCfg = loadProviderConfig();
  const backendMode = providerCfg.provider;
  const activeModel = providerCfg.model;
  let reply: string;
  if (backendMode === "deepseek") {
    const base = providerCfg.baseUrl || defaultBaseUrl("deepseek");
    // v2.3: if images attached, format as OpenAI vision content blocks.
    const userMessage = buildVisionMessage(userInput, images, "openai");
    const resp = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${providerCfg.apiKey}`,
      },
      body: JSON.stringify({
        model: activeModel,
        max_tokens: 4096,
        temperature: 0.6,
        messages: [
          { role: "system", content: prompt },
          ...state.history,
          userMessage,
        ],
      }),
    });
    if (!resp.ok) {
      const errBody = await resp.text().catch(() => "");
      throw new Error(
        `DeepSeek ${resp.status} ${resp.statusText}: ${errBody.slice(0, 200)}`,
      );
    }
    const data = (await resp.json()) as {
      choices: Array<{ message?: { content?: string } }>;
    };
    reply = data.choices?.[0]?.message?.content ?? "";
  } else if (backendMode === "anthropic" && providerCfg.apiKey) {
    const client = getAnthropicClient(providerCfg.apiKey);
    // v2.3: Anthropic takes system separately + content blocks array.
    const userMessage = buildVisionMessage(userInput, images, "anthropic") as any;
    const resp = await client.messages.create({
      model: activeModel,
      max_tokens: 4096,
      system: prompt,
      messages: [
        ...state.history,
        userMessage,
      ],
    });
    reply =
      resp.content[0].type === "text" ? resp.content[0].text : "";
  } else {
    // mock: append image placeholder so the model "sees" attachments
    reply = await callMock(prompt, mockImagePrefix(images) + userInput, vars, profile);
  }

  // ⑦ post-processing
  const lockResult = checkLockedModuleTouched(reply, profile);
  if (lockResult.touched) {
    reply = appendLockConfirmation(reply, lockResult);
  }

  // ⑧ parse sediment candidates (don't write yet — host never writes from model output directly)
  const candidates = parseSedimentCandidates(reply);
  if (candidates.length > 0) {
    persistCandidates(candidates);
  }

  // ⑧.5 prompt library: extract any R-C-T-O block and save it
  const rctoSync = extractRCTO(reply);
  if (rctoSync) {
    addPrompt({
      title: rctoSync.title,
      body: rctoSync.body,
      mode: detectModeFromReply(reply),
      scenario: userInput.slice(0, 80),
      conversationId: activeConversationId(),
    });
  }

  // ⑨ self-optimization signal detection + observation
  // NOTE: `accepted` semantically means "user accepted the PREVIOUS turn's
  // R-C-T-O without modification". The prior assistant message lives at
  // history[-2] just before we push this turn's pair; reading the current
  // reply would compare the model output against itself, which is wrong.
  const hurry = HURRY_REGEX.test(userInput);
  const engaged = userInput.length > 30 && /[?？。]/.test(userInput); // rich answer with sentence end
  const modified = MODIFY_REGEX.test(userInput);
  const priorAssistant = lastAssistantMessage(state);
  const accepted =
    !hurry &&
    !modified &&
    userInput.length < 20 &&
    !!priorAssistant &&
    RCTO_HEADER_MARKERS.some((m) => priorAssistant!.includes(m));
  const detectedMode = detectModeFromReply(reply);
  // Snapshot optimization_log length to detect any newly-pushed entries.
  const logLenBefore = profile.optimization_log.length;
  const { announcement } = observeAndOptimize(
    profile,
    {
      hurry,
      engaged,
      accepted,
      modified,
      quiz_correct: false,
      mode: detectedMode,
    },
    activeConvPinnedMode(),
  );
  if (announcement && !reply.includes("当前模式")) {
    reply = reply + "\n\n> 💡 " + announcement;
  }
  const optimization_event =
    profile.optimization_log.length > logLenBefore
      ? profile.optimization_log[profile.optimization_log.length - 1]
      : null;

  // ⑩ update history (do this AFTER reading priorAssistant so the index
  // points at the previous-turn assistant message, not this one).
  state.history.push({ role: "user", content: userInput });
  state.history.push({ role: "assistant", content: reply });

  // ⑪ persist + enriched log
  saveProfile(profile);
  if (activeExperience.length > 0) {
    saveExperience(profile.experience);
  }
  const scenarioDetected = detectScenario(userInput.toLowerCase());
  appendEnrichedLog({
    user_input: userInput,
    mode_used: detectedMode,
    hurry,
    engaged,
    accepted,
    modified,
    locked: lockResult.touched,
    scenario_detected: scenarioDetected,
    impatience_count_after: profile.interaction_count, // bumped earlier in maybeTripCalibration
    active_exp_count: activeExperience.length,
    candidates_count: candidates.length,
    reply_len: reply.length,
    optimization_event,
  });

  return reply;
}

/** Helper for the calibration "user responded" reset. */
export function onUserResponseToCalibration(state: HostState): void {
  resetCalibration(state.profile);
}

/**
 * Return the most recent assistant message in history (the one BEFORE this
 * turn's pair is appended). Returns undefined on the first turn.
 */
function lastAssistantMessage(state: HostState): string | undefined {
  for (let i = state.history.length - 1; i >= 0; i--) {
    if (state.history[i].role === "assistant") {
      return state.history[i].content;
    }
  }
  return undefined;
}

/**
 * v2.3: pin lookup for the active conversation. Returned to
 * self-optimize so it can skip auto-switching when the user has
 * explicitly pinned a mode for this conversation.
 */
function activeConvPinnedMode(): ModeGrid | null {
  return getConversation(activeConversationId())?.pinned_mode ?? null;
}

/**
 * v2.3: build a vision-capable user message in the shape the target
 * provider expects. For text-only, returns a plain `{ content: string }`.
 * For images, returns content blocks with image_url (OpenAI-style) or
 * image blocks (Anthropic-style). Anthropic takes system separately,
 * but content blocks are fine in the user message itself.
 */
function buildVisionMessage(
  text: string,
  images: ImageAttachment[] | undefined,
  flavor: "openai" | "anthropic",
): {
  role: "user";
  content: string | Array<Record<string, unknown>>;
} {
  if (!images || images.length === 0) {
    return { role: "user", content: text };
  }
  const blocks: Array<Record<string, unknown>> = [];
  for (const img of images) {
    if (flavor === "openai") {
      blocks.push({
        type: "image_url",
        image_url: { url: img.dataUrl },
      });
    } else {
      // Anthropic: extract base64 + media type
      const m = /^data:([^;]+);base64,(.*)$/i.exec(img.dataUrl);
      if (m) {
        blocks.push({
          type: "image",
          source: {
            type: "base64",
            media_type: m[1],
            data: m[2],
          },
        });
      } else {
        // Fallback: treat as text reference
        blocks.push({ type: "text", text: `[图片: ${img.dataUrl.slice(0, 32)}…]` });
      }
    }
  }
  blocks.push({ type: "text", text });
  // Cast: the Anthropic SDK expects specific block types but our generic
  // shape satisfies the structural requirement at runtime.
  return { role: "user", content: blocks } as unknown as {
    role: "user";
    content: string | Array<Record<string, unknown>>;
  };
}

function mockImagePrefix(images: ImageAttachment[] | undefined): string {
  if (!images || images.length === 0) return "";
  return images
    .map((img, i) => {
      const m = /^data:image\/([^;]+);/i.exec(img.dataUrl);
      const fmt = m ? m[1].toUpperCase() : "IMG";
      return `[附件 ${i + 1}：${fmt} 图片]`;
    })
    .join(" ") + "\n";
}

/**
 * v2.3: build the FEW_SHOT_EXAMPLES block for the system prompt.
 * Returns a markdown string with up to 3 user-approved examples,
 * or an empty string if no examples exist. Each example is labelled
 * `[EXP-{id}]` so the model can reference it in generated R-C-T-O
 * ("按 EXP-001 范例的方式写").
 */
function buildFewShot(): string {
  const examples = topExamples(3);
  if (examples.length === 0) return "";
  const blocks = examples.map(
    (e, i) =>
      `\n### 📚 范例 ${i + 1} · [EXP-${e.id.slice(0, 6)}]\n` +
      `> ${e.title || "（无标题）"} · 场景：${e.scenario || "—"} · 模式：${e.mode || "—"}\n\n` +
      e.body,
  );
  return blocks.join("\n\n---\n");
}

/** Best-effort: figure out which mode the mock reply came from. */
function detectModeFromReply(reply: string): ModeGrid {
  if (reply.includes("B🟡") && !reply.includes("A🟢") && !reply.includes("A🟡") && !reply.includes("B🟢")) return "B🟡";
  if (reply.includes("A🟡")) return "A🟡";
  if (reply.includes("B🟢")) return "B🟢";
  return "A🟢";
}

/**
 * Streaming sibling of `onUserMessage`. Same 11-step contract, same
 * signal detection, same persistence. The only difference: live providers
 * receive a `stream: true` request and we forward each upstream chunk
 * to the `onToken` callback as it arrives. For mock (and any future
 * instant backend) we feed the whole reply in one callback.
 *
 * Aborts cleanly if the caller's `AbortSignal` is signaled; upstream
 * `fetch` is also aborted, so we don't waste tokens.
 */
export async function onUserMessageStream(
  state: HostState,
  userInput: string,
  onToken: (chunk: string) => void,
  signal?: AbortSignal,
  images?: ImageAttachment[],
): Promise<StreamTurnResult> {
  const { profile } = state;
  maybeTripCalibration(profile);

  const activeExperience = matchKeywords(profile.experience, userInput);
  const activePayload = activeExperience.map((e) => ({
    id: e.id,
    title: e.title,
    body: e.body,
  }));

  const vars: PromptVars = {
    USER_PROFILE: JSON.stringify(toPromptProfile(profile), null, 2),
    ACTIVE_EXPERIENCE: JSON.stringify(activePayload, null, 2),
    CURRENT_DATE: new Date().toISOString().slice(0, 10),
    IMPATIENCE_COUNT: String(detectImpatience(userInput, profile.interaction_count)),
    MODE: (process.env.MODE as PromptVars["MODE"]) || "normal",
    FEW_SHOT_EXAMPLES: buildFewShot(),
  };

  const prompt = renderPrompt("prompts/SYSTEM_PROMPT.md", vars);
  const priorAssistant = lastAssistantMessage(state);

  // ⑥ stream-collect the reply; same shape of turn-observation after.
  const collected: string[] = [];
  const reply = await streamFromBackend(
    profile,
    prompt,
    state.history,
    userInput,
    (chunk) => {
      collected.push(chunk);
      onToken(chunk);
    },
    signal,
    images,
  );

  // ⑦ post-processing
  const lockResult = checkLockedModuleTouched(reply, profile);
  let final = reply;
  if (lockResult.touched) {
    const appended = appendLockConfirmation(reply, lockResult);
    // 锁检测后追加内容也照常推一条 token，让前端看到完整尾部
    const tail = appended.slice(reply.length);
    if (tail) onToken(tail);
    final = appended;
  }

  // ⑧ sediment candidates (don't write directly; persist on settle)
  const candidates = parseSedimentCandidates(final);
  if (candidates.length > 0) {
    persistCandidates(candidates);
  }

  // ⑧.5 prompt library: extract any R-C-T-O block and save it
  const rctoStream = extractRCTO(final);
  if (rctoStream) {
    addPrompt({
      title: rctoStream.title,
      body: rctoStream.body,
      mode: detectModeFromReply(final),
      scenario: userInput.slice(0, 80),
      conversationId: activeConversationId(),
    });
  }

  // ⑨ self-optimization signal detection (same as onUserMessage)
  const hurry = HURRY_REGEX.test(userInput);
  const engaged = userInput.length > 30 && /[?？。]/.test(userInput);
  const modified = MODIFY_REGEX.test(userInput);
  const accepted =
    !hurry &&
    !modified &&
    userInput.length < 20 &&
    !!priorAssistant &&
    RCTO_HEADER_MARKERS.some((m) => priorAssistant!.includes(m));
  const replyMode = detectModeFromReply(final);
  // We use `replyMode` (rather than pre-computed detectedMode) because
  // streamed tokens only become comparable once the full reply is in.
  const logLenBefore = profile.optimization_log.length;
  const { announcement } = observeAndOptimize(profile, {
    hurry,
    engaged,
    accepted,
    modified,
    quiz_correct: false,
    mode: replyMode,
  });
  let final2 = final;
  if (announcement && !final2.includes("当前模式")) {
    final2 = final2 + "\n\n> 💡 " + announcement;
    const tail = final2.slice(final.length);
    if (tail) onToken(tail);
  }
  const optimization_event =
    profile.optimization_log.length > logLenBefore
      ? {
          action:
            profile.optimization_log[profile.optimization_log.length - 1]
              .action,
          old_mode: profile.optimization_log[
            profile.optimization_log.length - 1
          ].old_mode,
          new_mode: profile.optimization_log[
            profile.optimization_log.length - 1
          ].new_mode,
        }
      : null;

  // ⑩ update history
  state.history.push({ role: "user", content: userInput });
  state.history.push({ role: "assistant", content: final2 });

  // ⑪ persist + enriched log
  saveProfile(profile);
  if (activeExperience.length > 0) {
    saveExperience(profile.experience);
  }
  const scenarioDetected = detectScenario(userInput.toLowerCase());
  appendEnrichedLog({
    user_input: userInput,
    mode_used: replyMode,
    hurry,
    engaged,
    accepted,
    modified,
    locked: lockResult.touched,
    scenario_detected: scenarioDetected,
    impatience_count_after: profile.interaction_count,
    active_exp_count: activeExperience.length,
    candidates_count: candidates.length,
    reply_len: final2.length,
    optimization_event:
      profile.optimization_log.length > logLenBefore
        ? profile.optimization_log[profile.optimization_log.length - 1]
        : null,
  });

  return {
    reply: final2,
    mode_used: replyMode,
    turn: {
      hurry,
      engaged,
      accepted,
      modified,
      scenario_detected: scenarioDetected,
      impatience_count_after: profile.interaction_count,
      optimization_event,
    },
  };
}

/**
 * Dispatch to the correct streaming backend. Returns the full reply
 * (also forwards each chunk to `onChunk`).
 *
 * - DeepSeek: `fetch` with `stream:true`, parse `data: {...}` frames.
 * - Anthropic: SDK `messages.stream()`, accumulate text deltas.
 * - Mock: emit the whole reply in one chunk.
 * Aborts on `signal.aborted`.
 */
async function streamFromBackend(
  _profile: Profile,
  prompt: string,
  history: Array<{ role: "user" | "assistant"; content: string }>,
  userInput: string,
  onChunk: (s: string) => void,
  signal?: AbortSignal,
  images?: ImageAttachment[],
): Promise<string> {
  const providerCfg = loadProviderConfig();
  const backendMode = providerCfg.provider;
  const activeModel = providerCfg.model;

  // Mock: instant — emit once, return whole reply.
  if (backendMode === "mock") {
    const reply = await callMock(
      prompt,
      mockImagePrefix(images) + userInput,
      { USER_PROFILE: "", MODE_GRID: undefined } as any,
      _profile as any,
    );
    onChunk(reply);
    return reply;
  }

  // DeepSeek (OpenAI-compatible, stream:true)
  if (backendMode === "deepseek") {
    const base = providerCfg.baseUrl || defaultBaseUrl("deepseek");
    const userMessage = buildVisionMessage(userInput, images, "openai");
    const resp = await fetch(`${base}/chat/completions`, {
      method: "POST",
      signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${providerCfg.apiKey}`,
      },
      body: JSON.stringify({
        model: activeModel,
        max_tokens: 4096,
        temperature: 0.6,
        stream: true,
        messages: [
          { role: "system", content: prompt },
          ...history,
          userMessage,
        ],
      }),
    });
    if (!resp.ok || !resp.body) {
      const errBody = await resp.text().catch(() => "");
      throw new Error(
        `DeepSeek ${resp.status} ${resp.statusText}: ${errBody.slice(0, 200)}`,
      );
    }
    return await streamFromSseBody(resp.body, onChunk, signal);
  }

  // Anthropic: SDK streaming
  if (backendMode === "anthropic" && providerCfg.apiKey) {
    const client = getAnthropicClient(providerCfg.apiKey);
    const collected: string[] = [];
    const stream = client.messages.stream({
      model: activeModel,
      max_tokens: 4096,
      system: prompt,
      messages: [
        ...history,
        buildVisionMessage(userInput, images, "anthropic"),
      ] as any,
    });
    if (signal) {
      const onAbort = () => {
        try {
          stream.controller?.abort();
        } catch {
          // ignore
        }
      };
      if (signal.aborted) onAbort();
      else signal.addEventListener("abort", onAbort, { once: true });
    }
    for await (const ev of stream) {
      if (
        ev.type === "content_block_delta" &&
        "delta" in ev &&
        (ev.delta as any)?.type === "text_delta" &&
        typeof (ev.delta as any).text === "string"
      ) {
        const t = (ev.delta as any).text as string;
        collected.push(t);
        onChunk(t);
      }
    }
    return collected.join("");
  }

  // Fallback (shouldn't happen): empty
  return "";
}

/** Read an SSE-streamed response body and forward only the `delta`-content chunks. */
async function streamFromSseBody(
  body: ReadableStream<Uint8Array>,
  onChunk: (s: string) => void,
  signal?: AbortSignal,
): Promise<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buf = "";
  const collected: string[] = [];
  try {
    while (true) {
      if (signal?.aborted) {
        try {
          await reader.cancel();
        } catch {
          /* noop */
        }
        break;
      }
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      // DeepSeek emits frames separated by \n\n; we may receive partial.
      let nl: number;
      while ((nl = buf.indexOf("\n\n")) !== -1) {
        const frame = buf.slice(0, nl);
        buf = buf.slice(nl + 2);
        for (const line of frame.split("\n")) {
          if (!line.startsWith("data:")) continue;
          const payload = line.slice(5).trim();
          if (!payload || payload === "[DONE]") continue;
          try {
            const obj = JSON.parse(payload);
            const delta = obj?.choices?.[0]?.delta?.content;
            if (typeof delta === "string" && delta.length > 0) {
              collected.push(delta);
              onChunk(delta);
            }
          } catch {
            // ignore parse failure on heartbeat lines etc.
          }
        }
      }
    }
    // Flush trailing buffer (no trailing \n\n)
    if (buf.trim().length > 0 && buf.startsWith("data:")) {
      const payload = buf.slice(5).trim();
      if (payload && payload !== "[DONE]") {
        try {
          const obj = JSON.parse(payload);
          const delta = obj?.choices?.[0]?.delta?.content;
          if (typeof delta === "string" && delta.length > 0) {
            collected.push(delta);
            onChunk(delta);
          }
        } catch {
          /* noop */
        }
      }
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      /* noop */
    }
  }
  return collected.join("");
}
