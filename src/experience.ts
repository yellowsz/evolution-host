// src/experience.ts
// Keyword-based experience loading (see IMPLEMENTATION_GUIDE.md §4.3).
// v2.2 should replace with embedding-based retrieval.

import { readFileSync, writeFileSync, existsSync } from "fs";
import type { ExperienceEntry } from "./types.js";
import { IMPATIENCE_KEYWORDS } from "./keywords.js";

export function matchKeywords(
  experience: ExperienceEntry[],
  userInput: string,
  maxHits = 3,
): ExperienceEntry[] {
  if (!experience || experience.length === 0) return [];
  const lower = userInput.toLowerCase();
  const hits: Array<{ entry: ExperienceEntry; score: number }> = [];
  for (const entry of experience) {
    if (entry.status !== "active") continue;
    const matchedKw = entry.keywords.filter((kw) =>
      lower.includes(kw.toLowerCase()),
    );
    if (matchedKw.length > 0) {
      hits.push({ entry, score: matchedKw.length + entry.hit_count * 0.01 });
    }
  }
  hits.sort((a, b) => b.score - a.score);
  return hits.slice(0, maxHits).map((h) => {
    h.entry.hit_count += 1; // in-memory bump; host persists on settle
    return h.entry;
  });
}

export function loadExperience(): ExperienceEntry[] {
  if (!existsSync("data/experience.json")) return [];
  try {
    return JSON.parse(readFileSync("data/experience.json", "utf-8"));
  } catch {
    return [];
  }
}

export function saveExperience(experience: ExperienceEntry[]): void {
  writeFileSync("data/experience.json", JSON.stringify(experience, null, 2));
}

/**
 * Detect / bump impatience signal. v2.1 uses simple keyword list; v2.2 should use a classifier.
 * - If the input contains an impatience signal, returns `prevCount + 1`.
 * - Otherwise, returns `prevCount` unchanged (preserves history; never resets to 0).
 *
 * Named `bumpImpatience` because it monotonically increments; the old `detectImpatience`
 * name was misleading because it conflated "did the user signal hurry this turn" with
 * "what is the cumulative count", and its zero-fallback was discarding history.
 *
 * Signal list is sourced from `src/keywords.ts` so host.ts / mock-model.ts
 * never drift from the single source of truth.
 */
export function detectImpatience(
  userInput: string,
  prevCount: number,
): number {
  const lower = userInput.toLowerCase();
  for (const s of IMPATIENCE_KEYWORDS) {
    if (lower.includes(s.toLowerCase())) return prevCount + 1;
  }
  return prevCount;
}
