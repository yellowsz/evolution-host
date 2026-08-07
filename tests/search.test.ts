// tests/search.test.ts
// v2.3: global search across conversation JSONL files + prompt library.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  existsSync,
  mkdirSync,
  rmSync,
  writeFileSync,
} from "fs";
import { globalSearch } from "../src/search.js";

const originalCwd = process.cwd();
let tmpDir = "";

beforeEach(() => {
  tmpDir = `data/search-test-${Date.now()}-${Math.random()
    .toString(36)
    .slice(2, 8)}`;
  mkdirSync(`${tmpDir}/data`, { recursive: true });
  process.chdir(tmpDir);
});

afterEach(() => {
  try {
    process.chdir(originalCwd);
  } catch {
    /* noop */
  }
  try {
    if (tmpDir && existsSync(tmpDir)) rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    /* noop */
  }
});

describe("globalSearch", () => {
  it("returns empty for queries < 2 chars", () => {
    expect(globalSearch("")).toEqual({ messages: [], prompts: [] });
    expect(globalSearch("a")).toEqual({ messages: [], prompts: [] });
  });

  it("returns empty when no data", () => {
    const r = globalSearch("login");
    expect(r.messages).toEqual([]);
    expect(r.prompts).toEqual([]);
  });

  it("finds messages across multiple conversations", () => {
    writeFileSync(
      "data/conversation-c-1.jsonl",
      [
        JSON.stringify({ role: "user", content: "帮我写登录页", ts: 1000 }),
        JSON.stringify({
          role: "assistant",
          content: "## 🎯 R · 角色\n后端工程师",
          ts: 1100,
        }),
      ].join("\n") + "\n",
    );
    writeFileSync(
      "data/conversation-c-2.jsonl",
      JSON.stringify({
        role: "user",
        content: "再来一个登录的 R-C-T-O",
        ts: 2000,
      }) + "\n",
    );

    const r = globalSearch("登录");
    expect(r.messages.length).toBe(2);
    // both should mention 登录 in snippet
    for (const m of r.messages) {
      expect(m.snippet).toContain("登录");
    }
    // newest first
    expect(r.messages[0].id).toBe("c-2");
  });

  it("finds prompt library entries", () => {
    writeFileSync(
      "data/prompts.json",
      JSON.stringify({
        entries: [
          {
            id: "p1",
            title: "登录页 R-C-T-O",
            body: "## 🎯 R · 角色\n后端",
            bodyHash: "x",
            mode: "A🟢",
            scenario: "登录",
            conversationId: "c-1",
            createdAt: "2026-01-01",
            updatedAt: "2026-01-01",
            isExample: false,
          },
          {
            id: "p2",
            title: "数据 ETL",
            body: "## 🎯 R · 角色\n数据工程师",
            bodyHash: "y",
            mode: "B🟡",
            scenario: "数据",
            conversationId: "c-2",
            createdAt: "2026-01-02",
            updatedAt: "2026-01-02",
            isExample: false,
          },
        ],
      }),
    );
    const r = globalSearch("登录");
    expect(r.prompts.length).toBe(1);
    expect(r.prompts[0].id).toBe("p1");
    expect(r.prompts[0].label).toBe("登录页 R-C-T-O");
  });

  it("snippet has ellipsis when match is near beginning/end", () => {
    writeFileSync(
      "data/conversation-c-1.jsonl",
      JSON.stringify({
        role: "user",
        content: "前缀填充".repeat(50) + "关键词" + "后缀填充".repeat(50),
        ts: 1000,
      }) + "\n",
    );
    const r = globalSearch("关键词");
    expect(r.messages[0].snippet).toMatch(/…/);
  });

  it("handles bare-array prompts.json (legacy)", () => {
    writeFileSync(
      "data/prompts.json",
      JSON.stringify([
        {
          id: "legacy",
          title: "登录页",
          body: "登录内容",
          bodyHash: "h",
          mode: "",
          scenario: "",
          conversationId: "",
          createdAt: "2026-01-01",
          updatedAt: "2026-01-01",
          isExample: false,
        },
      ]),
    );
    const r = globalSearch("登录");
    expect(r.prompts.length).toBe(1);
  });

  it("respects the limit cap", () => {
    // Write 5 conversation files, each with 1 matching message
    for (let i = 0; i < 5; i++) {
      writeFileSync(
        `data/conversation-c-${i}.jsonl`,
        JSON.stringify({
          role: "user",
          content: `登录消息 ${i}`,
          ts: 1000 + i,
        }) + "\n",
      );
    }
    const r = globalSearch("登录", 3);
    expect(r.messages.length).toBe(3);
  });

  it("skips malformed JSONL lines silently", () => {
    writeFileSync(
      "data/conversation-c-1.jsonl",
      [
        "this is not json",
        JSON.stringify({ role: "user", content: "登录", ts: 1000 }),
        "{ also not",
      ].join("\n") + "\n",
    );
    const r = globalSearch("登录");
    expect(r.messages.length).toBe(1);
  });

  it("uses conversation titles from registry when available", () => {
    writeFileSync(
      "data/conversations.json",
      JSON.stringify({
        active_id: "c-1",
        conversations: [
          { id: "c-1", title: "项目设计", pinned_mode: null },
        ],
      }),
    );
    writeFileSync(
      "data/conversation-c-1.jsonl",
      JSON.stringify({ role: "user", content: "登录", ts: 1000 }) + "\n",
    );
    const r = globalSearch("登录");
    expect(r.messages[0].label).toBe("项目设计");
  });

  it("falls back to conversation id when registry is missing", () => {
    writeFileSync(
      "data/conversation-c-xyz.jsonl",
      JSON.stringify({ role: "user", content: "登录", ts: 1000 }) + "\n",
    );
    const r = globalSearch("登录");
    expect(r.messages[0].label).toBe("c-xyz");
  });
});
