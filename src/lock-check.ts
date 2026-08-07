// src/lock-check.ts
// §4.5 锁定模块触碰检测. v2.1 is text-based; v2.2 should use AST.

import type { LockCheckResult, LockedModule, Profile } from "./types.js";

const ACTION_WORDS = /(修改|改动|加|删|更新|重构|替换|补|加个|加一项|加个字段|加一列)/;

export function checkLockedModuleTouched(
  reply: string,
  profile: Profile,
): LockCheckResult {
  if (profile.locked_modules.length === 0) return { touched: false };
  const lower = reply.toLowerCase();

  for (const mod of profile.locked_modules) {
    // Lowercase the module name ONCE per iteration. For ASCII names this
    // matters for correctness (case-insensitive match); for Chinese names
    // it's a no-op so it's safe to do unconditionally.
    const modNameLower = mod.name.toLowerCase();

    // 1) module name mentioned
    if (lower.includes(modNameLower) && ACTION_WORDS.test(reply)) {
      return {
        touched: true,
        module: mod,
        reason: `回复提及已锁定模块「${mod.name}」并出现动作词`,
      };
    }
    // 2) any file path mentioned
    for (const f of mod.files) {
      if (reply.includes(f)) {
        return {
          touched: true,
          module: mod,
          reason: `回复提及已锁定文件「${f}」`,
        };
      }
    }
  }
  return { touched: false };
}

/** Append a confirmation prompt to the model reply when lock is touched. */
export function appendLockConfirmation(
  reply: string,
  result: LockCheckResult,
): string {
  if (!result.touched || !result.module) return reply;
  return (
    reply +
    `\n\n⚠️ 检测到回复涉及已锁定模块 ${result.module.name}：${result.reason}\n` +
    `请用户确认是否解锁该模块后再继续。`
  );
}
