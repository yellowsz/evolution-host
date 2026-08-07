// src/log-format.ts
// Per-turn enrichment over the slim `appendLog` primitive in profile.ts.
//
// Why a separate file? `src/profile.ts` is the persistence primitive — keep
// it transport-agnostic and dependency-free. The richer turn-level
// diagnostics belong here, where we already have imports for HostState and
// scenario detection.
//
// Two JSONL outputs:
//   - `data/interaction_log.jsonl` — one line per turn, includes both the
//     primitive meta (existing) and an opaque `diagnostics_ref` field
//     pointing at the index in the sidecar file.
//   - `data/turn_diagnostics.jsonl` — one line per turn, full per-turn
//     diagnostics (mode_used, hurry, scenario_detected, optimization_event…).

import { existsSync, appendFileSync, readFileSync } from "fs";
import type { HostState } from "./host.js";
import type {
  ModeGrid,
  OptimizationEntry,
  ScenarioKey,
} from "./types.js";
import { appendLog } from "./profile.js";

const DIAGNOSTICS_PATH = "data/turn_diagnostics.jsonl";

export interface TurnSignals {
  /** User input after server-applied mode prefix. */
  user_input: string;
  /** Mode the model used for this turn. */
  mode_used: ModeGrid;
  /** Per-turn booleans detected from the user input. */
  hurry: boolean;
  engaged: boolean;
  accepted: boolean;
  modified: boolean;
  locked: boolean;
  /** Detected scenario keyword (or null). */
  scenario_detected: ScenarioKey | null;
  /** Impatience count after this turn's bump. */
  impatience_count_after: number;
  /** Number of active experience items matched. */
  active_exp_count: number;
  /** Number of sediment candidates parsed from the reply. */
  candidates_count: number;
  /** Length of the assistant reply. */
  reply_len: number;
  /** Self-optimization entry pushed this turn, if any. */
  optimization_event: OptimizationEntry | null;
}

/**
 * Append a primitive row to interaction_log.jsonl AND a full diagnostics row
 * to turn_diagnostics.jsonl. Both files are JSONL, line-aligned by turn.
 *
 * The frontend reads them as ordered lists, so order is significant.
 */
export function appendEnrichedLog(state: HostState, s: TurnSignals): void {
  // Diagnostics first — count the index so we can correlate in /api/logs.
  const idx = lineCount(DIAGNOSTICS_PATH);
  const diagnosticsRow = {
    idx,
    ts: new Date().toISOString(),
    ...s,
  };
  try {
    appendFileSync(
      DIAGNOSTICS_PATH,
      JSON.stringify(diagnosticsRow) + "\n",
    );
  } catch {
    // best-effort
  }

  // Primitive row uses existing appendLog so existing tooling still works.
  appendLog({
    user_len: s.user_input.length,
    reply_len: s.reply_len,
    active_exp: s.active_exp_count,
    candidates: s.candidates_count,
    locked: s.locked,
    diagnostics_idx: idx,
    mode_used: s.mode_used,
    hurry: s.hurry,
    engaged: s.engaged,
    accepted: s.accepted,
    modified: s.modified,
    scenario: s.scenario_detected ?? "",
  });
}

/** Read all diagnostics rows as a JSON-parsed array. */
export function readDiagnostics(): TurnSignals[] {
  if (!existsSync(DIAGNOSTICS_PATH)) return [];
  try {
    return readFileSync(DIAGNOSTICS_PATH, "utf-8")
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line) as TurnSignals);
  } catch {
    return [];
  }
}

function lineCount(path: string): number {
  if (!existsSync(path)) return 0;
  try {
    const txt = readFileSync(path, "utf-8");
    if (!txt) return 0;
    return txt.split("\n").filter(Boolean).length;
  } catch {
    return 0;
  }
}
