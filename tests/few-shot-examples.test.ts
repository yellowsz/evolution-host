// tests/few-shot-examples.test.ts
// v2.3 few-shot example flag: user marks a prompt as ⭐ "example",
// host injects top 3 examples into system prompt so model can imitate.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "fs";
import {
  addPrompt,
  listPrompts,
  listExamples,
  topExamples,
  setExample,
} from "../src/prompt-library.js";

const originalCwd = process.cwd();
let tmpDir = "";

const RCTO = `## 🎯 R · 角色
测试角色

## ⚠️ 自检清单
- [x] ok`;

beforeEach(() => {
  tmpDir = `data/fs-test-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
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

describe("examples flag", () => {
  it("new entries default to isExample=false", () => {
    const e = addPrompt({
      title: "x",
      body: RCTO,
      mode: "B",
      scenario: "s",
      conversationId: "c",
    });
    expect(e.isExample).toBe(false);
    expect(listExamples()).toHaveLength(0);
  });

  it("addPrompt with isExample=true creates an example", () => {
    const e = addPrompt({
      title: "good one",
      body: RCTO,
      mode: "A🟢",
      scenario: "登录",
      conversationId: "c",
      isExample: true,
    });
    expect(e.isExample).toBe(true);
    expect(listExamples()).toHaveLength(1);
  });

  it("setExample toggles flag on existing entry", () => {
    const e = addPrompt({
      title: "x",
      body: RCTO,
      mode: "B",
      scenario: "s",
      conversationId: "c",
    });
    expect(e.isExample).toBe(false);
    const updated = setExample(e.id, true)!;
    expect(updated.isExample).toBe(true);
    expect(listExamples()).toHaveLength(1);
    expect(setExample(e.id, false)?.isExample).toBe(false);
  });

  it("setExample returns null for unknown id", () => {
    expect(setExample("nope", true)).toBeNull();
  });

  it("legacy data without isExample migrates to false", () => {
    writeFileSync(
      "data/prompts.json",
      JSON.stringify({
        entries: [
          {
            id: "legacy",
            title: "old",
            body: RCTO,
            bodyHash: "abc",
            mode: "",
            scenario: "",
            conversationId: "",
            createdAt: "2026-01-01",
            updatedAt: "2026-01-01",
          },
        ],
      }),
    );
    const all = listPrompts();
    expect(all).toHaveLength(1);
    expect(all[0].isExample).toBe(false);
  });
});

describe("topExamples", () => {
  it("returns empty array when no examples", () => {
    expect(topExamples(3)).toEqual([]);
  });

  it("returns up to N examples sorted by recency", async () => {
    const e1 = addPrompt({
      title: "first",
      body: RCTO + " #1",
      mode: "",
      scenario: "",
      conversationId: "",
      isExample: true,
    });
    // bump time so updatedAt differs
    await new Promise((r) => setTimeout(r, 10));
    const e2 = addPrompt({
      title: "second",
      body: RCTO + " #2",
      mode: "",
      scenario: "",
      conversationId: "",
      isExample: true,
    });
    await new Promise((r) => setTimeout(r, 10));
    const e3 = addPrompt({
      title: "third",
      body: RCTO + " #3",
      mode: "",
      scenario: "",
      conversationId: "",
      isExample: true,
    });
    const top = topExamples(2);
    expect(top).toHaveLength(2);
    // Most recent first → e3, e2
    expect(top[0].id).toBe(e3.id);
    expect(top[1].id).toBe(e2.id);
    expect(e1.isExample).toBe(true); // still in storage, just not in top
  });

  it("truncates body longer than maxCharsPerBody", () => {
    const longBody = RCTO + "\n" + "x".repeat(2000);
    addPrompt({
      title: "long",
      body: longBody,
      mode: "",
      scenario: "",
      conversationId: "",
      isExample: true,
    });
    const top = topExamples(3, 200);
    expect(top[0].body.length).toBeLessThan(longBody.length);
    expect(top[0].body).toContain("（截断）");
  });

  it("non-examples are excluded", () => {
    addPrompt({ title: "a", body: RCTO + "a", mode: "", scenario: "", conversationId: "" });
    addPrompt({
      title: "b",
      body: RCTO + "b",
      mode: "",
      scenario: "",
      conversationId: "",
      isExample: true,
    });
    expect(topExamples(3)).toHaveLength(1);
    expect(topExamples(3)[0].title).toBe("b");
  });
});
