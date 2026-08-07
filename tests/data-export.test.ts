// tests/data-export.test.ts
// v2.3: GET /api/data/export returns full data dump with API key masked.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "fs";
import request from "supertest";
import { createApp } from "../src/server.js";

const PROMPTFile = "data/prompts.json";
const PROVIDER_FILE = "data/provider.json";

function wipeData() {
  if (!existsSync("data")) mkdirSync("data", { recursive: true });
  for (const f of readdirSync("data")) {
    if (f === ".gitkeep") continue;
    try {
      rmSync(`data/${f}`, { recursive: true, force: true });
    } catch {
      /* noop */
    }
  }
}

beforeEach(wipeData);
afterEach(wipeData);

describe("GET /api/data/export", () => {
  it("returns JSON with meta + profile when no data", async () => {
    const app = createApp();
    const res = await request(app).get("/api/data/export").expect(200);
    expect(res.headers["content-type"]).toMatch(/application\/json/);
    expect(res.headers["content-disposition"]).toMatch(/attachment/);
    expect(res.body.meta.version).toBe("v2.3");
    expect(res.body.profile).toBeDefined();
    // After createApp() boots, there's always ≥ 1 active conversation
    // (the bootstrap creates one if none exists). Assert structure:
    expect(Array.isArray(res.body.conversations_meta)).toBe(true);
    expect(res.body.conversations_meta.length).toBeGreaterThanOrEqual(1);
    expect(typeof res.body.conversations).toBe("object");
  });

  it("masks API keys in provider export", async () => {
    writeFileSync(
      PROVIDER_FILE,
      JSON.stringify({
        provider: "deepseek",
        apiKey: "sk-secret-1234567890abcdef",
        model: "deepseek-chat",
        baseUrl: "https://api.deepseek.com/v1",
        updatedAt: new Date().toISOString(),
      }),
    );
    const app = createApp();
    const res = await request(app).get("/api/data/export").expect(200);
    const body = JSON.stringify(res.body);
    // raw key MUST NOT appear
    expect(body).not.toContain("sk-secret-1234567890abcdef");
    expect(body).not.toContain("1234567890abcdef");
    // masked key SHOULD appear
    expect(res.body.provider.maskedKey).toMatch(/^[A-Za-z0-9-]+…[A-Za-z0-9-]+$/);
    expect(res.body.provider.hasKey).toBe(true);
  });

  it("includes prompts from the library", async () => {
    writeFileSync(
      "data/prompts.json",
      JSON.stringify({
        entries: [
          {
            id: "p1",
            title: "测试 R-C-T-O",
            body: "## 🎯 R · 角色\n后端",
            bodyHash: "x",
            mode: "A🟢",
            scenario: "登录",
            conversationId: "c-1",
            createdAt: "2026-01-01",
            updatedAt: "2026-01-01",
            isExample: false,
          },
        ],
      }),
    );
    const app = createApp();
    const res = await request(app).get("/api/data/export").expect(200);
    expect(res.body.prompts.length).toBe(1);
    expect(res.body.prompts[0].title).toBe("测试 R-C-T-O");
  });

  it("includes conversations metadata + history", async () => {
    writeFileSync(
      "data/conversations.json",
      JSON.stringify({
        active_id: "c-1",
        conversations: [
          { id: "c-1", title: "项目", pinned_mode: null },
        ],
      }),
    );
    writeFileSync(
      "data/conversation-c-1.jsonl",
      JSON.stringify({ role: "user", content: "hi", ts: 1000 }) + "\n",
    );
    const app = createApp();
    const res = await request(app).get("/api/data/export").expect(200);
    expect(res.body.conversations_meta).toHaveLength(1);
    expect(res.body.conversations["c-1"]).toHaveLength(1);
  });
});
