// tests/server.test.ts
// Smoke tests for the local web server. Uses supertest against the Express
// app returned by createApp() — no actual port binding.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  existsSync,
  mkdirSync,
  rmSync,
  writeFileSync,
  readFileSync,
  unlinkSync,
  readdirSync,
} from "fs";
import request from "supertest";
import { createApp } from "../src/server.js";

function resetData() {
  if (!existsSync("data")) mkdirSync("data", { recursive: true });
  // Conversation artifacts (Phase C)
  try {
    for (const f of readdirSync("data")) {
      if (f.startsWith("conversation-") || f === "conversations.json") {
        unlinkSync(`data/${f}`);
      }
    }
  } catch {
    /* noop */
  }
  for (const f of [
    "data/profile.json",
    "data/interaction_log.jsonl",
    "data/candidates.jsonl",
    "data/turn_diagnostics.jsonl",
    "data/experience.json",
    "data/prompts.json",
  ]) {
    if (existsSync(f)) unlinkSync(f);
  }
  // Seed fresh profile
  writeFileSync(
    "data/profile.json",
    JSON.stringify({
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
    }, null, 2),
  );
}

beforeEach(resetData);
afterEach(resetData);

describe("GET /api/state", () => {
  it("returns apiMode/modeGrid/counts/etc.", async () => {
    const app = createApp();
    const r = await request(app).get("/api/state").expect(200);
    expect(r.body.apiMode).toMatch(/^(mock|live)$/);
    expect(r.body.modeGrid).toBe("A🟢");
    expect(r.body.interactionCount).toBe(0);
    expect(r.body.newUser).toBe(true);
    expect(typeof r.body.counts).toBe("object");
  });
});

describe("GET /api/profile", () => {
  it("returns slim profile (no behavior_stats, no optimization_log)", async () => {
    const app = createApp();
    const r = await request(app).get("/api/profile").expect(200);
    expect(r.body).not.toHaveProperty("behavior_stats");
    expect(r.body).not.toHaveProperty("optimization_log");
    expect(r.body).toHaveProperty("style");
    expect(r.body).toHaveProperty("experience_summary");
  });
});

describe("GET /api/history", () => {
  it("starts as [] and grows after a message", async () => {
    const app = createApp();
    const h0 = await request(app).get("/api/history").expect(200);
    expect(h0.body).toEqual([]);
    await request(app)
      .post("/api/message")
      .send({ content: "你好" })
      .expect(200);
    const h1 = await request(app).get("/api/history").expect(200);
    expect(h1.body).toHaveLength(2);
    expect(h1.body[0].role).toBe("user");
    expect(h1.body[1].role).toBe("assistant");
  });
});

describe("POST /api/message", () => {
  it("returns {reply, mode_used, turn}", async () => {
    const app = createApp();
    const r = await request(app)
      .post("/api/message")
      .send({ content: "B🟡 帮我爬豆瓣" })
      .expect(200);
    expect(typeof r.body.reply).toBe("string");
    expect(["A🟢", "A🟡", "B🟢", "B🟡"]).toContain(r.body.mode_used);
    expect(r.body.turn).toMatchObject({
      hurry: expect.any(Boolean),
      engaged: expect.any(Boolean),
      accepted: expect.any(Boolean),
      modified: expect.any(Boolean),
      impatience_count_after: expect.any(Number),
    });
    expect(["string", "object"]).toContain(typeof r.body.turn.scenario_detected);
    expect([null, "string"]).toContain(r.body.turn.scenario_detected);
  });

  it("applies mode prefix server-side when mode is provided", async () => {
    const app = createApp();
    await request(app)
      .post("/api/message")
      .send({ content: "帮我做登录", mode: "A🟡" })
      .expect(200);
    const diag = readFileSync("data/turn_diagnostics.jsonl", "utf-8")
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l));
    expect(diag).toHaveLength(1);
    // user_input recorded in diagnostics may or may not include prefix
    // depending on mock-model; what we MUST see is mode_used === 'A🟡'
    expect(diag[0].mode_used).toBe("A🟡");
  });

  it("rejects empty content with 400", async () => {
    const app = createApp();
    const r = await request(app)
      .post("/api/message")
      .send({ content: "" })
      .expect(400);
    expect(r.body.error).toBeTruthy();
  });

  it("rejects invalid mode", async () => {
    const app = createApp();
    const r = await request(app)
      .post("/api/message")
      .send({ content: "hi", mode: "X🟢" })
      .expect(400);
    expect(r.body.error).toBeTruthy();
  });

  it("serializes concurrent messages (no interleaving of user/assistant pairs)", async () => {
    const app = createApp();
    const [a, b] = await Promise.all([
      request(app).post("/api/message").send({ content: "第一条" }),
      request(app).post("/api/message").send({ content: "第二条" }),
    ]);
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    const h = await request(app).get("/api/history");
    expect(h.body).toHaveLength(4); // 2 user + 2 assistant

    // The CRITICAL invariant: each user message must be IMMEDIATELY
    // followed by its assistant reply (no interleaving). Network-level
    // ordering of which request "wins" is fine.
    const userContents = ["第一条", "第二条"];
    for (const u of userContents) {
      const idx = h.body.findIndex(
        (m: { role: string; content: string }) =>
          m.role === "user" && m.content === u,
      );
      expect(idx).toBeGreaterThanOrEqual(0);
      expect(h.body[idx + 1].role).toBe("assistant");
    }
  });
});

describe("POST /api/reset", () => {
  it("clears history but reloads profile from disk (counters preserved)", async () => {
    const app = createApp();
    await request(app).post("/api/message").send({ content: "你好" });
    await new Promise((r) => setTimeout(r, 50));

    // Bump counters via disk so we can confirm they're preserved across reset
    const profile = JSON.parse(
      readFileSync("data/profile.json", "utf-8"),
    );
    profile.interaction_count = 7;
    profile.behavior_stats.hurry_signals = 9;
    writeFileSync("data/profile.json", JSON.stringify(profile, null, 2));

    await request(app).post("/api/reset").expect(200);

    const h = await request(app).get("/api/history");
    expect(h.body).toEqual([]);

    const s = await request(app).get("/api/state");
    expect(s.body.interactionCount).toBe(7);
    expect(s.body.counts.hurry_signals).toBe(9);
  });
});

describe("POST /api/promote", () => {
  it("creates a new EXP-NNN and returns the id", async () => {
    const app = createApp();
    writeFileSync("data/experience.json", "[]");
    const r = await request(app)
      .post("/api/promote")
      .send({
        conclusion: "Prisma 嵌套事务会耗尽连接池",
        category: "pitfall",
        scope: "Prisma 5.x",
      })
      .expect(200);
    expect(r.body.id).toBe("EXP-001");
    expect(r.body.total).toBe(1);
    const exp = JSON.parse(readFileSync("data/experience.json", "utf-8"));
    expect(exp[0].id).toBe("EXP-001");
    expect(exp[0].category).toBe("pitfall");
  });

  it("falls back to 'practice' for unknown category", async () => {
    const app = createApp();
    writeFileSync("data/experience.json", "[]");
    const r = await request(app)
      .post("/api/promote")
      .send({
        conclusion: "Use 2-space indent",
        category: "totally-unknown",
        scope: "ts",
      })
      .expect(200);
    expect(r.body.id).toMatch(/^EXP-\d{3}$/);
    const exp = JSON.parse(readFileSync("data/experience.json", "utf-8"));
    expect(exp[0].category).toBe("practice");
  });

  it("rejects missing fields", async () => {
    const app = createApp();
    await request(app)
      .post("/api/promote")
      .send({ conclusion: "x" })
      .expect(400);
  });
});

describe("GET /api/logs/*", () => {
  it("/interactions and /diagnostics stay in sync per turn", async () => {
    const app = createApp();
    await request(app)
      .post("/api/message")
      .send({ content: "B🟡 我赶时间" });
    await request(app)
      .post("/api/message")
      .send({ content: "B🟡 快点" });
    await request(app)
      .post("/api/message")
      .send({ content: "B🟡 别问了" });

    const interactions = await request(app).get("/api/logs/interactions");
    const diagnostics = await request(app).get("/api/logs/diagnostics");
    expect(interactions.body).toHaveLength(3);
    expect(diagnostics.body).toHaveLength(3);
    expect(diagnostics.body[0].hurry).toBe(true);
    expect(diagnostics.body[0].mode_used).toBe("B🟡");
    expect(diagnostics.body[0].scenario_detected).toBeNull();
  });

  it("/optimization returns the in-memory log", async () => {
    const app = createApp();
    // 3 messages, each carrying an explicit hurry keyword, force a mode shift
    await request(app).post("/api/message").send({ content: "B🟡 赶时间 x" });
    await request(app).post("/api/message").send({ content: "B🟡 快点 y" });
    await request(app).post("/api/message").send({ content: "B🟡 别问了 z" });
    const r = await request(app).get("/api/logs/optimization");
    expect(r.body).toBeInstanceOf(Array);
    // 3 hurry signals → 1 mode shift entry (A🟢 → B🟡)
    expect(r.body.length).toBeGreaterThanOrEqual(1);
    const shift = r.body.find((e: any) => e.action?.includes("B🟡"));
    expect(shift).toBeTruthy();
  });

  it("/candidates is [] when no sediment candidates exist", async () => {
    const app = createApp();
    const r = await request(app).get("/api/logs/candidates");
    expect(r.body).toEqual([]);
  });
});

// ── prompt library endpoints ─────────────────────────────────

describe("prompt library", () => {
  const rctoBody = `## 🎯 R · 角色
你是一位后端工程师，擅长登录鉴权。

## 📋 C · 上下文
- 技术栈：Node.js + Express

## ✅ T · 任务
实现登录接口

## 📤 O · 输出
- TypeScript 模块

## ⚠️ 自检清单
- [x] 角色匹配
- [x] 任务清晰`;

  it("GET /api/prompts returns { entries: [] } initially", async () => {
    const app = createApp();
    const r = await request(app).get("/api/prompts").expect(200);
    expect(r.body).toEqual({ entries: [] });
  });

  it("GET /api/state includes promptsCount", async () => {
    const app = createApp();
    const r = await request(app).get("/api/state").expect(200);
    expect(r.body.promptsCount).toBe(0);
  });

  it("DELETE /api/prompts/:id returns 404 for missing id", async () => {
    const app = createApp();
    const r = await request(app).delete("/api/prompts/does-not-exist");
    expect(r.status).toBe(404);
  });

  it("GET /api/prompts/:id returns 404 for missing id", async () => {
    const app = createApp();
    const r = await request(app).get("/api/prompts/does-not-exist");
    expect(r.status).toBe(404);
  });

  it("GET /api/prompts/export.md returns markdown attachment", async () => {
    const app = createApp();
    const r = await request(app).get("/api/prompts/export.md").expect(200);
    expect(r.headers["content-type"]).toMatch(/text\/markdown/);
    expect(r.headers["content-disposition"]).toMatch(/attachment/);
    expect(r.text).toContain("提示词库导出");
  });

  it("dedupes via addPrompt on identical body", async () => {
    // Simulate the host.ts hook by adding two prompts with the same body
    // via direct call. (Hooking through /api/message would need a real
    // model response; covered in prompt-library.test.ts.)
    const { addPrompt, listPrompts } = await import("../src/prompt-library.js");
    addPrompt({
      title: "v1",
      body: rctoBody,
      mode: "B",
      scenario: "登录",
      conversationId: "c-1",
    });
    addPrompt({
      title: "v2",
      body: rctoBody,
      mode: "B",
      scenario: "登录",
      conversationId: "c-1",
    });
    expect(listPrompts()).toHaveLength(1);
    expect(listPrompts()[0].title).toBe("v2");
  });
});
