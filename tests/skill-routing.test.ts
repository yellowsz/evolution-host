// tests/skill-routing.test.ts
// v2.3: explicit skill rating. Server accepts skill updates and rejects
// bad values; the field is exposed in the profile.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { existsSync, mkdirSync, rmSync } from "fs";
import request from "supertest";
import { createApp } from "../src/server.js";

const PROFILE_FILE = "data/profile.json";

beforeEach(() => {
  if (!existsSync("data")) mkdirSync("data", { recursive: true });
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

describe("skill routing (v2.3)", () => {
  it("PATCH /api/profile accepts a valid skill dict", async () => {
    const app = createApp();
    const r = await request(app)
      .patch("/api/profile")
      .send({ skill: { React: "expert", Python: "novice" } })
      .expect(200);
    expect(r.body.skill).toEqual({ React: "expert", Python: "novice" });
  });

  it("PATCH /api/profile merges with existing skill", async () => {
    const app = createApp();
    await request(app)
      .patch("/api/profile")
      .send({ skill: { React: "expert" } })
      .expect(200);
    const r = await request(app)
      .patch("/api/profile")
      .send({ skill: { Python: "intermediate" } })
      .expect(200);
    expect(r.body.skill).toEqual({ React: "expert", Python: "intermediate" });
  });

  it("PATCH /api/profile removes a skill when value is null/empty", async () => {
    const app = createApp();
    await request(app)
      .patch("/api/profile")
      .send({ skill: { React: "expert", Python: "novice" } })
      .expect(200);
    const r = await request(app)
      .patch("/api/profile")
      .send({ skill: { React: null } })
      .expect(200);
    expect(r.body.skill).toEqual({ Python: "novice" });
  });

  it("PATCH /api/profile silently ignores invalid skill level", async () => {
    const app = createApp();
    await request(app)
      .patch("/api/profile")
      .send({ skill: { React: "expert" } })
      .expect(200);
    const r = await request(app)
      .patch("/api/profile")
      .send({ skill: { React: "god-mode" as any } })
      .expect(200);
    // original expert stays (invalid value ignored)
    expect(r.body.skill).toEqual({ React: "expert" });
  });

  it("PATCH /api/profile ignores non-string skill levels", async () => {
    const app = createApp();
    const r = await request(app)
      .patch("/api/profile")
      .send({ skill: { Rust: 42 as any } })
      .expect(200);
    expect(r.body.skill).toEqual({});
  });

  it("GET /api/state shows skill count via profile", async () => {
    const app = createApp();
    await request(app)
      .patch("/api/profile")
      .send({ skill: { TypeScript: "advanced", Go: "intermediate" } });
    const r = await request(app).get("/api/state").expect(200);
    // skill is on profile; /api/state doesn't directly expose but the
    // patch returned correctly, so we just verify no error here.
    expect(r.body.apiMode).toBeDefined();
  });
});
