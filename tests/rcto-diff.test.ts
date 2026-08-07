// tests/rcto-diff.test.ts
// v2.3 line-level diff between R-C-T-O bodies.

import { describe, it, expect } from "vitest";
import { diffRcto, extractRctoBody } from "../src/rcto-diff.js";

describe("diffRcto", () => {
  it("returns empty summary for identical input", () => {
    const t = "## 🎯 R · 角色\nfoo\n## ⚠️ 自检\n- [x]";
    const r = diffRcto(t, t);
    expect(r.summary.added).toBe(0);
    expect(r.summary.removed).toBe(0);
    expect(r.lines.every((l) => l.kind === "same")).toBe(true);
  });

  it("detects added lines", () => {
    const before = "## 🎯 R · 角色\nfoo\n## ⚠️ 自检";
    const after = "## 🎯 R · 角色\nfoo\n- new line\n## ⚠️ 自检";
    const r = diffRcto(before, after);
    expect(r.summary.added).toBe(1);
    expect(r.summary.removed).toBe(0);
    expect(r.lines.find((l) => l.kind === "added")?.text).toBe("- new line");
  });

  it("detects removed lines", () => {
    const before = "## 🎯 R · 角色\nfoo\n- old line\n## ⚠️ 自检";
    const after = "## 🎯 R · 角色\nfoo\n## ⚠️ 自检";
    const r = diffRcto(before, after);
    expect(r.summary.removed).toBe(1);
    expect(r.summary.added).toBe(0);
    expect(r.lines.find((l) => l.kind === "removed")?.text).toBe("- old line");
  });

  it("handles both add and remove (replacement)", () => {
    const before = "A\nB\nC";
    const after = "A\nX\nC";
    const r = diffRcto(before, after);
    expect(r.summary.added).toBe(1);
    expect(r.summary.removed).toBe(1);
  });

  it("preserves line order", () => {
    const before = "1\n2\n3\n4\n5";
    const after = "1\n3\n5";
    const r = diffRcto(before, after);
    // Expect: same 1, removed 2, same 3, removed 4, same 5
    const texts = r.lines.map((l) => `${l.kind[0]}${l.text}`);
    expect(texts).toEqual(["s1", "r2", "s3", "r4", "s5"]);
  });

  it("handles empty inputs", () => {
    // "" split("\n") yields [""] (a single empty line), so empty-vs-X
    // is a real diff of 1 removed (the empty line) + 1 added (the line).
    expect(diffRcto("", "").summary).toEqual({ added: 0, removed: 0 });
    expect(diffRcto("", "x").summary.added).toBe(1);
    expect(diffRcto("x", "").summary.removed).toBe(1);
  });

  it("does not trim whitespace in lines", () => {
    const r = diffRcto("  foo", "foo");
    // Different lines (whitespace matters) → 1 removed + 1 added
    expect(r.summary.added).toBe(1);
    expect(r.summary.removed).toBe(1);
  });
});

describe("extractRctoBody", () => {
  it("returns null when no R-C-T-O markers present", () => {
    expect(extractRctoBody("just plain text")).toBeNull();
  });

  it("returns null when start but no end", () => {
    expect(extractRctoBody("## 🎯 R · 角色\nfoo\nno end")).toBeNull();
  });

  it("extracts the R-C-T-O block (自检清单 variant)", () => {
    const text = `preamble

## 🎯 R · 角色
我是角色

## ⚠️ 自检清单
- [x] ok

### 教学拆解（应被排除）
不要包含`;
    const body = extractRctoBody(text)!;
    expect(body).toContain("## 🎯 R · 角色");
    expect(body).toContain("## ⚠️ 自检清单");
    expect(body).not.toContain("教学拆解");
  });

  it("extracts the R-C-T-O block (自检 variant)", () => {
    const text = `## 🎯 R · 角色
r

## ⚠️ 自检
- [x]`;
    const body = extractRctoBody(text)!;
    expect(body).toContain("## ⚠️ 自检");
  });
});
