// src/sediment-analyzer.ts
// v2.3: when the user 👍 an assistant message containing an R-C-T-O,
// automatically write a sediment candidate that captures WHY this
// prompt is worth remembering. The candidate lands in
// data/candidates.jsonl and shows up in the 沉淀候选 tab; the user
// promotes it via the existing /api/promote flow.

import { existsSync, appendFileSync } from "fs";
import type { SedimentCandidate } from "./types.js";

const EIGHT_DIM_CHECKS: Array<{ key: string; re: RegExp }> = [
  { key: "需求边界", re: /(边界|in[-_ ]scope|out[-_ ]scope|范围)/i },
  { key: "关键约束", re: /(技术栈|性能|合规|约束|限制)/ },
  { key: "输入输出契约", re: /(json\s*schema|请求参数|响应参数|错误码|入参|出参|降级行为)/i },
  { key: "边界条件", re: /(边界条件|空\s*列表|异常|并发|越权|超时)/ },
  { key: "示例", re: /(示例|例子|样例|input|output)/i },
  { key: "验收标准", re: /(验收|测试|断言|checklist|自检)/i },
  { key: "降级行为", re: /(降级|fallback|兜底|不可用)/i },
  { key: "可观测/回滚", re: /(可观测|日志|监控|指标|回滚|metric)/i },
];

/**
 * Score an R-C-T-O body for 8-dim coverage. Returns:
 *   - coverage: array of dim names hit (deduped)
 *   - score: coverage.length (0-8)
 */
export function scoreRctoCoverage(body: string): {
  coverage: string[];
  score: number;
} {
  const coverage: string[] = [];
  for (const c of EIGHT_DIM_CHECKS) {
    if (c.re.test(body)) coverage.push(c.key);
  }
  return { coverage, score: coverage.length };
}

/**
 * Build a sediment candidate from an R-C-T-O body. The conclusion
 * summarizes the 8-dim coverage; the scope is "all R-C-T-O" (the rule
 * itself is reusable across domains); the category is "提示词技巧".
 *
 * Returns null when the body is too short or empty — we don't want
 * noise candidates from 👍 on a one-liner reply.
 */
export function buildAutoSediment(
  body: string,
  meta?: { conversationId?: string; title?: string },
): SedimentCandidate | null {
  if (!body || body.trim().length < 30) return null;
  const { coverage, score } = scoreRctoCoverage(body);
  if (coverage.length === 0) return null;

  const dims = coverage.join(" / ");
  const conclusion =
    `用户 👍 的 R-C-T-O 覆盖了 ${score}/8 维（${dims}）。` +
    `经验：当产物同时覆盖「需求边界 / 关键约束 / 输入输出契约 / 边界条件 / 示例 / 验收 / 降级 / 可观测」时，用户更可能点赞。`;
  return {
    conclusion,
    category: "提示词技巧",
    scope: "所有 R-C-T-O",
    raw:
      `(自动沉淀 · ${meta?.title ?? "未命名 R-C-T-O"} · ${coverage.length}/8 维)` +
      (meta?.conversationId
        ? ` · conv=${meta.conversationId}`
        : ""),
  };
}

/**
 * Append a sediment candidate to data/candidates.jsonl (best-effort,
 * never throws). Returns true if a new line was written.
 */
export function persistAutoSediment(c: SedimentCandidate): boolean {
  try {
    const line =
      JSON.stringify({ ts: new Date().toISOString(), auto: true, ...c }) + "\n";
    if (!existsSync("data")) return false;
    appendFileSync("data/candidates.jsonl", line);
    return true;
  } catch {
    return false;
  }
}
