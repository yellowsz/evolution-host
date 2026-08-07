// tests/calibrator.test.ts
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { existsSync, unlinkSync, mkdirSync } from "fs";
import {
  maybeTripCalibration,
  resetCalibration,
  calibrationSummary,
} from "../src/calibrator.js";
import { emptyProfile, saveProfile, loadProfile } from "../src/profile.js";
import type { Profile } from "../src/types.js";

const PROFILE_PATH = "data/profile.json";

beforeEach(() => {
  if (!existsSync("data")) mkdirSync("data", { recursive: true });
  if (existsSync(PROFILE_PATH)) unlinkSync(PROFILE_PATH);
});

afterEach(() => {
  if (existsSync(PROFILE_PATH)) unlinkSync(PROFILE_PATH);
});

describe("maybeTripCalibration", () => {
  it("trips at exactly 10 user turns", () => {
    const p: Profile = { ...emptyProfile(), interaction_count: 9 };
    saveProfile(p);
    const loaded = loadProfile();
    const tripped = maybeTripCalibration(loaded);
    expect(tripped).toBe(true);
    expect(loaded.calibration_pending).toBe(true);
    expect(loaded.interaction_count).toBe(10);
  });

  it("does not trip at non-multiples of 10", () => {
    const p: Profile = { ...emptyProfile(), interaction_count: 5 };
    saveProfile(p);
    const loaded = loadProfile();
    const tripped = maybeTripCalibration(loaded);
    expect(tripped).toBe(false);
    expect(loaded.calibration_pending).toBe(false);
    expect(loaded.interaction_count).toBe(6);
  });

  it("does not trip twice if already pending", () => {
    const p: Profile = {
      ...emptyProfile(),
      interaction_count: 10,
      calibration_pending: true,
    };
    saveProfile(p);
    const loaded = loadProfile();
    const tripped = maybeTripCalibration(loaded);
    expect(tripped).toBe(false);
  });

  it("REGRESSION: was broken before — trips, then resets, then trips again", () => {
    // Trip 1: count goes 9 → 10
    const p1: Profile = { ...emptyProfile(), interaction_count: 9 };
    saveProfile(p1);
    const l1 = loadProfile();
    expect(maybeTripCalibration(l1)).toBe(true);
    expect(l1.calibration_pending).toBe(true);

    // User responds → reset (count stays at 10)
    resetCalibration(l1);
    expect(l1.calibration_pending).toBe(false);

    // Persist the reset so the next loadProfile sees it
    saveProfile(l1);

    // Now simulate 9 more user messages (count 10 → 19)
    const l2 = loadProfile();
    for (let i = 0; i < 9; i++) {
      expect(maybeTripCalibration(l2)).toBe(false); // 11..19, no trip
    }
    expect(l2.interaction_count).toBe(19);

    // 20th message → trip
    expect(maybeTripCalibration(l2)).toBe(true);
    expect(l2.calibration_pending).toBe(true);
  });
});

describe("calibrationSummary", () => {
  it("includes verbosity, experience count, blindspots", () => {
    const p: Profile = {
      ...emptyProfile(),
      style: { ...emptyProfile().style, verbosity: "concise" },
      experience: [
        {
          id: "EXP-001",
          title: "X",
          category: "pitfall",
          scope: "all",
          keywords: ["x"],
          body: "x",
          status: "active",
          hit_count: 0,
          created_at: "2026-08-06",
          updated_at: "2026-08-06",
        },
      ],
      blindspots: [
        { topic: "async", hits: 3, last: "2026-08-01", confidence: "high" },
      ],
    };
    const s = calibrationSummary(p);
    expect(s).toContain("concise");
    expect(s).toContain("1 条");
    expect(s).toContain("async");
  });
});
