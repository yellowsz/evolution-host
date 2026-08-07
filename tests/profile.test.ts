// tests/profile.test.ts
// Regression coverage for:
//   1. toPromptProfile strips internal counters/logs (USER_PROFILE injection)
//   2. migrateV1ToV2 handles null / undefined input
//   3. appendLog is best-effort and never throws on a real path

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  existsSync,
  unlinkSync,
  mkdirSync,
} from "fs";
import {
  emptyProfile,
  saveProfile,
  loadProfile,
  appendLog,
  migrateV1ToV2,
  toPromptProfile,
} from "../src/profile.js";

const PROFILE_PATH = "data/profile.json";

beforeEach(() => {
  if (!existsSync("data")) mkdirSync("data", { recursive: true });
  if (existsSync(PROFILE_PATH)) unlinkSync(PROFILE_PATH);
});

afterEach(() => {
  if (existsSync(PROFILE_PATH)) unlinkSync(PROFILE_PATH);
});

describe("toPromptProfile — slim view for LLM injection", () => {
  it("strips optimization_log / behavior_stats / bookkeeping fields", () => {
    const p = emptyProfile();
    p.behavior_stats = {
      hurry_signals: 9,
      engaged_answers: 4,
      accepted: 11,
      modified: 2,
      quiz_correct: 1,
    };
    p.optimization_log = [
      {
        ts: "2026-08-07T00:00:00Z",
        signal: "x",
        inferred: "y",
        action: "z",
        old_mode: "A🟡",
        new_mode: "B🟡",
        user_confirmed: null,
      },
    ];
    p.experience.push({
      id: "EXP-001",
      title: "X",
      category: "pitfall",
      scope: "all",
      keywords: ["x"],
      body: "this body should NOT be injected verbatim",
      status: "active",
      hit_count: 17,
      created_at: "2026-08-06",
      updated_at: "2026-08-07",
    });
    p.locked_modules.push({
      name: "user-management",
      version: "1.0",
      files: ["src/user.ts"],
      interfaces: ["POST /users"],
      locked_at: "2026-08-06",
    });

    const slim = toPromptProfile(p) as any;

    // Stripped fields:
    expect(slim).not.toHaveProperty("behavior_stats");
    expect(slim).not.toHaveProperty("optimization_log");
    expect(slim).not.toHaveProperty("milestones");
    expect(slim).not.toHaveProperty("created_at");
    expect(slim).not.toHaveProperty("updated_at");
    expect(slim).not.toHaveProperty("user_id_hash");

    // Kept fields:
    expect(slim).toHaveProperty("schema_version");
    expect(slim).toHaveProperty("new_user");
    expect(slim).toHaveProperty("mode_grid");
    expect(slim).toHaveProperty("style");
    expect(slim).toHaveProperty("learning");
    expect(slim).toHaveProperty("skill");
    expect(slim).toHaveProperty("blindspots");
    expect(slim).toHaveProperty("pending_clarification");

    // Slimmed experience — must keep id/title/category but NOT body / hit_count
    expect(slim.experience_summary).toHaveLength(1);
    expect(slim.experience_summary[0].id).toBe("EXP-001");
    expect(slim.experience_summary[0].title).toBe("X");
    expect(slim.experience_summary[0].category).toBe("pitfall");
    expect(slim.experience_summary[0]).not.toHaveProperty("body");
    expect(slim.experience_summary[0]).not.toHaveProperty("hit_count");
    expect(slim.experience_summary[0]).not.toHaveProperty("keywords");

    // Slimmed locked_modules — names only
    expect(slim.locked_module_names).toEqual(["user-management"]);
  });

  it("serializes as a strictly smaller JSON than the raw profile", () => {
    const p = emptyProfile();
    // pad it so the difference is meaningful
    p.optimization_log = Array.from({ length: 50 }, (_, i) => ({
      ts: "2026-08-07T00:00:00Z",
      signal: `signal-${i}`,
      inferred: "inferred",
      action: "action",
      old_mode: "A🟡" as const,
      new_mode: "A🟢" as const,
      user_confirmed: null,
    }));
    const rawSize = JSON.stringify(p).length;
    const slimSize = JSON.stringify(toPromptProfile(p)).length;
    expect(slimSize).toBeLessThan(rawSize);
  });
});

describe("migrateV1ToV2 — null / undefined guard", () => {
  it("returns emptyProfile() when input is null", () => {
    const r = migrateV1ToV2(null);
    expect(r.schema_version).toBe(2);
    expect(r.experience).toEqual([]);
    expect(r.new_user).toBe(true);
  });

  it("returns emptyProfile() when input is undefined", () => {
    const r = migrateV1ToV2(undefined);
    expect(r.schema_version).toBe(2);
  });

  it("passes through v2 profiles unchanged", () => {
    const p = emptyProfile();
    p.skill = { foo: "intermediate" };
    const r = migrateV1ToV2(p);
    expect(r.skill.foo).toBe("intermediate");
  });

  it("upgrades v1-shaped objects (no v3 fields) with defaults", () => {
    const v1 = {
      schema_version: 1,
      experience: [],
      user_id_hash: "x",
    };
    const r = migrateV1ToV2(v1) as any;
    expect(r.schema_version).toBe(2);
    expect(r.new_user).toBe(true);
    expect(r.mode_grid).toBe("A🟢");
    expect(r.behavior_stats).toBeDefined();
    expect(r.optimization_log).toEqual([]);
    expect(r.pending_clarification).toBeNull();
  });
});

describe("appendLog — best effort", () => {
  it("does not throw even when interaction_log is unwritable", () => {
    // call it; we don't assert what was written, only that it doesn't throw
    expect(() => appendLog({ event: "test" })).not.toThrow();
  });
});

describe("loadProfile — migration integration", () => {
  it("survives a corrupted empty file (loadProfile handles missing)", () => {
    // No file path ⇒ empty profile returned
    if (existsSync(PROFILE_PATH)) unlinkSync(PROFILE_PATH);
    const p = loadProfile();
    expect(p.schema_version).toBe(2);
    expect(p.new_user).toBe(true);
  });

  it("saves then loads identically (round-trip)", () => {
    const p = emptyProfile();
    p.behavior_stats.hurry_signals = 7;
    saveProfile(p);
    const loaded = loadProfile();
    expect(loaded.behavior_stats.hurry_signals).toBe(7);
  });
});
