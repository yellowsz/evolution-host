// src/rcto-diff.ts
// v2.3 line-level diff between two R-C-T-O bodies.
//
// Algorithm: classic LCS-based diff. For R-C-T-O sizes (a few hundred
// lines max) this is plenty fast and easy to read. We don't need a
// library for this.
//
// Output shape:
//   {
//     lines: Array<{ kind: "same" | "added" | "removed", text: string }>,
//     summary: { added: number, removed: number }
//   }
//
// Frontend renders the diff as colored lines.

export type DiffLineKind = "same" | "added" | "removed";
export interface DiffLine {
  kind: DiffLineKind;
  text: string;
}

export interface RctoDiff {
  lines: DiffLine[];
  summary: { added: number; removed: number };
}

/**
 * Compute line-level diff using LCS dynamic programming. Both inputs
 * are split on `\n`. Whitespace-only differences are preserved (don't
 * trim) so users see exactly what the model changed.
 */
export function diffRcto(before: string, after: string): RctoDiff {
  const a = before.split("\n");
  const b = after.split("\n");
  const m = a.length;
  const n = b.length;

  // Build LCS length table
  // lcs[i][j] = length of LCS of a[0..i) and b[0..j)
  const lcs: number[][] = Array.from({ length: m + 1 }, () =>
    new Array(n + 1).fill(0),
  );
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (a[i - 1] === b[j - 1]) {
        lcs[i][j] = lcs[i - 1][j - 1] + 1;
      } else {
        lcs[i][j] = Math.max(lcs[i - 1][j], lcs[i][j - 1]);
      }
    }
  }

  // Walk back to produce the edit script
  const lines: DiffLine[] = [];
  let i = m;
  let j = n;
  while (i > 0 && j > 0) {
    if (a[i - 1] === b[j - 1]) {
      lines.push({ kind: "same", text: a[i - 1] });
      i--;
      j--;
    } else if (lcs[i - 1][j] >= lcs[i][j - 1]) {
      lines.push({ kind: "removed", text: a[i - 1] });
      i--;
    } else {
      lines.push({ kind: "added", text: b[j - 1] });
      j--;
    }
  }
  while (i > 0) {
    lines.push({ kind: "removed", text: a[i - 1] });
    i--;
  }
  while (j > 0) {
    lines.push({ kind: "added", text: b[j - 1] });
    j--;
  }
  lines.reverse();

  let added = 0;
  let removed = 0;
  for (const l of lines) {
    if (l.kind === "added") added++;
    else if (l.kind === "removed") removed++;
  }

  return { lines, summary: { added, removed } };
}

/**
 * Pull just the R-C-T-O block (## 🎯 R · 角色 → ## ⚠️ 自检[清单])
 * from a reply, or null if not found. Mirrors src/prompt-library.ts
 * but kept inline here to avoid a cross-module dep on the lib file.
 */
export function extractRctoBody(text: string): string | null {
  const startRe = /^## 🎯 R · 角色\s*$/m;
  const endRe = /^## ⚠️ (?:自检|自检清单)\s*$/m;
  const startMatch = startRe.exec(text);
  if (!startMatch) return null;
  const tail = text.slice(startMatch.index + 1);
  const endMatch = endRe.exec(tail);
  if (!endMatch) return null;
  const endAbs = startMatch.index + 1 + endMatch.index + endMatch[0].length;
  return text.slice(startMatch.index, endAbs);
}
