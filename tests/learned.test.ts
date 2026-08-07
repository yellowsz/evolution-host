// tests/learned.test.ts
// `summarize()` is pure — drives it with synthetic profiles + diagnostics.

import { describe, it, expect } from "vitest";
import { summarize, renderSummary } from "../src/learned.js";
import type { Profile } from "../src/types.js";
import type { TurnSignals } from "../src/log-format.js";

function emptyProfile(overrides: Partial<Profile> = {}): Profile {
  return {
    schema_version: 2,
    user_id_hash: "test",
    created_at: "2026-08-07",
    updated_at: "2026-08-07",
    skill: {},
    style: {
      verbosity: "balanced",
      lang: "auto",
      examples: "balanced",
      tone: "direct",
    },
    learning: { preference: "mixed", proactivity: "balanced" },
    blindspots: [],
    experience: [],
    project_lessons: [],
    locked_modules: [],
    milestones: [],
    interaction_count: 0,
    calibration_pending: false,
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
    pending_clarification: null,
    ...overrides,
  } as Profile;
}

function diag(overrides: Partial<TurnSignals>): TurnSignals {
  return {
    idx: 0,
    ts: "2026-08-07T00:00:00Z",
    user_input: "x",
    mode_used: "A🟢",
    hurry: false,
    engaged: false,
    accepted: false,
    modified: false,
    locked: false,
    scenario_detected: null,
    impatience_count_after: 0,
    active_exp_count: 0,
    candidates_count: 0,
    reply_len: 0,
    optimization_event: null,
    ...overrides,
  } as TurnSignals;
}

describe("summarize", () => {
  it("returns the post-graduation mode_grid as default_mode", () => {
    const prefs = summarize(emptyProfile({ mode_grid: "B🟡" }), []);
    expect(prefs.default_mode).toBe("B🟡");
  });

  it("compute accept_rate and modify_rate from counters", () => {
    const prefs = summarize(
      emptyProfile({
        behavior_stats: {
          hurry_signals: 0,
          engaged_answers: 0,
          accepted: 8,
          modified: 2,
          quiz_correct: 0,
        },
      }),
      [],
    );
    expect(prefs.accept_rate).toBeCloseTo(0.8, 1);
    expect(prefs.modify_rate).toBeCloseTo(0.2, 1);
  });

  it("when no accepts/modifies, accept_rate defaults to 1 (no info)", () => {
    const prefs = summarize(emptyProfile(), []);
    expect(prefs.accept_rate).toBe(1);
    expect(prefs.modify_rate).toBe(0);
  });

  it("picks the top-3 most common scenarios", () => {
    const ds: TurnSignals[] = [
      diag({ scenario_detected: "登录" }),
      diag({ scenario_detected: "登录" }),
      diag({ scenario_detected: "登录" }),
      diag({ scenario_detected: "分页" }),
      diag({ scenario_detected: "分页" }),
      diag({ scenario_detected: "爬虫" }),
      diag({ scenario_detected: null }),
    ];
    const prefs = summarize(emptyProfile(), ds);
    expect(prefs.top_scenarios).toEqual(["登录", "分页", "爬虫"]);
  });

  it("skips null scenarios", () => {
    const ds: TurnSignals[] = [
      diag({ scenario_detected: null }),
      diag({ scenario_detected: null }),
      diag({ scenario_detected: "登录" }),
    ];
    expect(summarize(emptyProfile(), ds).top_scenarios).toEqual(["登录"]);
  });

  it("counts recent optimizations within 30 days", () => {
    const now = "2026-08-07T00:00:00Z";
    const past = new Date(Date.parse(now) - 60 * 24 * 60 * 60 * 1000).toISOString();
    const profile = emptyProfile({
      optimization_log: [
        {
          ts: now,
          signal: "x",
          inferred: "y",
          action: "z",
          old_mode: "A🟢",
          new_mode: "B🟡",
          user_confirmed: null,
        },
        {
          ts: past,
          signal: "x",
          inferred: "y",
          action: "z",
          old_mode: "A🟢",
          new_mode: "B🟡",
          user_confirmed: null,
        },
      ],
    });
    const prefs = summarize(profile, []);
    expect(prefs.recent_optimizations).toBe(1);
  });

  it("reports total_turns = diagnostics.length", () => {
    const ds = [diag({}), diag({}), diag({}), diag({})];
    expect(summarize(emptyProfile(), ds).total_turns).toBe(4);
  });
});

describe("renderSummary", () => {
  it("renders a multi-line human-readable summary", () => {
    const out = renderSummary({
      default_mode: "B🟡",
      hurry_count: 5,
      accept_rate: 0.7,
      modify_rate: 0.3,
      top_scenarios: ["登录", "分页"],
      recent_optimizations: 2,
      total_turns: 42,
    });
    expect(out).toContain("B🟡");
    expect(out).toContain("hurry");
    expect(out).toContain("登录");
    expect(out).toContain("分页");
    expect(out).toContain("70%");
    expect(out).toContain("30%");
    expect(out).toContain("42");
  });

  it("uses (暂无) when no scenarios recorded", () => {
    const out = renderSummary({
      default_mode: "A🟢",
      hurry_count: 0,
      accept_rate: 1,
      modify_rate: 0,
      top_scenarios: [],
      recent_optimizations: 0,
      total_turns: 0,
    });
    expect(out).toContain("（暂无）");
  });
});