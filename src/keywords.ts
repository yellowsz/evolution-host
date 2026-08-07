// src/keywords.ts
// Single source of truth for the keyword patterns used across host.ts /
// mock-model.ts / experience.ts. v2.1 is string/regex based; v2.2 should
// back the matching with a classifier (per IMPLEMENTATION_GUIDE.md §4.3).

// ─── Per-turn "hurry" triggers ─────────────────────────────────────
// When the user says any of these THIS turn, the mode should snap to a
// faster one (B🟡 by default). Distinct from the cumulative impatience
// count, which tracks "user is annoyed across recent turns".
export const HURRY_KEYWORDS = [
  "赶时间",
  "别问",
  "直接给",
  "要快",
  "快点",
  "立刻",
  "现在就要",
] as const;

export const HURRY_REGEX = new RegExp(HURRY_KEYWORDS.join("|"));

// ─── Cumulative impatience signals ─────────────────────────────────
// Add to `profile.impatience_count` (or the equivalent prompt-var feed)
// every time any of these substrings appear. Used to bias self-optimization.
export const IMPATIENCE_KEYWORDS = [
  "直接给",
  "别问了",
  "别解释",
  "就要代码",
  "快点",
  "赶紧",
  "立刻给",
  "快点给我",
] as const;

// ─── "Learn" signals (force a teaching-bearing mode) ───────────────
export const LEARN_KEYWORDS = [
  "教我",
  "我想学",
  "我不懂",
  "学一下",
  "从头讲",
  "给我讲",
] as const;
export const LEARN_REGEX = new RegExp(LEARN_KEYWORDS.join("|"));

// ─── Modified-request signals ──────────────────────────────────────
// Detects "the user wants changes to the previous R-C-T-O".
export const MODIFY_KEYWORDS = [
  "改一下",
  "改",
  "换",
  "不对",
  "不要",
  "去掉",
  "再加",
] as const;
export const MODIFY_REGEX = /(改一下|改|换|不对|不要|去掉|加.*字段|再加)/;

// ─── Scenario detection ────────────────────────────────────────────
// All patterns are case-insensitive — callers are expected to pass the
// already-lowercased input to detectScenario; the inline scenario branches
// in mock-model also pass `lower` (lowercased user input).
export const SCENARIO_PATTERNS = {
  登录: /(登录|login|鉴权|认证|auth)/,
  分页: /(分页|列表|pagination|列表组件)/,
  爬虫: /(爬虫|scraper|scraping|douban|豆瓣|抓取)/,
  PRD: /(prd|拆分|任务|产品需求)/i,
} as const;
export type ScenarioKey = keyof typeof SCENARIO_PATTERNS;

/** Find the first matching scenario for a user input (or null). */
export function detectScenario(lower: string): ScenarioKey | null {
  for (const [k, re] of Object.entries(SCENARIO_PATTERNS) as [
    ScenarioKey,
    RegExp,
  ][]) {
    if (re.test(lower)) return k;
  }
  return null;
}
