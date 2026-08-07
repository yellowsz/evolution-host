// src/web/lib/i18n.ts
// Centralised Chinese UI strings. Keep all user-visible English out of
// components — anything shown to the user lives here so it's easy to
// audit / change later.

import type { ModeGrid } from "../../types";

// ── Tab labels (LogTabs) ─────────────────────────────────────────
export const TAB_LABELS: Record<string, string> = {
  interactions: "💬 互动记录",
  candidates: "📌 沉淀候选",
  optimization: "⚙ 优化记录",
  learned: "🧠 已学到的",
  prompts: "📦 提示词库",
  profile: "👤 个人设置",
  search: "🔍 全局搜索",
};

// ── Mode grid labels ────────────────────────────────────────────
export const MODE_DESC: Record<ModeGrid, string> = {
  "A🟢": "询问 × 学习 · 边问边讲",
  "A🟡": "询问 × 行动 · 简短确认",
  "B🟢": "直接 × 学习 · 给 spec + 拆解",
  "B🟡": "直接 × 行动 · 赶时间",
};

export const MODE_SHORT: Record<ModeGrid, string> = {
  "A🟢": "询问·学习",
  "A🟡": "询问·行动",
  "B🟢": "直接·学习",
  "B🟡": "直接·行动",
};

// ── Status tags (LogTabs.InteractionsView) ──────────────────────
export const STATUS_TAGS: Record<string, string> = {
  hurry: "赶时间",
  modified: "已修改",
  locked: "触发锁定",
  accepted: "已接受",
  engaged: "认真作答",
  optimization: "模式切换",
};

// ── KV field labels (LogTabs.StateView + LearnedView) ───────────
export const KV_LABELS: Record<string, string> = {
  backend: "后端",
  mode_grid: "当前模式",
  interaction_count: "累计对话轮数",
  new_user: "新用户",
  calibration_pending: "校准待办",
  uptime_ms: "运行时长 (ms)",
  behavior_stats: "行为统计",
  pending_clarification: "待澄清",
  default_mode: "默认模式",
  hurry_count: "赶时间次数",
  accept_rate: "接受率",
  modify_rate: "修改率",
  top_scenarios: "常做场景",
  recent_optimizations: "近期优化",
  total_turns: "累计轮次",
};

// ── ProfileEdit section/field labels ────────────────────────────
export const PROFILE_SECTIONS = {
  style: "输出风格",
  learning: "学习偏好",
} as const;

export const VERBOSITY_LABELS: Record<string, string> = {
  concise: "简洁",
  balanced: "均衡",
  detailed: "详细",
};
export const TONE_LABELS: Record<string, string> = {
  direct: "直接",
  mentor: "导师",
  casual: "随意",
};
export const LANG_LABELS: Record<string, string> = {
  zh: "中文",
  en: "English",
  auto: "自动",
};
export const PREFERENCE_LABELS: Record<string, string> = {
  video: "视频",
  doc: "文档",
  code: "代码",
  mixed: "混合",
};
export const PROACTIVITY_LABELS: Record<string, string> = {
  passive: "被动",
  balanced: "均衡",
  active: "主动",
};

// ── Provider labels (SettingsModal) ─────────────────────────────
export const PROVIDER_LABELS: Record<string, string> = {
  mock: "内置 Mock（无需 key）",
  deepseek: "DeepSeek",
  anthropic: "Anthropic Claude",
};

export const PROVIDER_HELP: Record<string, string> = {
  mock: "无需联网，本地脚本化 R-C-T-O，便于测试与离线用。",
  deepseek: "国产 DeepSeek API，OpenAI 兼容协议。去 platform.deepseek.com 注册。",
  anthropic: "Anthropic Claude API。 去 console.anthropic.com 注册。",
};

// ── Behavior stats field renames (raw JSON in StateView) ────────
export const BEHAVIOR_LABELS: Record<string, string> = {
  hurry_signals: "赶时间信号",
  engaged_answers: "认真作答",
  accepted: "接受次数",
  modified: "修改次数",
  quiz_correct: "测验答对",
};

// ── Skill levels (v2.3) ─────────────────────────────────────────
export const SKILL_LEVEL_LABELS: Record<string, string> = {
  novice: "新手",
  intermediate: "中级",
  advanced: "高级",
  expert: "专家",
};

// Common topics the user can mark skill for. They can also add custom
// topics inline in the UI.
export const COMMON_SKILL_TOPICS = [
  "React",
  "Vue",
  "TypeScript",
  "JavaScript",
  "Node.js",
  "Python",
  "Go",
  "Rust",
  "Java",
  "C++",
  "SQL",
  "Docker",
  "Kubernetes",
  "AWS",
  "PostgreSQL",
  "Redis",
  "GraphQL",
  "系统设计",
];
