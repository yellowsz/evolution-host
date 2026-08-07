// tests/experience.test.ts
// Regression tests for the impatience-signal counter semantics.
// v2.1 bug: detectImpatience returned 0 when no signal was present, which
// wiped the running count that downstream prompt templates rely on.

import { describe, it, expect } from "vitest";
import { detectImpatience } from "../src/experience.js";

describe("detectImpatience — preserves count when no signal", () => {
  it("returns prevCount unchanged for neutral input", () => {
    expect(detectImpatience("帮我看看这个错误", 5)).toBe(5);
  });

  it("returns prevCount = 0 stays 0 (no signal, no carry)", () => {
    expect(detectImpatience("hello world", 0)).toBe(0);
  });

  it("increments by 1 when a hurry keyword is present", () => {
    expect(detectImpatience("直接给代码", 3)).toBe(4);
  });

  it("preserves history across many turns (no reset to 0)", () => {
    let count = 0;
    count = detectImpatience("好的", count);            // 0
    count = detectImpatience("继续", count);            // 0
    count = detectImpatience("快点给我", count);        // 1
    count = detectImpatience("稍等", count);            // 1 (kept)
    count = detectImpatience("了解了", count);          // 1 (kept)
    count = detectImpatience("别问了", count);          // 2
    expect(count).toBe(2);
  });

  it("REGRESSION: old version returned 0 on neutral input — must NOT do that", () => {
    const v = detectImpatience("我对这个算法很感兴趣，能详细说说吗", 7);
    expect(v).not.toBe(0);
    expect(v).toBe(7);
  });

  it("handles all signal forms", () => {
    for (const s of [
      "直接给",
      "别问了",
      "别解释",
      "就要代码",
      "快点",
      "赶紧",
      "立刻给",
      "快点给我",
    ]) {
      expect(detectImpatience(s, 0)).toBe(1);
      expect(detectImpatience(`前缀 ${s} 后缀`, 10)).toBe(11);
    }
  });

  it("does not double-count multiple signals in one message", () => {
    // Spec says one signal = +1; even if multiple appear, we only bump once
    // (the function returns immediately after the first match).
    expect(detectImpatience("快点 赶紧 立刻给", 4)).toBe(5);
  });
});
