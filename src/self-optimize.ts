// src/self-optimize.ts
// §6 自优化协议. Observes user behavior, suggests mode changes, persists log.
// Red lines (from spec):
//   - 至少 2-3 次同向信号才动
//   - 必须告知，不静默
//   - 不覆盖用户当前意图
//   - 不擅自降级教学给"已学懂"的用户

import type { Profile, ModeGrid, OptimizationEntry } from "./types.js";
import { saveProfile } from "./profile.js";

const HURRY_THRESHOLD = 3;          // ≥3 次赶时间 → 提议降档
const ENGAGED_THRESHOLD = 3;        // ≥3 次详细回答 → 提议升档
const ACCEPTED_THRESHOLD = 3;       // ≥3 次不改 → 提示"已稳定"
const GRADUATION_INTERACTIONS = 5;  // new user 至少 5 轮才考虑毕业

interface SignalInput {
  /** Was this turn a hurry signal? (user said 赶时间/别问/直接给) */
  hurry: boolean;
  /** Did the user give a rich answer (>30 chars) to a clarifying question? */
  engaged: boolean;
  /** Did the user accept last R-C-T-O without modification? (heuristic: not asking for changes) */
  accepted: boolean;
  /** Did the user modify or ask for changes to last R-C-T-O? */
  modified: boolean;
  /** Did the user answer a mini-quiz correctly? */
  quiz_correct: boolean;
  /** The mode used for this turn */
  mode: ModeGrid;
}

/** Run after every turn. Updates stats, may emit a self-optimization message. */
export function observeAndOptimize(
  profile: Profile,
  signal: SignalInput,
  pinnedMode: ModeGrid | null = null,
): { announcement: string | null; newProfile: Profile } {
  // bump counters
  if (signal.hurry) profile.behavior_stats.hurry_signals += 1;
  if (signal.engaged) profile.behavior_stats.engaged_answers += 1;
  if (signal.accepted) profile.behavior_stats.accepted += 1;
  if (signal.modified) profile.behavior_stats.modified += 1;
  if (signal.quiz_correct) profile.behavior_stats.quiz_correct += 1;

  // ─── check for mode-change signals ───
  const oldModeBeforeShift = profile.mode_grid;
  // v2.3: if the active conversation has an explicit pin, skip
  // auto-switching. User intent > heuristic. Counters still bump so
  // the user can see "you've said 赶时间 5 times since pinning A🟢" in
  // the learned panel — but we don't silently change the mode.
  const announcement = pinnedMode
    ? null
    : checkModeShift(profile, signal.mode);
  if (announcement) {
    const entry: OptimizationEntry = {
      ts: new Date().toISOString(),
      signal: describeStats(profile.behavior_stats),
      inferred: inferBias(profile.behavior_stats),
      action: announcement,
      old_mode: oldModeBeforeShift,
      new_mode: profile.mode_grid,
      user_confirmed: null,
    };
    profile.optimization_log.push(entry);
  }

  // ─── check for new-user graduation ───
  // Log the transition the moment it happens (graduation is silent by spec).
  const wasNewUser = profile.new_user;
  const gradEvent = checkGraduation(profile);
  if (wasNewUser && gradEvent) {
    const entry: OptimizationEntry = {
      ts: new Date().toISOString(),
      signal: describeStats(profile.behavior_stats),
      inferred: inferBias(profile.behavior_stats),
      action: `毕业：新用户标记解除（${gradEvent}）`,
      old_mode: oldModeBeforeShift,
      new_mode: profile.mode_grid,
      user_confirmed: null,
    };
    profile.optimization_log.push(entry);
  }

  saveProfile(profile);
  return { announcement, newProfile: profile };
}

// ─── helpers ──────────────────────────────────────────────

function checkModeShift(profile: Profile, currentMode: ModeGrid): string | null {
  const s = profile.behavior_stats;

  // Only shift when there's enough evidence
  if (s.hurry_signals >= HURRY_THRESHOLD && profile.mode_grid !== "B🟡") {
    const oldMode = profile.mode_grid;
    profile.mode_grid = "B🟡";
    return `注意到你 ${s.hurry_signals} 次用「直接给」，把默认模式从 ${oldMode} 切到 B🟡 了。要切回 A🟡 边问边学？回「学一下」。`;
  }

  if (s.engaged_answers >= ENGAGED_THRESHOLD && profile.mode_grid !== "A🟢") {
    const oldMode = profile.mode_grid;
    profile.mode_grid = "A🟢";
    return `注意到你 ${s.engaged_answers} 次回答都很详细（看起来在认真参与），把默认模式从 ${oldMode} 切到 A🟢 了。`;
  }

  if (s.accepted >= ACCEPTED_THRESHOLD && profile.mode_grid === "A🟢" && !profile.new_user) {
    return `你最近 ${s.accepted} 次都接受了 R-C-T-O 没修改——说明我对你的需求已经摸得准了。如果想更简洁的输出，告诉我。`;
  }

  return null;
}

function checkGraduation(profile: Profile): string | null {
  if (!profile.new_user) return null;
  if (profile.interaction_count < GRADUATION_INTERACTIONS) return null;

  // graduate conditions (from spec §5.4): 任一满足
  const s = profile.behavior_stats;
  const graduated =
    s.quiz_correct >= 2 ||         // correct quiz answers
    s.accepted >= 3;                // independently produced valid R-C-T-O

  if (graduated) {
    profile.new_user = false;
    profile.mode_grid = "A🟡";      // default for graduated users
    return "新用户毕业";
  }
  return null;
}

function describeStats(s: Profile["behavior_stats"]): string {
  return `赶时间=${s.hurry_signals}, 认真=${s.engaged_answers}, 接受=${s.accepted}, 修改=${s.modified}, 测验=${s.quiz_correct}`;
}

function inferBias(s: Profile["behavior_stats"]): string {
  if (s.hurry_signals >= s.engaged_answers && s.hurry_signals >= s.modified) return "偏行动";
  if (s.engaged_answers > s.hurry_signals) return "偏学习";
  if (s.modified > s.accepted) return "偏细节控制";
  return "中性";
}
