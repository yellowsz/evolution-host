// src/search.ts
// v2.3: global search across all conversations + prompt library.

import { readFileSync, readdirSync, existsSync, statSync } from "fs";
import type { PromptEntry } from "./types.js";

const PROMPTS_PATH = "data/prompts.json";
const CONVERSATIONS_DIR = "data";
const SNIPPET_RADIUS = 40;

export type SearchKind = "message" | "prompt";

export interface SearchHit {
  kind: SearchKind;
  /** for messages: conversation id; for prompts: prompt id */
  id: string;
  /** display label — for messages: conversation title; for prompts: prompt title */
  label: string;
  /** the matched text (snippet around the match) */
  snippet: string;
  /** ISO timestamp */
  ts: string;
  /** optional mode label */
  mode?: string;
}

function makeSnippet(text: string, idx: number, termLen: number): string {
  const start = Math.max(0, idx - SNIPPET_RADIUS);
  const end = Math.min(text.length, idx + termLen + SNIPPET_RADIUS);
  const prefix = start > 0 ? "…" : "";
  const suffix = end < text.length ? "…" : "";
  return prefix + text.slice(start, end) + suffix;
}

/**
 * Search all conversation JSONL files. Returns matching user or
 * assistant messages, with a snippet around the first hit.
 */
function searchConversations(term: string): SearchHit[] {
  if (!existsSync(CONVERSATIONS_DIR)) return [];
  const lower = term.toLowerCase();
  const hits: SearchHit[] = [];

  const files = readdirSync(CONVERSATIONS_DIR).filter(
    (f) => f.startsWith("conversation-") && f.endsWith(".jsonl"),
  );

  // Build a label map from registry (best effort — file may not exist
  // on a fresh install). Look up conversation titles by id.
  const registryPath = "data/conversations.json";
  const titleById = new Map<string, string>();
  if (existsSync(registryPath)) {
    try {
      const reg = JSON.parse(readFileSync(registryPath, "utf-8")) as {
        conversations?: Array<{ id: string; title: string }>;
      };
      for (const c of reg.conversations ?? []) titleById.set(c.id, c.title);
    } catch {
      /* ignore */
    }
  }

  for (const f of files) {
    const id = f.replace(/^conversation-/, "").replace(/\.jsonl$/, "");
    const path = `${CONVERSATIONS_DIR}/${f}`;
    let raw: string;
    try {
      raw = readFileSync(path, "utf-8");
    } catch {
      continue;
    }
    const lines = raw.split("\n").filter(Boolean);
    for (const line of lines) {
      try {
        const msg = JSON.parse(line) as {
          role?: string;
          content?: string;
          ts?: number;
        };
        const text = msg.content ?? "";
        const idx = text.toLowerCase().indexOf(lower);
        if (idx < 0) continue;
        hits.push({
          kind: "message",
          id,
          label: titleById.get(id) ?? id,
          snippet: makeSnippet(text, idx, term.length),
          ts: msg.ts ? new Date(msg.ts).toISOString() : "",
          mode: msg.role === "assistant" ? "assistant" : "user",
        });
      } catch {
        /* skip malformed line */
      }
    }
  }

  // newest first
  hits.sort((a, b) => (b.ts ?? "").localeCompare(a.ts ?? ""));
  return hits;
}

/** Search the prompt library (data/prompts.json). */
function searchPrompts(term: string): SearchHit[] {
  if (!existsSync(PROMPTS_PATH)) return [];
  let entries: PromptEntry[];
  try {
    const raw = JSON.parse(readFileSync(PROMPTS_PATH, "utf-8")) as
      | PromptEntry[]
      | { entries: PromptEntry[] };
    entries = Array.isArray(raw) ? raw : (raw.entries ?? []);
  } catch {
    return [];
  }
  const lower = term.toLowerCase();
  const hits: SearchHit[] = [];
  for (const e of entries) {
    const haystack = `${e.title}\n${e.body}\n${e.scenario ?? ""}`;
    const idx = haystack.toLowerCase().indexOf(lower);
    if (idx < 0) continue;
    hits.push({
      kind: "prompt",
      id: e.id,
      label: e.title || "(无标题)",
      snippet: makeSnippet(haystack, idx, term.length),
      ts: e.updatedAt || e.createdAt,
      mode: e.mode,
    });
  }
  hits.sort((a, b) => (b.ts ?? "").localeCompare(a.ts ?? ""));
  return hits;
}

/**
 * Combined search: messages + prompts. Caps each at `limit` to avoid
 * huge responses. Empty / short term returns [].
 */
export function globalSearch(
  term: string,
  limit = 30,
): { messages: SearchHit[]; prompts: SearchHit[] } {
  const t = term.trim();
  if (t.length < 2) return { messages: [], prompts: [] };
  return {
    messages: searchConversations(t).slice(0, limit),
    prompts: searchPrompts(t).slice(0, limit),
  };
}
