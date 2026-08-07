// tests/renderer.test.ts
// Regression: CURRENT_DATE default must be re-evaluated every render, so
// long-running processes don't return a date that's stuck at module-load
// time. We mock Date.now to verify.

import { describe, it, expect, afterEach } from "vitest";
import { writeFileSync, mkdtempSync, rmSync, existsSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { renderPrompt } from "../src/renderer.js";

function makeTemplatePath(content: string): string {
  const dir = mkdtempSync(join(tmpdir(), "renderer-test-"));
  const path = join(dir, "tmpl.md");
  writeFileSync(path, content, "utf-8");
  return path;
}

describe("renderPrompt — CURRENT_DATE", () => {
  afterEach(() => {
    // mkdtempSync created a per-test directory we don't track separately;
    // the OS tmpdir cleans these periodically. Nothing explicit needed.
  });

  it("evaluates CURRENT_DATE per call (not frozen at module load)", () => {
    const path = makeTemplatePath("DATE={{CURRENT_DATE}}");

    // Force Date to return a fixed value first.
    const realDate = global.Date;
    const fake1 = new realDate("2026-01-01T00:00:00Z");
    const fake2 = new realDate("2026-12-31T00:00:00Z");
    let i = 0;
    const dates = [fake1, fake2];
    class MockDate extends realDate {
      constructor(...args: any[]) {
        if (args.length === 0) {
          super(dates[i++ % dates.length].getTime());
        } else {
          super(...(args as []));
        }
      }
      static now() {
        return dates[(i - 1) % dates.length].getTime();
      }
    }
    global.Date = MockDate as any;

    try {
      // Pass nothing for CURRENT_DATE so the default kicks in.
      const emptyVars: any = {
        USER_PROFILE: "",
        ACTIVE_EXPERIENCE: "",
        CURRENT_DATE: "",
        IMPATIENCE_COUNT: "",
        MODE: "normal",
      };
      const r1 = renderPrompt(path, emptyVars);
      const r2 = renderPrompt(path, emptyVars);
      // Both calls compute CURRENT_DATE dynamically. With two different
      // mocked Now values, the two outputs must differ.
      expect(r1).not.toBe(r2);
      expect(r1).toContain("2026-01-01");
      expect(r2).toContain("2026-12-31");
    } finally {
      global.Date = realDate;
    }
  });

  it("uses explicit CURRENT_DATE override when supplied", () => {
    const path = makeTemplatePath("DATE={{CURRENT_DATE}}");
    const vars: any = {
      USER_PROFILE: "null",
      ACTIVE_EXPERIENCE: "[]",
      CURRENT_DATE: "1999-12-31",
      IMPATIENCE_COUNT: "0",
      MODE: "normal",
    };
    expect(renderPrompt(path, vars)).toContain("1999-12-31");
  });

  it("falls back to dynamic default for missing CURRENT_DATE", () => {
    const path = makeTemplatePath("DATE={{CURRENT_DATE}}");
    const vars: any = {
      USER_PROFILE: "",
      ACTIVE_EXPERIENCE: "",
      CURRENT_DATE: undefined,
      IMPATIENCE_COUNT: "",
      MODE: "normal",
    };
    const out = renderPrompt(path, vars);
    expect(out).toMatch(/DATE=\d{4}-\d{2}-\d{2}/);
  });
});
