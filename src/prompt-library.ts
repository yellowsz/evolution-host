// src/prompt-library.ts
// Auto-extract R-C-T-O blocks from assistant replies and store them in
// a flat JSON file (`data/prompts.json`). Users can view / copy / delete
// from a dedicated UI tab.
//
// Why not in src/parser.ts? That file is dedicated to sediment candidate
// parsing (append-only JSONL). The prompt library has its own CRUD shape
// (append + delete + list + get + bulk-export) and dedupe logic.

import { readFileSync, writeFileSync, existsSync, mkdirSync } from "fs";
import { dirname } from "path";
import { createHash, randomUUID } from "crypto";
import type { PromptEntry } from "./types.js";

const LIBRARY_PATH = "data/prompts.json";

// ─── R-C-T-O extraction ──────────────────────────────────────────
// Real data uses `## ⚠️ 自检清单` (login/PRD) OR `## ⚠️ 自检` (scraper/
// pagination); accept both. Block content runs from `## 🎯 R · 角色`
// through the close marker inclusive — that's what the user wants to
// copy verbatim. Anything after the close (e.g. `### 📚 教学拆解`) is
// excluded.
const RCTO_START_RE = /^## 🎯 R · 角色\s*$/m;
const RCTO_END_RE = /^## ⚠️ (?:自检|自检清单)\s*$/m;

export function extractRCTO(
  reply: string,
): { title: string; body: string } | null {
  const startMatch = RCTO_START_RE.exec(reply);
  if (!startMatch) return null;
  const tail = reply.slice(startMatch.index + 1);
  const endMatch = RCTO_END_RE.exec(tail);
  if (!endMatch) return null;

  const endAbs = startMatch.index + 1 + endMatch.index + endMatch[0].length;
  const body = reply.slice(startMatch.index, endAbs);

  // Title: first non-empty line after the R header. Strip markdown noise.
  const lines = body.split("\n").slice(1);
  const titleLine = lines.find((l) => l.trim().length > 0) ?? "";
  const title = titleLine
    .replace(/^\s*-\s*/, "") // leading dash list marker (NOT `*` — that would eat bold opening)
    .replace(/\*\*/g, "") // strip ALL bold markers (handles mid-string)
    .replace(/^#+\s*/, "") // inner heading
    .trim()
    .slice(0, 60);

  return { title, body };
}

// ─── Storage ─────────────────────────────────────────────────────

interface LibraryFile {
  entries: PromptEntry[];
}

function readAll(): LibraryFile {
  if (!existsSync(LIBRARY_PATH)) return { entries: [] };
  try {
    const raw = JSON.parse(readFileSync(LIBRARY_PATH, "utf-8"));
    let entries: PromptEntry[];
    if (Array.isArray(raw)) {
      // tolerate legacy / accidental bare-array formats
      entries = raw as PromptEntry[];
    } else {
      entries = (raw as LibraryFile).entries ?? [];
    }
    // v2.3 migration: backfill missing isExample
    for (const e of entries) {
      if (e && typeof e === "object" && e.isExample === undefined) {
        e.isExample = false;
      }
    }
    return { entries };
  } catch {
    return { entries: [] };
  }
}

function writeAll(lib: LibraryFile): void {
  mkdirSync(dirname(LIBRARY_PATH), { recursive: true });
  writeFileSync(LIBRARY_PATH, JSON.stringify(lib, null, 2));
}

function hash(s: string): string {
  return createHash("sha256").update(s).digest("hex").slice(0, 16);
}

// ─── Public API ──────────────────────────────────────────────────

export function listPrompts(): PromptEntry[] {
  return [...readAll().entries].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
}

/** v2.3: list only entries flagged as few-shot examples. */
export function listExamples(): PromptEntry[] {
  return listPrompts().filter((e) => e.isExample);
}

/**
 * v2.3: top N examples, truncated per body to keep prompt size sane.
 * Used by host.ts to inject into the system prompt.
 */
export function topExamples(n = 3, maxCharsPerBody = 800): PromptEntry[] {
  return listExamples()
    .sort((a, b) => {
      // Prefer entries updated more recently (user has been editing them)
      const aT = a.updatedAt || a.createdAt;
      const bT = b.updatedAt || b.createdAt;
      return bT.localeCompare(aT);
    })
    .slice(0, n)
    .map((e) => ({
      ...e,
      body:
        e.body.length > maxCharsPerBody
          ? e.body.slice(0, maxCharsPerBody) + "\n…（截断）"
          : e.body,
    }));
}

export function getPrompt(id: string): PromptEntry | null {
  return readAll().entries.find((e) => e.id === id) ?? null;
}

/**
 * Add a prompt to the library. Dedupes by `sha256(body)` — if the same
 * body already exists, refreshes metadata on the original entry and
 * returns it with `updatedAt` bumped. Returns the (new or refreshed)
 * entry.
 *
 * `isExample` is optional in input — defaults to false. Callers that
 * want to mark as example must opt in explicitly (e.g. when user
 * clicks ⭐ on a prompt card).
 */
export function addPrompt(
  input: Omit<
    PromptEntry,
    "id" | "createdAt" | "updatedAt" | "bodyHash" | "isExample"
  > & { isExample?: boolean },
): PromptEntry {
  const lib = readAll();
  const bodyHash = hash(input.body);
  const now = new Date().toISOString();
  const existing = lib.entries.find((e) => e.bodyHash === bodyHash);
  if (existing) {
    existing.title = input.title || existing.title;
    existing.mode = input.mode || existing.mode;
    existing.scenario = input.scenario || existing.scenario;
    existing.conversationId =
      input.conversationId || existing.conversationId;
    // v2.3: preserve isExample flag when re-saving; caller can override
    if (input.isExample !== undefined) existing.isExample = input.isExample;
    existing.updatedAt = now;
    writeAll(lib);
    return existing;
  }
  const entry: PromptEntry = {
    ...input,
    bodyHash,
    id: randomUUID(),
    createdAt: now,
    updatedAt: now,
    // v2.3: default new entries to NOT being examples. User must opt-in
    // (via 👍 or PATCH /api/prompts/:id/example).
    isExample: input.isExample ?? false,
  };
  lib.entries.push(entry);
  writeAll(lib);
  return entry;
}

export function deletePrompt(id: string): boolean {
  const lib = readAll();
  const before = lib.entries.length;
  lib.entries = lib.entries.filter((e) => e.id !== id);
  if (lib.entries.length === before) return false;
  writeAll(lib);
  return true;
}

export function clearPrompts(): number {
  const lib = readAll();
  const n = lib.entries.length;
  writeAll({ entries: [] });
  return n;
}

/**
 * v2.3: set or clear the `isExample` flag on an entry. Returns the
 * updated entry, or null if id not found.
 */
export function setExample(
  id: string,
  isExample: boolean,
): PromptEntry | null {
  const lib = readAll();
  const entry = lib.entries.find((e) => e.id === id);
  if (!entry) return null;
  entry.isExample = isExample;
  entry.updatedAt = new Date().toISOString();
  writeAll(lib);
  return entry;
}

/**
 * Build a single markdown document with every prompt. Each entry becomes
 * a `## {title}` section followed by the body verbatim. Sent to the
 * browser as a download via /api/prompts/export.md.
 */
export function exportPromptsAsMarkdown(): string {
  const entries = listPrompts();
  const lines: string[] = [
    `# 提示词库导出`,
    ``,
    `> 共 ${entries.length} 条 · 导出时间 ${new Date().toISOString()}`,
    ``,
    `---`,
    ``,
  ];
  for (const e of entries) {
    lines.push(`## ${e.title || "(无标题)"}`, ``);
    lines.push(
      `> 模式 ${e.mode || "—"} · 场景 ${e.scenario || "—"} · 创建 ${e.createdAt}`,
      ``,
    );
    lines.push(e.body, ``, `---`, ``);
  }
  return lines.join("\n");
}