// src/calibrator.ts
// §7 校准提醒的完整契约 (触发-完成-重置).

import type { Profile } from "./types.js";
import { saveProfile } from "./profile.js";

/**
 * Called on every user message. Returns true if this turn just tripped the
 * 10-turn calibration gate (so the host can log it; §7 still requires the
 * model to emit the actual question in L2 Phase 4).
 */
export function maybeTripCalibration(profile: Profile): boolean {
  profile.interaction_count += 1;
  const mod10 = profile.interaction_count % 10 === 0;
  if (mod10 && !profile.calibration_pending) {
    profile.calibration_pending = true;
    saveProfile(profile);
    return true;
  }
  return false;
}

/** Reset after the user has responded to a calibration question. */
export function resetCalibration(profile: Profile): void {
  if (!profile.calibration_pending) return;
  profile.calibration_pending = false;
  saveProfile(profile);
}

/**
 * Build a calibration summary the model can quote when emitting its
 * §7 question in L2 Phase 4. §7 only allows this in L2 closing turns.
 */
export function calibrationSummary(profile: Profile): string {
  const lines: string[] = [];
  lines.push(`- 偏好：${profile.style.verbosity} / ${profile.style.tone}`);
  lines.push(`- 经验库：${profile.experience.length} 条`);
  if (profile.blindspots.length > 0) {
    lines.push(
      `- 盲区：${profile.blindspots
        .slice(0, 3)
        .map((b) => `${b.topic}(${b.hits})`)
        .join("、")}`,
    );
  }
  if (profile.locked_modules.length > 0) {
    lines.push(`- 锁定模块：${profile.locked_modules.length} 个`);
  }
  return lines.join("\n");
}
