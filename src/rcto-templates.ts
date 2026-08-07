// src/rcto-templates.ts
// Built-in R-C-T-O templates. Each template is a markdown file under
// `prompts/TEMPLATES/` with:
//   - First line: human-readable title
//   - Second line (>) : one-line description
//   - `## ⚙️ 变量` section listing `KEY: description` pairs
//   - Then the actual R-C-T-O skeleton with `{{KEY}}` placeholders
//
// At load time we parse each file into:
//   { id, title, description, variables: [{key, description}], body }
//
// The frontend shows a dropdown; picking a template opens a small
// variable-fill modal; the filled body lands in the textarea; user
// edits + sends.

import { readFileSync, readdirSync, existsSync } from "fs";
import { join } from "path";

export interface RctoTemplateVar {
  key: string;
  description: string;
  defaultValue?: string;
}

export interface RctoTemplate {
  /** slug derived from filename, e.g. "api-endpoint" */
  id: string;
  /** display title from line 1 of the file */
  title: string;
  /** one-line description from line 2 ("> ..." prefix) */
  description: string;
  /** variables to fill before sending */
  variables: RctoTemplateVar[];
  /** raw markdown body (post-`## ⚙️ 变量` section) with `{{KEY}}` placeholders */
  body: string;
}

const TEMPLATE_DIR = "prompts/TEMPLATES";

/** Parse a single template file into structured data. */
export function parseTemplate(id: string, raw: string): RctoTemplate | null {
  const lines = raw.split("\n");
  // First non-empty line = title
  const title = lines.find((l) => l.trim().length > 0)?.replace(/^#\s*/, "").trim() ?? id;
  // Second non-empty line starting with "> " = description
  const descLine = lines
    .slice(lines.indexOf(title) + 1)
    .find((l) => l.trim().startsWith(">"));
  const description = descLine ? descLine.replace(/^>\s*/, "").trim() : "";

  // Find the `## ⚙️ 变量` section. Use a permissive match — the gear
  // emoji is two code points (⚙ + variation-selector) and bracket
  // character classes trip over it.
  const varsIdx = lines.findIndex(
    (l) => /^##\s*[^\n]*变量\s*$/.test(l.trim()) || /^##\s*variables?\s*$/i.test(l.trim()),
  );
  const variables: RctoTemplateVar[] = [];
  let bodyStart = varsIdx >= 0 ? varsIdx + 1 : lines.length;
  if (varsIdx >= 0) {
    // Read `- KEY: description` lines until next `## `
    for (let i = varsIdx + 1; i < lines.length; i++) {
      const l = lines[i];
      if (/^##\s+/.test(l.trim())) {
        bodyStart = i;
        break;
      }
      const m = /^\s*-\s*([A-Z_][A-Z0-9_]*)\s*[:：]\s*(.+)$/.exec(l);
      if (m) {
        variables.push({ key: m[1], description: m[2].trim() });
      }
    }
  } else {
    // No vars section: body starts at the first `## ` after the
    // title+description (or end of file if none).
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (/^##\s+/.test(l.trim())) {
        bodyStart = i;
        break;
      }
    }
  }

  // Body = everything from bodyStart, with `{{KEY}}` placeholders intact
  const body = lines.slice(bodyStart).join("\n").trim();

  return { id, title, description, variables, body };
}

/** Load all built-in templates from disk. */
export function listTemplates(): RctoTemplate[] {
  if (!existsSync(TEMPLATE_DIR)) return [];
  const files = readdirSync(TEMPLATE_DIR).filter((f) => f.endsWith(".md"));
  const out: RctoTemplate[] = [];
  for (const f of files) {
    const id = f.replace(/\.md$/, "");
    try {
      const raw = readFileSync(join(TEMPLATE_DIR, f), "utf-8");
      const t = parseTemplate(id, raw);
      if (t) out.push(t);
    } catch {
      /* skip unreadable */
    }
  }
  return out;
}

/** Get a single template by id. */
export function getTemplate(id: string): RctoTemplate | null {
  const all = listTemplates();
  return all.find((t) => t.id === id) ?? null;
}

/**
 * Substitute `{{KEY}}` placeholders in `body` with values from
 * `vars`. Unknown keys are left as-is so the user can see & fill them
 * manually before sending.
 */
export function fillTemplate(
  body: string,
  vars: Record<string, string>,
): string {
  return body.replace(/\{\{([A-Z_][A-Z0-9_]*)\}\}/g, (_, key: string) => {
    const v = vars[key];
    return typeof v === "string" && v.length > 0 ? v : `{{${key}}}`;
  });
}
