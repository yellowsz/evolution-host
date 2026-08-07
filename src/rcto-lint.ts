// src/rcto-lint.ts
// v2.3.2: R-C-T-O linter. After every assistant reply that contains
// an R-C-T-O block, score it on the 8 dimensions and flag common
// quality issues. Runs on the server (cheap) and surfaces results
// in the UI.

export type IssueSeverity = "error" | "warn" | "info";

export interface LintIssue {
  severity: IssueSeverity;
  message: string;
  hint?: string;
  /** Which dimension is impacted (1-8). 0 = general. */
  dimension?: number;
}

export interface LintResult {
  /** 0-100 composite score */
  score: number;
  /** 0-8 count of covered dimensions */
  coverage: number;
  issues: LintIssue[];
}

// ─── 8-dimension coverage check ─────────────────────────────────

const DIMENSION_CHECKS: Array<{
  dim: number;
  name: string;
  // Each pattern contributes 1 to coverage if matched in the body.
  patterns: RegExp[];
}> = [
  {
    dim: 1,
    name: "需求边界",
    patterns: [/(in[-_ ]scope|out[-_ ]scope|边界|范围|不包括)/i],
  },
  {
    dim: 2,
    name: "关键约束",
    patterns: [/(技术栈|性能|合规|约束|限制|qps|延迟|latency)/i],
  },
  {
    dim: 3,
    name: "输入输出契约",
    patterns: [
      /(json\s*schema|请求参数|响应参数|错误码|入参|出参|降级行为)/i,
      /(status\s*code|http\s*code)/i,
    ],
  },
  {
    dim: 4,
    name: "边界条件",
    patterns: [/(边界条件|空\s*列表|空\s*数组|异常|并发|越权|超时)/i],
  },
  {
    dim: 5,
    name: "示例",
    patterns: [/(示例|例子|样例|example|input:|output:|输入:|输出:)/i],
  },
  {
    dim: 6,
    name: "验收标准",
    patterns: [/(验收|测试|断言|checklist|自检|curl)/i],
  },
  {
    dim: 7,
    name: "降级行为",
    patterns: [/(降级|fallback|兜底|不可用|超时后)/i],
  },
  {
    dim: 8,
    name: "可观测/回滚",
    patterns: [/(可观测|日志|监控|指标|回滚|metric|trace|告警)/i],
  },
];

// ─── Quality issue detectors ────────────────────────────────────

const VAGUE_WORDS = [
  // English
  /\b(?:maybe|perhaps|might|should|probably|usually|often)\b/i,
  // Chinese fuzzy quantifiers
  /(?:大概|可能|也许|应该|尽量|差不多|通常|一般情况下|视情况)/,
];

const SECTION_HEADERS = [
  /##\s*🎯\s*R/,
  /##\s*📋\s*C/,
  /##\s*✅\s*T/,
  /##\s*📤\s*O/,
  /##\s*⚠️\s*自检/,
];

export function lintRcto(body: string): LintResult {
  const issues: LintIssue[] = [];

  // 1) Length check
  const lines = body.split("\n");
  const nonEmpty = lines.filter((l) => l.trim().length > 0);
  if (nonEmpty.length < 10) {
    issues.push({
      severity: "warn",
      message: `R-C-T-O 只有 ${nonEmpty.length} 行非空内容`,
      hint: "建议至少 15-20 行以覆盖 8 维（角色 / 上下文 / 任务 / 输出 / 自检）",
    });
  }

  // 2) Section header presence
  for (const h of SECTION_HEADERS) {
    if (!h.test(body)) {
      issues.push({
        severity: "error",
        message: `缺少 R-C-T-O 章节标题（${h.source.replace(/[#\\/.*+?^${}()|[\]]/g, "")}）`,
        hint: "R-C-T-O 模板必须含 🎯R / 📋C / ✅T / 📤O / ⚠️自检 五节",
      });
    }
  }

  // 3) 8-dim coverage
  const coveredDims = new Set<number>();
  for (const c of DIMENSION_CHECKS) {
    if (c.patterns.some((p) => p.test(body))) coveredDims.add(c.dim);
  }
  const coverage = coveredDims.size;
  for (const c of DIMENSION_CHECKS) {
    if (!coveredDims.has(c.dim)) {
      issues.push({
        severity: coverage >= 6 ? "info" : "warn",
        message: `未覆盖维度 ${c.dim}（${c.name}）`,
        hint:
          c.dim === 5
            ? "试试在 R-C-T-O 后追加「Input: ... Output: ...」示例"
            : c.dim === 7
              ? "在 📤O 加一段「降级行为：当 X 不可用时……」"
              : `在 C 或 O 中显式提到「${c.name}」相关内容`,
        dimension: c.dim,
      });
    }
  }

  // 4) Vague-word density
  let vagueHits = 0;
  for (const re of VAGUE_WORDS) {
    const m = body.match(new RegExp(re.source, re.flags.includes("g") ? "g" : "gi"));
    if (m) vagueHits += m.length;
  }
  if (vagueHits >= 3) {
    issues.push({
      severity: "warn",
      message: `检测到 ${vagueHits} 处模糊措辞（应该 / 大概 / 尽量 / maybe …）`,
      hint: "替换为具体阈值或确定性表述（≤ 200ms / 返回 400 等）",
    });
  }

  // 5) Task verb check (T 段开头应是动词）
  const tSection = body.match(/##\s*✅\s*T[^\n]*\n([\s\S]*?)(?=\n##\s|\s*$)/);
  if (tSection) {
    const firstLine = tSection[1].split("\n").find((l) => l.trim().length > 0) ?? "";
    // Heuristic: must contain a verb-like token (中文动词 or English verb at start)
    const hasVerb =
      /^(?:实现|编写|构建|设计|开发|添加|删除|修改|输出|支持|确保)/.test(firstLine.trim()) ||
      /^(?:Implement|Build|Design|Develop|Add|Remove|Modify|Output|Support|Ensure|Create|Write|Return)\b/i.test(
        firstLine.trim(),
      );
    if (!hasVerb && firstLine.length > 0) {
      issues.push({
        severity: "warn",
        message: "T 段开头不像动词",
        hint: "T（任务）应以动词开头：「实现 / 编写 / 设计 / 构建」等",
      });
    }
  }

  // 6) Self-check presence
  if (!/##\s*⚠️\s*自检/.test(body)) {
    issues.push({
      severity: "info",
      message: "没有自检清单",
      hint: "在末尾加 ## ⚠️ 自检清单，列 3-5 条质量检查项",
    });
  }

  // ─── Composite score ──────────────────────────────────────
  // base 100, deduct:
  //   - each error: -15
  //   - each warn: -8
  //   - each info: -2
  //   - coverage < 6: extra penalty
  let score = 100;
  for (const i of issues) {
    if (i.severity === "error") score -= 15;
    else if (i.severity === "warn") score -= 8;
    else score -= 2;
  }
  if (coverage < 6) score -= (6 - coverage) * 5;
  score = Math.max(0, Math.min(100, score));

  return { score, coverage, issues };
}
