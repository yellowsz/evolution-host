// src/renderer.ts
// Minimal {{VAR}} template renderer. No third-party deps.

import { readFileSync } from "fs";
import type { PromptVars } from "./types.js";

// Static defaults that don't depend on the current call.
// CURRENT_DATE is intentionally NOT here — it must be re-evaluated per
// call so that long-running processes crossing midnight return the right
// date (see bug: DEFAULTS.CURRENT_DATE was frozen at module load).
const STATIC_DEFAULTS: Partial<Record<keyof PromptVars, string>> = {
  USER_PROFILE: "null",
  ACTIVE_EXPERIENCE: "[]",
  IMPATIENCE_COUNT: "0",
  MODE: "normal",
};

function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

export function renderPrompt(templatePath: string, vars: PromptVars): string {
  const tpl = readFileSync(templatePath, "utf-8");
  return tpl.replace(/\{\{(\w+)\}\}/g, (_, key: string) => {
    const k = key as keyof PromptVars;
    if (vars[k] !== undefined && vars[k] !== "") return vars[k];
    if (k === "CURRENT_DATE") return todayISO(); // dynamic default
    return STATIC_DEFAULTS[k] ?? "";
  });
}
