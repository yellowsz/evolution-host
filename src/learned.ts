// src/learned.ts
// "Self-optimization that uses the logs" — Phase D.
//
// Design: PURE FUNCTION. No writes, no boot step, no stale data window.
// `summarize(profile, diagnostics)` runs on every read of `/api/state`
// or `/api/learned`. Future perf concern: memoize on diagnostics index.

import type { Profile } from "./types.js";
import type { TurnSignals } from "./log-format.js";

export interface LearnedPreferences {
  default_mode: string;
  hurry_count: number;
  accept_rate: number;
  modify_rate: number;
  top_scenarios: string[];
  recent_optimizations: number;
  total_turns: number;
}

/**
 * Distill lifetime stats from `profile` + `diagnostics`. Pure.
 *
 * Buckets:
 *   - default_mode: post-graduation mode_grid (so graduated users see
 *     their settled mode; pre-graduation users see their current grid).
 *   - hurry_count: total hurry signals ever observed.
 *   - accept_rate: accepted / (accepted + modified); both 0 → 1 (no info).
 *   - top_scenarios: top 3 most-frequent scenarios across diagnostics.
 *   - recent_optimizations: count of optimization_log entries in the
 *     last 30 days (heuristic — we don't track timestamps precisely).
 */
export function summarize(
  profile: Profile,
  diagnostics: TurnSignals[],
): LearnedPreferences {
  const counts = profile.behavior_stats;
  const total = counts.accepted + counts.modified;
  const accept_rate = total > 0 ? counts.accepted / total : 1;
  const modify_rate = total > 0 ? counts.modified / total : 0;

  const scenarioCounts = new Map<string, number>();
  for (const d of diagnostics) {
    const s = d.scenario_detected;
    if (s) scenarioCounts.set(s, (scenarioCounts.get(s) ?? 0) + 1);
  }
  const top_scenarios = [...scenarioCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([k]) => k);

  const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
  const recent_optimizations = profile.optimization_log.filter((e) => {
    const t = Date.parse(e.ts);
    return !isNaN(t) && t >= cutoff;
  }).length;

  return {
    default_mode: profile.mode_grid,
    hurry_count: counts.hurry_signals,
    accept_rate,
    modify_rate,
    top_scenarios,
    recent_optimizations,
    total_turns: diagnostics.length,
  };
}

/**
 * Human-readable summary string suitable for inline display.
 * Kept short — used in the UI tab and (later) the system prompt.
 */
export function renderSummary(prefs: LearnedPreferences): string {
  const top =
    prefs.top_scenarios.length > 0
      ? prefs.top_scenarios.join("、")
      : "（暂无）";
  return [
    `默认模式：${prefs.default_mode}`,
    `累计 hurry：${prefs.hurry_count} 次`,
    `接受率：${(prefs.accept_rate * 100).toFixed(0)}% · 修改率：${(prefs.modify_rate * 100).toFixed(0)}%`,
    `最常用场景：${top}`,
    `近 30 天自优化事件：${prefs.recent_optimizations}`,
    `总轮次：${prefs.total_turns}`,
  ].join("\n");
}