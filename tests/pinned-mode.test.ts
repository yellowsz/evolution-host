// tests/pinned-mode.test.ts
// v2.2: user-pinned mode is sticky across messages AND reloads.
//
// These tests prove the three pillars of the contract:
//
// 1. Sending with `mode: X` PINS X — subsequent turns without a mode
//    still get X applied (via the front-end remembering, or via the
//    next send picking up the pinned value).
//
// 2. pinned_mode SUPPRESSES self-optimize's auto-switching — even after
//    3+ hurry signals, the mode stays at the pinned value. Counters
//    still bump (so the user can see the signal in learned panel) but
//    profile.mode_grid is NOT changed.
//
// 3. pinned_mode survives a server restart (file-based persistence).

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "fs";
import request from "supertest";
import { createApp } from "../src/server.js";
import {
  loadProfile,
  saveProfile,
  emptyProfile,
} from "../src/profile.js";
import { observeAndOptimize } from "../src/self-optimize.js";

const PROFILE_FILE = "data/profile.json";

beforeEach(() => {
  if (!existsSync("data")) mkdirSync("data", { recursive: true });
  // Start with a clean profile each test
  try {
    rmSync(PROFILE_FILE);
  } catch {
    /* noop */
  }
});

afterEach(() => {
  try {
    rmSync(PROFILE_FILE);
  } catch {
    /* noop */
  }
});

// ── 1. Send-with-mode persists pinned_mode ──────────────────────

describe("pinned_mode contract: send → pin", () => {
  it("sending mode=A🟢 pins A🟢 to profile", async () => {
    const app = createApp();
    await request(app)
      .post("/api/message")
      .send({ content: "hi", mode: "A🟢" })
      .expect(200);

    const onDisk = JSON.parse(readFileSync(PROFILE_FILE, "utf-8"));
    expect(onDisk.pinned_mode).toBe("A🟢");
  });

  it("sending mode=B🟡 pins B🟡 — switching overrides previous pin", async () => {
    const app = createApp();
    await request(app).post("/api/message").send({ content: "hi", mode: "A🟢" });
    await request(app).post("/api/message").send({ content: "go", mode: "B🟡" });

    const onDisk = JSON.parse(readFileSync(PROFILE_FILE, "utf-8"));
    expect(onDisk.pinned_mode).toBe("B🟡");
  });

  it("sending WITHOUT mode does NOT change pinned_mode", async () => {
    const app = createApp();
    await request(app).post("/api/message").send({ content: "hi", mode: "B🟢" });
    await request(app).post("/api/message").send({ content: "next turn" });
    // Second send had no mode → pinned_mode must remain B🟢 (not null,
    // not the auto-detected mode of the reply).
    const onDisk = JSON.parse(readFileSync(PROFILE_FILE, "utf-8"));
    expect(onDisk.pinned_mode).toBe("B🟢");
  });

  it("/api/state exposes pinnedMode field", async () => {
    const app = createApp();
    await request(app).post("/api/message").send({ content: "hi", mode: "B🟡" });
    const r = await request(app).get("/api/state").expect(200);
    expect(r.body.pinnedMode).toBe("B🟡");
    // activeMode = pinnedMode ?? mode_grid
    expect(r.body.activeMode).toBe("B🟡");
  });

  it("activeMode falls back to mode_grid when no pin", async () => {
    const app = createApp();
    const r = await request(app).get("/api/state").expect(200);
    expect(r.body.pinnedMode).toBeNull();
    // activeMode should equal mode_grid (which defaults to A🟢)
    expect(r.body.activeMode).toBe(r.body.modeGrid);
  });

  it("bad mode value rejected with 400, profile NOT touched", async () => {
    const app = createApp();
    const res = await request(app)
      .post("/api/message")
      .send({ content: "hi", mode: "openai" });
    expect(res.status).toBe(400);
    // File should NOT have been created with pinned_mode set to anything
    if (existsSync(PROFILE_FILE)) {
      const onDisk = JSON.parse(readFileSync(PROFILE_FILE, "utf-8"));
      expect(onDisk.pinned_mode).toBeNull();
    }
  });
});

// ── 2. pinned_mode suppresses self-optimize auto-switching ──────

describe("pinned_mode contract: self-optimize respects it", () => {
  it("3 hurry signals DO NOT change pinned mode from A🟢 → B🟡", () => {
    const profile = emptyProfile();
    profile.pinned_mode = "A🟢";
    profile.behavior_stats.hurry_signals = 2; // one more turn = 3 → would normally trigger B🟡

    observeAndOptimize(profile, {
      hurry: true,
      engaged: false,
      accepted: false,
      modified: false,
      quiz_correct: false,
      mode: "A🟢",
    });

    // Counter bumped...
    expect(profile.behavior_stats.hurry_signals).toBe(3);
    // ...but mode NOT switched (would have been without pin)
    expect(profile.mode_grid).toBe("A🟢");
    expect(profile.pinned_mode).toBe("A🟢");
    // optimization_log should NOT have a mode-shift entry
    expect(profile.optimization_log).toHaveLength(0);
  });

  it("3 engaged signals DO NOT change pinned mode from B🟡 → A🟢", () => {
    const profile = emptyProfile();
    profile.mode_grid = "B🟡"; // baseline before pinning
    profile.pinned_mode = "B🟡";
    profile.behavior_stats.engaged_answers = 2;

    observeAndOptimize(profile, {
      hurry: false,
      engaged: true,
      accepted: false,
      modified: false,
      quiz_correct: false,
      mode: "B🟡",
    });

    expect(profile.behavior_stats.engaged_answers).toBe(3);
    expect(profile.mode_grid).toBe("B🟡");
    expect(profile.pinned_mode).toBe("B🟡");
  });

  it("WITHOUT pin, 3 hurry signals DO auto-switch A🟢 → B🟡 (sanity check)", () => {
    const profile = emptyProfile();
    profile.pinned_mode = null;
    profile.behavior_stats.hurry_signals = 2;

    observeAndOptimize(profile, {
      hurry: true,
      engaged: false,
      accepted: false,
      modified: false,
      quiz_correct: false,
      mode: "A🟢",
    });

    expect(profile.mode_grid).toBe("B🟡");
  });

  it("counters still bump even when pinned (user can see 'you've been hurry 5× since pinning A🟢')", () => {
    const profile = emptyProfile();
    profile.pinned_mode = "A🟢";

    for (let i = 0; i < 5; i++) {
      observeAndOptimize(profile, {
        hurry: true,
        engaged: false,
        accepted: false,
        modified: false,
        quiz_correct: false,
        mode: "A🟢",
      });
    }
    expect(profile.behavior_stats.hurry_signals).toBe(5);
    expect(profile.mode_grid).toBe("A🟢");
  });
});

// ── 3. pinned_mode survives reload ──────────────────────────────

describe("pinned_mode contract: persistence across restart", () => {
  it("write pinned_mode → reload → still there", () => {
    const profile = emptyProfile();
    profile.pinned_mode = "B🟢";
    saveProfile(profile);

    const loaded = loadProfile();
    expect(loaded.pinned_mode).toBe("B🟢");
  });

  it("old profile without pinned_mode field migrates with null default", () => {
    // Hand-write a v2.1 profile (no pinned_mode) — migration should add null
    writeFileSync(
      PROFILE_FILE,
      JSON.stringify({
        schema_version: 2,
        user_id_hash: "local",
        created_at: "2026-01-01",
        updated_at: "2026-01-01",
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
        new_user: true,
        mode_grid: "A🟢",
        behavior_stats: { hurry_signals: 0, engaged_answers: 0, accepted: 0, modified: 0, quiz_correct: 0 },
        optimization_log: [],
        pending_clarification: null,
        // ← NO pinned_mode key
      }),
    );
    const loaded = loadProfile();
    expect(loaded.pinned_mode).toBeNull();
  });

  it("a fresh server instance reads pinned_mode from disk", async () => {
    // First "session"
    {
      const app = createApp();
      await request(app)
        .post("/api/message")
        .send({ content: "hi", mode: "A🟡" })
        .expect(200);
    }
    // Second "session" — different in-memory state, same disk
    {
      const app = createApp();
      const r = await request(app).get("/api/state").expect(200);
      expect(r.body.pinnedMode).toBe("A🟡");
      expect(r.body.activeMode).toBe("A🟡");
    }
  });
});
