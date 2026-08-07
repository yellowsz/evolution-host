// src/conversations.ts
// Multi-conversation CRUD. Each conversation gets its own JSONL file
// under data/conversation-<id>.jsonl. The cross-conv profile
// (mode_grid, behavior_stats, blindspots, …) lives in profile.json.
//
// Migration on first run: read interaction_log.jsonl + turn_diagnostics.jsonl
// (joined on diagnostics_idx) to seed one Default conversation.

import {
  existsSync,
  readFileSync,
  writeFileSync,
  appendFileSync,
  unlinkSync,
} from "fs";
import { createHash, randomUUID } from "crypto";
import type { Message, ModeGrid } from "./types.js";

const REGISTRY_PATH = "data/conversations.json";

export interface ConversationMeta {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
  /**
   * v2.3: per-conversation user-pinned mode. When set, every send in
   * this conversation uses this mode (unless the user explicitly sends
   * a different mode in the request body). Survives reload, isolated
   * per conversation.
   */
  pinned_mode: ModeGrid | null;
}

export interface ConversationRegistry {
  active_id: string;
  conversations: ConversationMeta[];
}

/** Create a new empty conversation. Returns its metadata. */
export function createConversation(title?: string): ConversationMeta {
  const reg = loadRegistry();
  // id 必须全局唯一。`Date.now()` 只有毫秒精度，连续两次调用会撞 id
  // （已被 conversations.test.ts "isolation" 测试捕获）。追加 randomUUID
  // 末 4 段确保同一毫秒内的多个会话互不冲突。
  const id =
    "c-" +
    Date.now().toString(36).padStart(8, "0") +
    "-" +
    randomUUID().slice(0, 4);
  const now = new Date().toISOString();
  const meta: ConversationMeta = {
    id,
    title: title?.trim() || defaultTitle(now, reg.conversations.length + 1),
    created_at: now,
    updated_at: now,
    pinned_mode: null,
  };
  reg.conversations.unshift(meta);
  reg.active_id = id;
  saveRegistry(reg);
  // Touch empty history file so the file exists from day one
  writeFileSync(`data/conversation-${id}.jsonl`, "");
  return meta;
}

/** List conversations (newest first). */
export function listConversations(): ConversationMeta[] {
  return loadRegistry().conversations;
}

/** Get one conversation's metadata. */
export function getConversation(id: string): ConversationMeta | undefined {
  return loadRegistry().conversations.find((c) => c.id === id);
}

/** Rename a conversation. */
export function renameConversation(id: string, title: string): ConversationMeta {
  const reg = loadRegistry();
  const c = reg.conversations.find((c) => c.id === id);
  if (!c) throw new Error(`conversation ${id} not found`);
  c.title = title.trim() || c.title;
  c.updated_at = new Date().toISOString();
  saveRegistry(reg);
  return c;
}

/**
 * Set or clear the per-conversation pinned mode.
 * - mode === null  → unpin (revert to profile.mode_grid for this conv)
 * - mode ∈ enum    → pin
 * Returns the updated meta, or throws if id not found.
 */
export function setConversationMode(
  id: string,
  mode: ModeGrid | null,
): ConversationMeta {
  const reg = loadRegistry();
  const c = reg.conversations.find((c) => c.id === id);
  if (!c) throw new Error(`conversation ${id} not found`);
  c.pinned_mode = mode;
  c.updated_at = new Date().toISOString();
  saveRegistry(reg);
  return c;
}

/** Delete a conversation (and its JSONL). Active moves to next or new. */
export function deleteConversation(id: string): { newActive: string } {
  const reg = loadRegistry();
  const idx = reg.conversations.findIndex((c) => c.id === id);
  if (idx === -1) throw new Error(`conversation ${id} not found`);
  reg.conversations.splice(idx, 1);
  const file = `data/conversation-${id}.jsonl`;
  if (existsSync(file)) unlinkSync(file);
  if (reg.active_id === id) {
    reg.active_id = reg.conversations[0]?.id ?? "";
  }
  saveRegistry(reg);
  return { newActive: reg.active_id };
}

/** Set the active conversation id. */
export function setActive(id: string): ConversationRegistry {
  const reg = loadRegistry();
  if (!reg.conversations.some((c) => c.id === id)) {
    throw new Error(`conversation ${id} not found`);
  }
  reg.active_id = id;
  saveRegistry(reg);
  return reg;
}

/** Append a single turn pair (user + assistant) to a conversation's JSONL. */
export function appendTurn(id: string, userMsg: string, asstMsg: string): void {
  const file = `data/conversation-${id}.jsonl`;
  try {
    const lines =
      JSON.stringify({ role: "user", content: userMsg, ts: Date.now() }) +
      "\n" +
      JSON.stringify({ role: "assistant", content: asstMsg, ts: Date.now() }) +
      "\n";
    appendFileSync(file, lines);
  } catch {
    /* best-effort */
  }
}

/** Read a conversation's full message history. */
export function loadConversation(id: string): Message[] {
  const file = `data/conversation-${id}.jsonl`;
  if (!existsSync(file)) return [];
  try {
    return readFileSync(file, "utf-8")
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line) as Message);
  } catch {
    return [];
  }
}

/** Touch the active conversation's updated_at timestamp. */
export function touchActive(): void {
  const reg = loadRegistry();
  const c = reg.conversations.find((c) => c.id === reg.active_id);
  if (!c) return;
  c.updated_at = new Date().toISOString();
  saveRegistry(reg);
}

/** Return the active conversation id (top-level field on registry). */
export function activeConversationId(): string {
  return loadRegistry().active_id;
}

/** Return the full registry (active_id + list). */
export function getRegistry(): ConversationRegistry {
  return loadRegistry();
}

// ─── internal helpers ─────────────────────────────────────────────

function loadRegistry(): ConversationRegistry {
  if (!existsSync(REGISTRY_PATH)) {
    return runMigration();
  }
  try {
    const raw = JSON.parse(readFileSync(REGISTRY_PATH, "utf-8")) as ConversationRegistry;
    // v2.3 migration: ensure pinned_mode field on every conversation
    if (raw?.conversations && Array.isArray(raw.conversations)) {
      const convs = raw.conversations as unknown as Array<
        Record<string, unknown>
      >;
      for (const c of convs) {
        if (c && typeof c === "object" && !("pinned_mode" in c)) {
          c.pinned_mode = null;
        }
      }
    }
    return raw;
  } catch {
    // corrupted file — treat as fresh
    return runMigration();
  }
}

function saveRegistry(reg: ConversationRegistry): void {
  writeFileSync(REGISTRY_PATH, JSON.stringify(reg, null, 2));
}

function defaultTitle(nowIso: string, ordinal: number): string {
  const d = new Date(nowIso);
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `对话 ${mm}/${dd} #${ordinal}`;
}

/**
 * First-run: seed one conversation from the existing cross-conversation
 * JSONL files (`interaction_log.jsonl` joined with `turn_diagnostics.jsonl`
 * on `diagnostics_idx`). After this returns, `data/conversations.json`
 * is on disk and the first conversation is `active_id`.
 *
 * If no logs exist (fresh install), returns an EMPTY registry without
 * auto-creating a "Default" — `createConversation` will produce one when
 * the user actually starts chatting.
 */
export function runMigration(): ConversationRegistry {
  // Build a join map keyed by diagnostics_idx
  const diagPath = "data/turn_diagnostics.jsonl";
  const diagByIdx = new Map<
    number,
    { user_input: string; reply_len: number; ts: string; idx: number }
  >();
  if (existsSync(diagPath)) {
    for (const line of readFileSync(diagPath, "utf-8").split("\n").filter(Boolean)) {
      try {
        const d = JSON.parse(line) as any;
        diagByIdx.set(d.idx, d);
      } catch {
        /* skip */
      }
    }
  }

  // No diagnostics → empty registry. createConversation will make the
  // first conv when the user sends a message.
  if (diagByIdx.size === 0) {
    const reg: ConversationRegistry = { active_id: "", conversations: [] };
    saveRegistry(reg);
    return reg;
  }

  // Compute a stable id based on first timestamps
  const firstTs = [...diagByIdx.values()][0]?.ts ?? new Date().toISOString();
  const idHash = createHash("sha256")
    .update(firstTs + String(diagByIdx.size))
    .digest("hex")
    .slice(0, 8);
  const id = "c-" + idHash;
  const now = new Date().toISOString();

  // Write the seeded conversation's JSONL
  const seeded: Array<Message> = [];
  const sortedIdx = [...diagByIdx.keys()].sort((a, b) => a - b);
  for (const idx of sortedIdx) {
    const d = diagByIdx.get(idx)!;
    seeded.push({ role: "user", content: d.user_input ?? "", ts: Date.parse(d.ts) || Date.now() });
    seeded.push({
      role: "assistant",
      content: `[从历史日志迁移 — 原回复 ${d.reply_len} 字符；重跑对话可见完整内容]`,
      ts: Date.parse(d.ts) || Date.now(),
    });
  }
  try {
    writeFileSync(
      `data/conversation-${id}.jsonl`,
      seeded.map((m) => JSON.stringify(m)).join("\n") + "\n",
    );
  } catch {
    /* best-effort */
  }

  const reg: ConversationRegistry = {
    active_id: id,
    conversations: [
      {
        id,
        title: "Default",
        created_at: now,
        updated_at: now,
        pinned_mode: null,
      },
    ],
  };
  saveRegistry(reg);
  return reg;
}