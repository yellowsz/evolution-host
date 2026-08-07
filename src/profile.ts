// src/profile.ts
// Profile CRUD with v1→v2 migration built-in.

import { readFileSync, writeFileSync, existsSync } from "fs";
import type { Profile } from "./types.js";

const PROFILE_PATH = "data/profile.json";

export function emptyProfile(userIdHash = "local"): Profile {
  const today = new Date().toISOString().slice(0, 10);
  return {
    schema_version: 2,
    user_id_hash: userIdHash,
    created_at: today,
    updated_at: today,
    skill: {},
    style: { verbosity: "balanced", lang: "auto", examples: "balanced", tone: "direct" },
    learning: { preference: "mixed", proactivity: "balanced" },
    blindspots: [],
    experience: [],
    project_lessons: [],
    locked_modules: [],
    milestones: [],
    interaction_count: 0,
    calibration_pending: false,
    // v3 self-optimization defaults
    new_user: true,
    mode_grid: "A🟢",
    behavior_stats: {
      hurry_signals: 0,
      engaged_answers: 0,
      accepted: 0,
      modified: 0,
      quiz_correct: 0,
    },
    optimization_log: [],
    pinned_mode: null,
    pending_clarification: null,
  };
}

/** v1 → v2 最小迁移（参见 MEMORY_SCHEMA.md §5.1）
 *
 * Always applies the "ensure new fields exist" pass, even for v2
 * profiles loaded from older v2.1 dumps that don't have v2.2 fields
 * like `pinned_mode`. The early `return p as Profile` was a latent
 * bug — pinned-mode test caught it.
 */
export function migrateV1ToV2(p: any): Profile {
  if (p == null) return emptyProfile(); // null / undefined → safe default
  p.schema_version = 2; // always promote; v1 → v2, and v2.x → v2.y
  p.experience = p.experience ?? [];
  p.project_lessons = p.project_lessons ?? [];
  p.locked_modules = p.locked_modules ?? [];
  p.calibration_pending = p.calibration_pending ?? false;
  // v3 fields
  p.new_user = p.new_user ?? true;
  p.mode_grid = p.mode_grid ?? "A🟢";
  p.behavior_stats = p.behavior_stats ?? {
    hurry_signals: 0,
    engaged_answers: 0,
    accepted: 0,
    modified: 0,
    quiz_correct: 0,
  };
  p.optimization_log = p.optimization_log ?? [];
  // v2.2 fields
  p.pinned_mode = p.pinned_mode ?? null;
  p.pending_clarification = p.pending_clarification ?? null;
  return p as Profile;
}

export function loadProfile(): Profile {
  if (!existsSync(PROFILE_PATH)) {
    return emptyProfile();
  }
  const raw = JSON.parse(readFileSync(PROFILE_PATH, "utf-8"));
  return migrateV1ToV2(raw);
}

export function saveProfile(p: Profile): void {
  p.updated_at = new Date().toISOString().slice(0, 10);
  writeFileSync(PROFILE_PATH, JSON.stringify(p, null, 2));
}

export function appendLog(event: Record<string, unknown>): void {
  const line = JSON.stringify({ ts: Date.now(), ...event }) + "\n";
  try {
    writeFileSync("data/interaction_log.jsonl", line, { flag: "a" });
  } catch {
    // ignore — logging is best-effort
  }
}

/**
 * Slim view of the profile suitable for injection into the system prompt.
 *
 * Strips internal audit / counter fields that have no reasoning value for
 * the model and would otherwise clutter its context window:
 *   - `behavior_stats`     — running counters, computed elsewhere
 *   - `optimization_log`   — historical mode-shift trace (grows unbounded)
 *   - `experience[].hit_count`, `updated_at`, `created_at` — bookkeeping
 *   - `milestones`         — past events, not actionable
 *   - `created_at` / `updated_at` — administrative timestamps
 *
 * Keeps the fields the model genuinely uses:
 *   - style / learning / skill / blindspots — direct user model
 *   - experience summary (id + title + category) for referential R-C-T-O
 *   - mode_grid / new_user — current behaviour mode
 *   - pending_clarification / calibration_pending — short-lived state
 *   - locked_modules (names only — actual lock detection runs host-side)
 */
export function toPromptProfile(p: Profile): Record<string, unknown> {
  return {
    schema_version: p.schema_version,
    new_user: p.new_user,
    mode_grid: p.mode_grid,
    interaction_count: p.interaction_count,
    calibration_pending: p.calibration_pending,
    style: p.style,
    learning: p.learning,
    skill: p.skill,
    blindspots: p.blindspots,
    pending_clarification: p.pending_clarification,
    experience_summary: p.experience.map((e) => ({
      id: e.id,
      title: e.title,
      category: e.category,
      status: e.status,
    })),
    locked_module_names: p.locked_modules.map((m) => m.name),
  };
}
