// tests/pinned-mode.test.ts
// v2.3: user-pinned mode is per-conversation. Each conversation owns
// its own pinned_mode field in the registry, so:
//
// 1. Sending mode=A🟢 on conv X pins X only — switching to conv Y
//    starts fresh (Y's pinned_mode is null until the user pins it).
//
// 2. pinned_mode SUPPRESSES self-optimize's auto-switching on that
//    conversation — even after 3+ hurry signals, mode_grid stays.
//    Counters still bump (so the user can see "you've said 赶时间 5
//    times since pinning A🟢") but mode_grid is NOT changed.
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
import {
  createConversation,
  setConversationMode,
  getConversation,
  getRegistry,
} from "../src/conversations.js";
import { observeAndOptimize } from "../src/self-optimize.js";

const PROFILE_FILE = "data/profile.json";
const REGISTRY_FILE = "data/conversations.json";

beforeEach(() => {
  if (!existsSync("data")) mkdirSync("data", { recursive: true });
  for (const f of [PROFILE_FILE, REGISTRY_FILE]) {
    try {
      rmSync(f);
    } catch {
      /* noop */
    }
  }
});

afterEach(() => {
  for (const f of [PROFILE_FILE, REGISTRY_FILE]) {
    try {
      rmSync(f);
    } catch {
      /* noop */
    }
  }
});

// ── 1. Send-with-mode pins the ACTIVE conv, not all convs ────────

describe("per-conv pinned_mode contract: send → pin", () => {
  it("sending mode=A🟢 on conv X pins X only", async () => {
    const app = createApp();
    // Create conv A first
    const a = createConversation("A");
    createConversation("B");
    await request(app).post("/api/conversations/" + a.id + "/activate");
    await request(app)
      .post("/api/message")
      .send({ content: "hi", mode: "A🟢" })
      .expect(200);

    const reg = getRegistry();
    const convA = reg.conversations.find((c) => c.id === a.id)!;
    const convOther = reg.conversations.find((c) => c.id !== a.id)!;
    expect(convA.pinned_mode).toBe("A🟢");
    expect(convOther.pinned_mode).toBeNull();
  });

  it("sending mode=B🟡 on same conv overrides previous pin", async () => {
    const app = createApp();
    const a = createConversation("A");
    await request(app).post("/api/conversations/" + a.id + "/activate");
    await request(app).post("/api/message").send({ content: "hi", mode: "A🟢" });
    await request(app).post("/api/message").send({ content: "go", mode: "B🟡" });

    const reg = getRegistry();
    const convA = reg.conversations.find((c) => c.id === a.id)!;
    expect(convA.pinned_mode).toBe("B🟡");
  });

  it("sending WITHOUT mode does NOT change pinned_mode", async () => {
    const app = createApp();
    const a = createConversation("A");
    await request(app).post("/api/conversations/" + a.id + "/activate");
    await request(app).post("/api/message").send({ content: "hi", mode: "B🟢" });
    await request(app).post("/api/message").send({ content: "next turn" });
    const reg = getRegistry();
    const convA = reg.conversations.find((c) => c.id === a.id)!;
    expect(convA.pinned_mode).toBe("B🟢");
  });

  it("/api/state exposes pinnedMode of ACTIVE conversation only", async () => {
    const app = createApp();
    const a = createConversation("A");
    createConversation("B");
    await request(app).post("/api/conversations/" + a.id + "/activate");
    await request(app).post("/api/message").send({ content: "hi", mode: "B🟡" });
    const r = await request(app).get("/api/state").expect(200);
    expect(r.body.pinnedMode).toBe("B🟡");
    expect(r.body.activeMode).toBe("B🟡");
  });

  it("bad mode value rejected with 400, registry NOT touched", async () => {
    const app = createApp();
    const a = createConversation("A");
    await request(app).post("/api/conversations/" + a.id + "/activate");
    const res = await request(app)
      .post("/api/message")
      .send({ content: "hi", mode: "openai" });
    expect(res.status).toBe(400);
    const reg = getRegistry();
    const convA = reg.conversations.find((c) => c.id === a.id)!;
    expect(convA.pinned_mode).toBeNull();
  });

  it("PATCH /api/conversations/:id/mode sets and clears", async () => {
    const app = createApp();
    const a = createConversation("A");
    await request(app)
      .patch(`/api/conversations/${a.id}/mode`)
      .send({ mode: "B🟢" })
      .expect(200);
    expect(getConversation(a.id)?.pinned_mode ?? getRegistry().conversations.find((c) => c.id === a.id)!.pinned_mode).toBe("B🟢");

    await request(app)
      .patch(`/api/conversations/${a.id}/mode`)
      .send({ mode: null })
      .expect(200);
    expect(getRegistry().conversations.find((c) => c.id === a.id)!.pinned_mode).toBeNull();
  });

  it("Pinned mode is INDEPENDENT across conversations", async () => {
    const app = createApp();
    const a = createConversation("A");
    const b = createConversation("B");
    await request(app).post("/api/conversations/" + a.id + "/activate");
    await request(app).post("/api/message").send({ content: "a1", mode: "A🟢" });
    await request(app).post("/api/conversations/" + b.id + "/activate");
    await request(app).post("/api/message").send({ content: "b1", mode: "B🟡" });

    const reg = getRegistry();
    expect(reg.conversations.find((c) => c.id === a.id)!.pinned_mode).toBe("A🟢");
    expect(reg.conversations.find((c) => c.id === b.id)!.pinned_mode).toBe("B🟡");
  });

  it("effective mode falls back to conv pin when send omits mode", async () => {
    const app = createApp();
    const a = createConversation("A");
    await request(app).post("/api/conversations/" + a.id + "/activate");
    // First send: explicit mode — pins A🟢
    await request(app).post("/api/message").send({ content: "x", mode: "A🟢" });
    // Second send: no mode → server should use pinned A🟢
    const r = await request(app)
      .post("/api/message")
      .send({ content: "y" })
      .expect(200);
    // The reply should be from mode A🟢 (asserted via mode_used field).
    expect(r.body.mode_used).toBe("A🟢");
  });
});

// ── 2. pinned_mode suppresses self-optimize auto-switching ──────

describe("per-conv pinned_mode contract: self-optimize respects it", () => {
  it("3 hurry signals DO NOT change mode_grid when conv pinned", () => {
    const profile = emptyProfile();
    // v2.3: simulate the call site where activeConvPinnedMode is passed
    observeAndOptimize(
      profile,
      {
        hurry: true,
        engaged: false,
        accepted: false,
        modified: false,
        quiz_correct: false,
        mode: "A🟢",
      },
      "A🟢", // ← pinned
    );

    expect(profile.behavior_stats.hurry_signals).toBe(1);
    // ...but for 3 we need more signals
    for (let i = 0; i < 2; i++) {
      observeAndOptimize(
        profile,
        {
          hurry: true,
          engaged: false,
          accepted: false,
          modified: false,
          quiz_correct: false,
          mode: "A🟢",
        },
        "A🟢",
      );
    }
    expect(profile.behavior_stats.hurry_signals).toBe(3);
    expect(profile.mode_grid).toBe("A🟢");
    expect(profile.optimization_log).toHaveLength(0);
  });

  it("WITHOUT pin, 3 hurry signals DO auto-switch (sanity)", () => {
    const profile = emptyProfile();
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

  it("counters still bump even when pinned", () => {
    const profile = emptyProfile();
    for (let i = 0; i < 5; i++) {
      observeAndOptimize(
        profile,
        {
          hurry: true,
          engaged: false,
          accepted: false,
          modified: false,
          quiz_correct: false,
          mode: "A🟢",
        },
        "A🟢",
      );
    }
    expect(profile.behavior_stats.hurry_signals).toBe(5);
    expect(profile.mode_grid).toBe("A🟢");
  });
});

// ── 3. pinned_mode survives reload ──────────────────────────────

describe("per-conv pinned_mode contract: persistence", () => {
  it("setConversationMode persists to disk", () => {
    const a = createConversation("A");
    setConversationMode(a.id, "B🟢");
    const onDisk = JSON.parse(readFileSync(REGISTRY_FILE, "utf-8"));
    expect(onDisk.conversations[0].pinned_mode).toBe("B🟢");
  });

  it("registry without pinned_mode field migrates with null", () => {
    writeFileSync(
      REGISTRY_FILE,
      JSON.stringify({
        active_id: "c-1",
        conversations: [
          { id: "c-1", title: "Old", created_at: "x", updated_at: "x" },
        ],
      }),
    );
    // Trigger load by calling createConversation (which calls loadRegistry)
    createConversation("New");
    const reg = getRegistry();
    // c-1 should have pinned_mode: null after migration
    const c1 = reg.conversations.find((c) => c.id === "c-1")!;
    expect(c1.pinned_mode).toBeNull();
  });

  it("a fresh server instance reads pinned_mode from disk", async () => {
    {
      const app = createApp();
      const a = createConversation("A");
      await request(app).post("/api/conversations/" + a.id + "/activate");
      await request(app)
        .post("/api/message")
        .send({ content: "hi", mode: "A🟡" })
        .expect(200);
    }
    {
      const app = createApp();
      const r = await request(app).get("/api/state").expect(200);
      expect(r.body.pinnedMode).toBe("A🟡");
      expect(r.body.activeMode).toBe("A🟡");
    }
  });
});

// ── 4. Helper: setConversationMode direct test ─────────────────

describe("setConversationMode", () => {
  it("throws on unknown id", () => {
    expect(() => setConversationMode("nope", "A🟢")).toThrow();
  });
});
