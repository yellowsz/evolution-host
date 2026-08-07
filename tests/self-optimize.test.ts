// tests/self-optimize.test.ts
// NB: this test shares data/profile.json with other test files.
// The vitest config uses singleFork: true to serialize all tests.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { existsSync, unlinkSync, mkdirSync } from "fs";
import { observeAndOptimize } from "../src/self-optimize.js";
import { emptyProfile, saveProfile, loadProfile } from "../src/profile.js";

const PROFILE_PATH = "data/profile.json";

beforeEach(() => {
  if (!existsSync("data")) mkdirSync("data", { recursive: true });
  if (existsSync(PROFILE_PATH)) unlinkSync(PROFILE_PATH);
});

afterEach(() => {
  if (existsSync(PROFILE_PATH)) unlinkSync(PROFILE_PATH);
});

describe("hurry signal threshold", () => {
  it("does not shift at 2 hurry signals", () => {
    const p = emptyProfile();
    p.interaction_count = 5;
    p.mode_grid = "A🟡";
    saveProfile(p);

    for (let i = 0; i < 2; i++) {
      observeAndOptimize(loadProfile(), { hurry: true, engaged: false, accepted: false, modified: false, quiz_correct: false, mode: "B🟡" });
    }
    const reloaded = loadProfile();
    expect(reloaded.mode_grid).toBe("A🟡");
    expect(reloaded.behavior_stats.hurry_signals).toBe(2);
  });

  it("shifts to B🟡 at 3 hurry signals", () => {
    const p = emptyProfile();
    p.interaction_count = 5;
    p.mode_grid = "A🟡";
    saveProfile(p);

    let lastAnnouncement: string | null = null;
    for (let i = 0; i < 3; i++) {
      const r = observeAndOptimize(loadProfile(), { hurry: true, engaged: false, accepted: false, modified: false, quiz_correct: false, mode: "B🟡" });
      lastAnnouncement = r.announcement;
    }
    const reloaded = loadProfile();
    expect(reloaded.mode_grid).toBe("B🟡");
    expect(reloaded.behavior_stats.hurry_signals).toBe(3);
    expect(lastAnnouncement).toContain("切到 B🟡");
    expect(reloaded.optimization_log.length).toBe(1);
  });
});

describe("engaged answer threshold", () => {
  it("shifts to A🟢 at 3 engaged answers", () => {
    const p = emptyProfile();
    p.interaction_count = 10;
    p.new_user = false;
    p.mode_grid = "A🟡";
    saveProfile(p);

    let lastAnnouncement: string | null = null;
    for (let i = 0; i < 3; i++) {
      const r = observeAndOptimize(loadProfile(), { hurry: false, engaged: true, accepted: false, modified: false, quiz_correct: false, mode: "A🟡" });
      lastAnnouncement = r.announcement;
    }
    const reloaded = loadProfile();
    expect(reloaded.mode_grid).toBe("A🟢");
    expect(lastAnnouncement).toContain("切到 A🟢");
  });
});

describe("new user graduation", () => {
  it("graduates after 3 accepted R-C-T-Os", () => {
    const p = emptyProfile();
    p.new_user = true;
    p.interaction_count = 5; // 5+ interactions
    p.mode_grid = "A🟢";
    saveProfile(p);

    for (let i = 0; i < 3; i++) {
      observeAndOptimize(loadProfile(), { hurry: false, engaged: false, accepted: true, modified: false, quiz_correct: false, mode: "A🟢" });
    }
    const reloaded = loadProfile();
    expect(reloaded.new_user).toBe(false);
    expect(reloaded.mode_grid).toBe("A🟡");
  });

  it("logs an OptimizationEntry the moment graduation fires (no longer a no-op)", () => {
    const p = emptyProfile();
    p.new_user = true;
    p.interaction_count = 5;
    p.mode_grid = "A🟢";
    saveProfile(p);

    // Drive exactly one accepted tick → graduation happens on this turn.
    observeAndOptimize(loadProfile(), {
      hurry: false, engaged: false, accepted: true,
      modified: false, quiz_correct: false, mode: "A🟢",
    });
    // Drive more turns — these are post-graduation, MUST NOT add another
    // graduation entry.
    for (let i = 0; i < 2; i++) {
      observeAndOptimize(loadProfile(), {
        hurry: false, engaged: false, accepted: true,
        modified: false, quiz_correct: false, mode: "A🟢",
      });
    }
    const reloaded = loadProfile();
    expect(reloaded.new_user).toBe(false);
    const gradEntries = reloaded.optimization_log.filter((e: any) =>
      String(e.action).startsWith("graduated"),
    );
    expect(gradEntries).toHaveLength(1);
    expect(gradEntries[0].old_mode).toBe("A🟢");
    expect(gradEntries[0].new_mode).toBe("A🟡");
  });

  it("does NOT graduate below 5 interactions", () => {
    const p = emptyProfile();
    p.new_user = true;
    p.interaction_count = 3;
    p.mode_grid = "A🟢";
    saveProfile(p);

    for (let i = 0; i < 3; i++) {
      observeAndOptimize(loadProfile(), { hurry: false, engaged: false, accepted: true, modified: false, quiz_correct: false, mode: "A🟢" });
    }
    const reloaded = loadProfile();
    expect(reloaded.new_user).toBe(true);
  });
});

describe("optimization log", () => {
  it("records every mode shift with signal and inferred bias", () => {
    const p = emptyProfile();
    p.interaction_count = 5;
    p.mode_grid = "A🟡";
    saveProfile(p);

    for (let i = 0; i < 3; i++) {
      observeAndOptimize(loadProfile(), { hurry: true, engaged: false, accepted: false, modified: false, quiz_correct: false, mode: "B🟡" });
    }
    const reloaded = loadProfile();
    expect(reloaded.optimization_log.length).toBe(1);
    const log = reloaded.optimization_log[0];
    expect(log.signal).toContain("hurry=3");
    expect(log.inferred).toBe("偏行动");
    expect(log.old_mode).toBe("A🟡");
    expect(log.new_mode).toBe("B🟡");
  });
});

describe("no shift without enough evidence", () => {
  it("does not shift on a single hurry signal", () => {
    const p = emptyProfile();
    p.interaction_count = 1;
    p.mode_grid = "A🟢";
    saveProfile(p);

    observeAndOptimize(loadProfile(), { hurry: true, engaged: false, accepted: false, modified: false, quiz_correct: false, mode: "B🟡" });
    const reloaded = loadProfile();
    expect(reloaded.mode_grid).toBe("A🟢");
    expect(reloaded.optimization_log.length).toBe(0);
  });
});
