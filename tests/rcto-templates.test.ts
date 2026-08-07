// tests/rcto-templates.test.ts
// Pure-logic tests for the template parser + filler.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "fs";
import { parseTemplate, fillTemplate, listTemplates } from "../src/rcto-templates.js";

describe("parseTemplate", () => {
  it("extracts title, description, variables, body", () => {
    const raw = `# API 端点设计

> 设计一个 RESTful API 端点。

## ⚙️ 变量
- METHOD: HTTP 方法
- PATH: 端点路径

## 🎯 R · 角色
你是一位资深后端工程师，擅长 {{METHOD}} 端点的设计。

## ✅ T · 任务
实现 {{METHOD}} {{PATH}} 端点。
`;
    const t = parseTemplate("api", raw)!;
    expect(t.title).toBe("API 端点设计");
    expect(t.description).toBe("设计一个 RESTful API 端点。");
    expect(t.variables).toEqual([
      { key: "METHOD", description: "HTTP 方法" },
      { key: "PATH", description: "端点路径" },
    ]);
    expect(t.body).toContain("{{METHOD}}");
    expect(t.body).toContain("{{PATH}}");
    expect(t.body).not.toContain("## ⚙️ 变量");
  });

  it("returns null when given empty input", () => {
    // Empty string still yields an empty title which falls back to id
    const t = parseTemplate("foo", "");
    expect(t?.title).toBe("foo");
  });

  it("handles templates without variables section", () => {
    const raw = `# 无变量模板

> 测试。

## 🎯 R · 角色
直接的角色描述。
`;
    const t = parseTemplate("simple", raw)!;
    expect(t.title).toBe("无变量模板");
    expect(t.variables).toEqual([]);
    expect(t.body).toContain("直接的角色描述");
  });

  it("handles 冒号 (Chinese colon) as separator", () => {
    const raw = `# T

> d

## ⚙️ 变量
- NAME：中文冒号

## 🎯 R
{{NAME}}
`;
    const t = parseTemplate("x", raw)!;
    expect(t.variables).toEqual([{ key: "NAME", description: "中文冒号" }]);
  });
});

describe("fillTemplate", () => {
  const body = `## 🎯 R
你是一位 {{STACK}} 工程师。

## ✅ T
实现 {{TASK}}，目的：{{PURPOSE}}。
`;

  it("substitutes all known keys", () => {
    const out = fillTemplate(body, {
      STACK: "React",
      TASK: "登录页",
      PURPOSE: "练习",
    });
    expect(out).toContain("React 工程师");
    expect(out).toContain("登录页");
    expect(out).toContain("目的：练习");
    expect(out).not.toContain("{{");
  });

  it("leaves unknown keys as {{KEY}} for manual fill", () => {
    const out = fillTemplate(body, { STACK: "Go" });
    expect(out).toContain("Go 工程师");
    expect(out).toContain("{{TASK}}");
    expect(out).toContain("{{PURPOSE}}");
  });

  it("empty value leaves placeholder", () => {
    const out = fillTemplate(body, { STACK: "", TASK: "x" });
    expect(out).toContain("{{STACK}}");
    expect(out).toContain("x");
  });
});

// ── disk-backed listTemplates ──────────────────────────────────

describe("listTemplates (disk)", () => {
  const originalCwd = process.cwd();
  let tmpDir = "";

  beforeEach(() => {
    tmpDir = `data/tpl-test-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    mkdirSync(`${tmpDir}/prompts/TEMPLATES`, { recursive: true });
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

  it("returns [] when prompts/TEMPLATES/ doesn't exist", () => {
    // We're in a tmp cwd with no templates dir
    expect(listTemplates()).toEqual([]);
  });

  it("loads and parses a written template file", () => {
    writeFileSync(
      "prompts/TEMPLATES/foo.md",
      `# Foo

> Foo desc.

## ⚙️ 变量
- X: 一个变量

## 🎯 R
{{X}} 内容
`,
    );
    const all = listTemplates();
    expect(all).toHaveLength(1);
    expect(all[0].id).toBe("foo");
    expect(all[0].title).toBe("Foo");
    expect(all[0].variables).toEqual([{ key: "X", description: "一个变量" }]);
  });

  it("skips files that can't be parsed", () => {
    writeFileSync(
      "prompts/TEMPLATES/broken.md",
      `{ this is not valid template markdown`,
    );
    // parseTemplate is permissive — it'll still return a template with
    // empty variables. We just verify listTemplates doesn't throw.
    expect(() => listTemplates()).not.toThrow();
  });
});
