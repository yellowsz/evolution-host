// src/promote.ts
// Helpers shared between cli-promote.ts (manual interactive) and server.ts
// (HTTP route). Single source of truth for promoting a sediment candidate.

import { readFileSync, writeFileSync, existsSync } from "fs";
import type { ExperienceCategory, ExperienceEntry } from "./types.js";

/** Returns the next free EXP-NNN id, scanning existing experience. */
export function nextId(existing: ExperienceEntry[]): string {
  const nums = existing
    .map((e) => parseInt(e.id.replace("EXP-", ""), 10))
    .filter((n) => !isNaN(n));
  const max = nums.length > 0 ? Math.max(...nums) : 0;
  return `EXP-${String(max + 1).padStart(3, "0")}`;
}

/**
 * Build & persist a new experience entry from a sediment candidate. Returns
 * the assigned `EXP-NNN` id.
 *
 * `category` is validated against the known union — anything else falls
 * back to "practice".
 */
export function promoteCandidate(input: {
  conclusion: string;
  category: string;
  scope: string;
  raw?: string;
  candidates?: ExperienceEntry[];
}): { id: string; entry: ExperienceEntry; total: number } {
  const known: ExperienceCategory[] = [
    "pitfall",
    "practice",
    "stack-choice",
    "toolchain",
  ];
  const category = (known.includes(input.category as ExperienceCategory)
    ? input.category
    : "practice") as ExperienceCategory;

  const existing: ExperienceEntry[] =
    input.candidates ??
    (existsSync("data/experience.json")
      ? (JSON.parse(readFileSync("data/experience.json", "utf-8")) as ExperienceEntry[])
      : []);

  const id = nextId(existing);
  const today = new Date().toISOString().slice(0, 10);
  const body = `${input.conclusion}\n\n（promoted at ${today}）`;
  const keywords = input.conclusion
    .split(/[，。、；：的 ]/g)
    .filter((w) => w.length >= 2)
    .slice(0, 6);
  const entry: ExperienceEntry = {
    id,
    title: input.conclusion.split(/[，。]/)[0].slice(0, 60),
    category,
    scope: input.scope,
    keywords,
    body,
    status: "pending",
    hit_count: 0,
    created_at: today,
    updated_at: today,
  };

  // Insert at the front (newest first) and persist.
  const updated = [entry, ...existing];
  writeFileSync("data/experience.json", JSON.stringify(updated, null, 2));
  return { id, entry, total: updated.length };
}
