// tests/first-run.test.ts
// v2.3.3: /api/requires-provider-key — new users must add a key
// before they can chat. The endpoint reflects the runtime provider
// state (env > file > mock fallback).

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "fs";
import request from "supertest";
import { createApp } from "../src/server.js";

const PROVIDER_FILE = "data/provider.json";

function wipe() {
  if (!existsSync("data")) mkdirSync("data", { recursive: true });
  for (const f of [PROVIDER_FILE]) {
    try {
      rmSync(f);
    } catch {
      /* noop */
    }
  }
  delete process.env.DEEPSEEK_API_KEY;
  delete process.env.ANTHROPIC_API_KEY;
}

beforeEach(wipe);
afterEach(wipe);

// Run serially — env vars + data/provider.json are shared state across
// the worker pool, and these tests all assert on the same global.
describe.sequential("GET /api/requires-provider-key", () => {
  it("needsKey=true when no env var + no provider.json", async () => {
    wipe();
    const app = createApp();
    const r = await request(app).get("/api/requires-provider-key").expect(200);
    expect(r.body.needsKey).toBe(true);
    expect(r.body.provider).toBe("mock");
    expect(r.body.hasKey).toBe(false);
  });

  it("needsKey=false when DEEPSEEK_API_KEY env var is set", async () => {
    process.env.DEEPSEEK_API_KEY = "sk-test-1234";
    const app = createApp();
    const r = await request(app).get("/api/requires-provider-key").expect(200);
    expect(r.body.needsKey).toBe(false);
    expect(r.body.provider).toBe("deepseek");
    expect(r.body.hasKey).toBe(true);
  });

  it("needsKey=false when ANTHROPIC_API_KEY env var is set", async () => {
    process.env.ANTHROPIC_API_KEY = "sk-ant-test-1234";
    const app = createApp();
    const r = await request(app).get("/api/requires-provider-key").expect(200);
    expect(r.body.needsKey).toBe(false);
    expect(r.body.provider).toBe("anthropic");
    expect(r.body.hasKey).toBe(true);
  });

  it("needsKey=false when provider.json on disk has key", async () => {
    const { writeFileSync } = await import("fs");
    writeFileSync(
      PROVIDER_FILE,
      JSON.stringify({
        provider: "deepseek",
        apiKey: "sk-from-disk",
        model: "deepseek-chat",
        updatedAt: new Date().toISOString(),
      }),
    );
    const app = createApp();
    const r = await request(app).get("/api/requires-provider-key").expect(200);
    expect(r.body.needsKey).toBe(false);
    expect(r.body.provider).toBe("deepseek");
    expect(r.body.hasKey).toBe(true);
  });

  it("DeepSeek takes precedence over Anthropic when both env vars set", async () => {
    process.env.DEEPSEEK_API_KEY = "sk-d-1234";
    process.env.ANTHROPIC_API_KEY = "sk-a-5678";
    const app = createApp();
    const r = await request(app).get("/api/requires-provider-key").expect(200);
    expect(r.body.provider).toBe("deepseek");
  });
});
