// src/types.ts
// Mirrors evolution/MEMORY_SCHEMA.md §1
// All v2 fields are present; missing values fall back to defaults in profile.ts.

export type SkillLevel = "novice" | "intermediate" | "advanced" | "expert";
export type Verbosity = "concise" | "balanced" | "detailed";
export type Lang = "zh" | "en" | "auto";
export type ExamplesPref = "code-first" | "analogy-first" | "balanced";
export type Tone = "direct" | "mentor" | "casual";
export type LearningPref = "video" | "doc" | "code" | "mixed";
export type Proactivity = "passive" | "balanced" | "active";
export type ExperienceCategory = "pitfall" | "practice" | "stack-choice" | "toolchain";
export type ExperienceStatus = "active" | "pending" | "deprecated";

export interface Blindspot {
  topic: string;
  hits: number;
  last: string; // YYYY-MM-DD
  confidence: "low" | "medium" | "high";
}

export interface ExperienceEntry {
  id: string;            // "EXP-001"
  title: string;
  category: ExperienceCategory;
  scope: string;
  keywords: string[];
  body: string;
  status: ExperienceStatus;
  hit_count: number;
  created_at: string;
  updated_at: string;
}

export interface ProjectLesson {
  id: string;            // "LCL-001"
  title: string;
  category: string;
  body: string;
  created_at: string;
}

export interface LockedModule {
  name: string;
  version: string;
  files: string[];
  interfaces: string[];
  locked_at: string;
}

export type Scenario =
  | "登录"
  | "分页"
  | "爬虫"
  | "PRD"
  | null;

export interface PendingClarification {
  scenario: Exclude<Scenario, null>;
  asked_at_turn: number;
  fields_to_fill: string[];   // list of field names (e.g. ["Web/移动", "登录方式", ...])
  filled: Record<string, string>;  // filled so far
}

export interface Profile {
  schema_version: 2;
  user_id_hash: string;
  created_at: string;
  updated_at: string;
  skill: Record<string, SkillLevel>;
  style: {
    verbosity: Verbosity;
    lang: Lang;
    examples: ExamplesPref;
    tone: Tone;
  };
  learning: {
    preference: LearningPref;
    proactivity: Proactivity;
  };
  blindspots: Blindspot[];
  experience: ExperienceEntry[];
  project_lessons: ProjectLesson[];
  locked_modules: LockedModule[];
  milestones: Array<{ date: string; event: string }>;
  interaction_count: number;
  calibration_pending: boolean;

  // ─── v3 self-optimization ───
  new_user: boolean;
  mode_grid: ModeGrid;
  behavior_stats: BehaviorStats;
  optimization_log: OptimizationEntry[];

  // ─── v3.1 scenario tracking ───
  pending_clarification: PendingClarification | null;
}

export interface PromptVars {
  USER_PROFILE: string;          // JSON stringified
  ACTIVE_EXPERIENCE: string;     // JSON array of {id, body}
  CURRENT_DATE: string;          // YYYY-MM-DD
  IMPATIENCE_COUNT: string;      // integer as string
  MODE: "normal" | "fast" | "teach";
  /** v2.3: few-shot examples (top N approved R-C-T-O patterns) */
  FEW_SHOT_EXAMPLES?: string;
}

export interface SedimentCandidate {
  conclusion: string;
  category: string;
  scope: string;
  raw: string; // original matched text
}

export type ModeGrid = "A🟢" | "A🟡" | "B🟢" | "B🟡";

export interface OptimizationEntry {
  ts: string;
  signal: string;
  inferred: string;
  action: string;
  old_mode?: ModeGrid;
  new_mode?: ModeGrid;
  user_confirmed: boolean | null;
}

export interface BehaviorStats {
  /** count of times user said "直接给" / "别问了" / "赶时间" */
  hurry_signals: number;
  /** count of times user gave a rich answer (length > 30 chars) to a question */
  engaged_answers: number;
  /** count of times user accepted last R-C-T-O without modification */
  accepted: number;
  /** count of times user asked for changes to last R-C-T-O */
  modified: number;
  /** count of correct answers to mini-quizzes */
  quiz_correct: number;
}

export interface LockCheckResult {
  touched: boolean;
  module?: LockedModule;
  reason?: string;
}

/** Re-exported so the web layer doesn't have to import from src/keywords.ts. */
export type { ScenarioKey } from "./keywords.js";

/** A single chat message stored in per-conversation JSONL. */
export interface Message {
  role: "user" | "assistant";
  content: string;
  ts?: number;
  /** Which conversation this message belongs to (optional — absent = active conv). */
  conversation_id?: string;
  /** v2.3: base64 data URLs of attached images (user only). */
  images?: string[];
}

/**
 * A single R-C-T-O prompt block extracted from an assistant reply and
 * saved to the prompt library. Created by `extractRCTO` and persisted
 * by `addPrompt`. Deduped by `bodyHash` — re-saving the same body
 * refreshes metadata on the original entry.
 *
 * v2.3: `isExample` flags the entry as a "few-shot example" — when set
 * the host injects the example into the system prompt so the model can
 * imitate its style. Defaults to false.
 */
export interface PromptEntry {
  id: string;
  title: string;
  body: string;
  bodyHash: string;
  mode: string;
  scenario: string;
  conversationId: string;
  createdAt: string;
  updatedAt: string;
  isExample: boolean;
}
