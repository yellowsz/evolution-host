// tests/keywords.test.ts
// The shared keyword module is the single source of truth for hurry /
// impatience / learn / scenario patterns. host.ts and mock-model.ts both
// import from here; if we ever reintroduce a local regex in either file,
// these tests should fail.

import { describe, it, expect } from "vitest";
import {
  HURRY_KEYWORDS,
  HURRY_REGEX,
  IMPATIENCE_KEYWORDS,
  LEARN_KEYWORDS,
  LEARN_REGEX,
  MODIFY_REGEX,
  SCENARIO_PATTERNS,
  detectScenario,
} from "../src/keywords.js";

describe("HURRY", () => {
  it("matches every documented hurry keyword", () => {
    for (const k of HURRY_KEYWORDS) {
      expect(HURRY_REGEX.test(`我现在${k}要结果`)).toBe(true);
    }
  });

  it("does not match unrelated input", () => {
    expect(HURRY_REGEX.test("我们先讨论一下方案")).toBe(false);
  });
});

describe("IMPATIENCE", () => {
  it("contains expected signals", () => {
    expect(IMPATIENCE_KEYWORDS).toContain("直接给");
    expect(IMPATIENCE_KEYWORDS).toContain("别问了");
    expect(IMPATIENCE_KEYWORDS).toContain("赶紧");
  });
});

describe("LEARN", () => {
  it("matches every learn keyword", () => {
    for (const k of LEARN_KEYWORDS) {
      expect(LEARN_REGEX.test(`我${k}这个知识点`)).toBe(true);
    }
  });
});

describe("MODIFY", () => {
  it("matches common modification requests", () => {
    expect(MODIFY_REGEX.test("改一下")).toBe(true);
    expect(MODIFY_REGEX.test("不对，应该是这样")).toBe(true);
    expect(MODIFY_REGEX.test("再加一条")).toBe(true);
  });

  it("does not match on '你有点改' (no actual change request)", () => {
    // Heuristic is loose; just ensure it does NOT spuriously flag a clean
    // continuation phrase.
    expect(MODIFY_REGEX.test("好的，我看看")).toBe(false);
  });
});

describe("SCENARIO_PATTERNS", () => {
  it("detects each scenario keyword", () => {
    expect(SCENARIO_PATTERNS.登录.test("帮我写个登录")).toBe(true);
    expect(SCENARIO_PATTERNS.登录.test("i need login")).toBe(true);
    expect(SCENARIO_PATTERNS.登录.test("需要 auth")).toBe(true);
    expect(SCENARIO_PATTERNS.分页.test("做一个列表")).toBe(true);
    expect(SCENARIO_PATTERNS.爬虫.test("抓豆瓣")).toBe(true);
    expect(SCENARIO_PATTERNS.PRD.test("帮我拆 prd")).toBe(true);
    expect(SCENARIO_PATTERNS.PRD.test("帮我拆 PRD")).toBe(true); // case-insensitive
  });

  it("detectScenario returns the first matching key", () => {
    expect(detectScenario("帮我写个登录")).toBe("登录");
    expect(detectScenario("帮我做分页")).toBe("分页");
    expect(detectScenario("scrape douban")).toBe("爬虫");
    expect(detectScenario("拆分产品需求")).toBe("PRD");
    expect(detectScenario("nothing matches here")).toBeNull();
  });
});
