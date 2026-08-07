// src/parser.ts
// Output parsing: sediment candidates, module-lock touches, calibration.

import { appendFileSync } from "fs";
import type { SedimentCandidate } from "./types.js";

// §12.3 询问格式
// Tolerant: any leading whitespace + possible `>` quote markers between lines
const SEDIMENT_PATTERN =
  /💡 沉淀建议：([^\n]+)[\s\S]*?分类：(\S+)\s*｜\s*可复用范围：([^\n]+)/g;

const CANDIDATE_MARKER = /\(沉淀待写入:\s*([^)]+)\)/;

export function parseSedimentCandidates(reply: string): SedimentCandidate[] {
  const out: SedimentCandidate[] = [];
  for (const m of reply.matchAll(SEDIMENT_PATTERN)) {
    out.push({
      conclusion: m[1].trim(),
      category: m[2].trim(),
      scope: m[3].trim(),
      raw: m[0],
    });
  }
  return out;
}

export function isSedimentConfirmed(
  reply: string,
): { confirmed: boolean; raw: string | null } {
  const m = reply.match(CANDIDATE_MARKER);
  return { confirmed: m !== null, raw: m?.[1] ?? null };
}

// §12.5 更新条目
const UPDATE_PATTERN =
  /💡 EXP-\d+ 需要更新：(.+?)。要更新吗？/g;

export function parseUpdateProposals(
  reply: string,
): Array<{ reason: string }> {
  const out: Array<{ reason: string }> = [];
  for (const m of reply.matchAll(UPDATE_PATTERN)) {
    out.push({ reason: m[1].trim() });
  }
  return out;
}

/** Persist candidates to a JSONL file. Host never writes files directly from model output. */
export function persistCandidates(candidates: SedimentCandidate[]): void {
  if (candidates.length === 0) return;
  const lines = candidates
    .map(
      (c) =>
        JSON.stringify({
          ts: new Date().toISOString(),
          ...c,
        }) + "\n",
    )
    .join("");
  appendFileSync("data/candidates.jsonl", lines);
}
