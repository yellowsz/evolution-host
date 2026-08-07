// tests/prompt-library.test.ts
// Pure-regex tests for extractRCTO. No disk fixtures — mirrors parser.test.ts style.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "fs";
import { extractRCTO, listPrompts, addPrompt, deletePrompt } from "../src/prompt-library.js";

// ── extractRCTO (pure) ─────────────────────────────────────────

describe("extractRCTO", () => {
  it("extracts a full block with 自检清单 close", () => {
    const reply = `Some preamble.

## 🎯 R · 角色
你是一位后端工程师，擅长 Web 鉴权。

## 📋 C · 上下文
- 技术栈：Node.js

## ✅ T · 任务
实现登录接口

## 📤 O · 输出
- 格式：TypeScript

## ⚠️ 自检清单
- [x] 角色匹配
- [x] 任务清晰`;
    const r = extractRCTO(reply);
    expect(r).not.toBeNull();
    expect(r!.body).toContain("## 🎯 R · 角色");
    expect(r!.body).toContain("## ⚠️ 自检清单");
    expect(r!.title).toBe("你是一位后端工程师，擅长 Web 鉴权。");
  });

  it("extracts a full block with 自检 close (no 清单)", () => {
    const reply = `## 🎯 R · 角色
数据工程师

## ⚠️ 自检
- [x] ok`;
    const r = extractRCTO(reply);
    expect(r).not.toBeNull();
    expect(r!.body).toContain("## ⚠️ 自检");
    expect(r!.title).toBe("数据工程师");
  });

  it("excludes trailing 教学拆解 section after 自检清单", () => {
    const reply = `## 🎯 R · 角色
测试角色

## ⚠️ 自检清单
- [x] ok

### 📚 教学拆解
不应该被包含进来的内容`;
    const r = extractRCTO(reply);
    expect(r).not.toBeNull();
    expect(r!.body).not.toContain("教学拆解");
    expect(r!.body).not.toContain("不应该被包含进来");
  });

  it("returns null when no R-C-T-O marker is present", () => {
    const reply = "只是普通回复，没有 R-C-T-O 结构。";
    expect(extractRCTO(reply)).toBeNull();
  });

  it("returns null when start marker present but no end marker", () => {
    const reply = `## 🎯 R · 角色
角色描述

（没有自检清单就结束了）`;
    expect(extractRCTO(reply)).toBeNull();
  });

  it("strips bold from the title", () => {
    const reply = `## 🎯 R · 角色
**我的登录页** 是这个

## ⚠️ 自检清单
- [x] ok`;
    const r = extractRCTO(reply)!;
    expect(r.title).toBe("我的登录页 是这个");
  });

  it("strips leading list marker from the title", () => {
    const reply = `## 🎯 R · 角色
- 我的登录页

## ⚠️ 自检清单
- [x] ok`;
    const r = extractRCTO(reply)!;
    expect(r.title).toBe("我的登录页");
  });

  it("caps title at 60 characters", () => {
    const long = "字".repeat(80);
    const reply = `## 🎯 R · 角色
${long}

## ⚠️ 自检清单
- [x] ok`;
    const r = extractRCTO(reply)!;
    expect(r.title.length).toBe(60);
  });

  it("trims whitespace from the title", () => {
    const reply = `## 🎯 R · 角色

   角色描述

## ⚠️ 自检清单
- [x] ok`;
    const r = extractRCTO(reply)!;
    expect(r.title).toBe("角色描述");
  });
});

// ── CRUD with disk (mock data dir) ─────────────────────────────

describe("prompt-library CRUD", () => {
  const originalCwd = process.cwd();
  let tmpDir = "";

  beforeEach(() => {
    // Use a throwaway tmp cwd so we don't touch real data/
    tmpDir = `data/prompt-test-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    mkdirSync(tmpDir, { recursive: true });
    mkdirSync(`${tmpDir}/data`, { recursive: true });
    process.chdir(tmpDir);
  });

  afterEach(() => {
    // 1) 总是切回原 cwd，避免某个用例断言失败后 chdir 卡住污染下一个文件
    try {
      process.chdir(originalCwd);
    } catch {
      /* noop */
    }
    // 2) 清掉本次 tmpDir；force:true 让缺失也不抛
    try {
      if (tmpDir && existsSync(tmpDir)) {
        rmSync(tmpDir, { recursive: true, force: true });
      }
    } catch {
      /* noop */
    }
  });

  it("addPrompt then listPrompts returns 1 entry", () => {
    const body = `## 🎯 R · 角色
test role

## ⚠️ 自检清单
- [x] ok`;
    addPrompt({
      title: "test",
      body,
      mode: "B",
      scenario: "测试场景",
      conversationId: "c-1",
    });
    expect(listPrompts()).toHaveLength(1);
  });

  it("dedupe by bodyHash — same body twice = 1 entry, updatedAt bumped", () => {
    const body = `## 🎯 R · 角色
x

## ⚠️ 自检清单
- [x]`;
    const e1 = addPrompt({
      title: "first",
      body,
      mode: "A",
      scenario: "s1",
      conversationId: "c-1",
    });
    const created = e1.createdAt;
    const e2 = addPrompt({
      title: "second (newer title)",
      body,
      mode: "B",
      scenario: "s2",
      conversationId: "c-1",
    });
    expect(listPrompts()).toHaveLength(1);
    expect(e2.id).toBe(e1.id);
    expect(e2.title).toBe("second (newer title)");
    expect(e2.mode).toBe("B");
    expect(e2.updatedAt >= created).toBe(true);
  });

  it("deletePrompt removes by id, returns false when missing", () => {
    const body = `## 🎯 R · 角色
x

## ⚠️ 自检清单
- [x]`;
    const e = addPrompt({
      title: "t",
      body,
      mode: "",
      scenario: "",
      conversationId: "",
    });
    expect(deletePrompt(e.id)).toBe(true);
    expect(listPrompts()).toHaveLength(0);
    expect(deletePrompt("nonexistent")).toBe(false);
  });

  it("tolerates legacy bare-array format on read", () => {
    // Simulate someone hand-writing a bare array
    writeFileSync(
      "data/prompts.json",
      JSON.stringify([
        { id: "x", body: "x", title: "t", mode: "", scenario: "", bodyHash: "h", conversationId: "", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" },
      ]),
    );
    const all = listPrompts();
    expect(all).toHaveLength(1);
    expect(all[0].id).toBe("x");
  });
});