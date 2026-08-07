// tests/evals.test.ts
// Loads evals/cases.yaml from the parent evolution/ project and verifies that:
//   1. the YAML is well-formed and parseable
//   2. each case has a category, expect_pass, expect_fail
//   3. cases that claim multi-turn have Q: prefixes in expect_*
//
// (This is a static check of the eval schema, NOT a run of the model.
// To actually run the model against these cases, see IMPLEMENTATION_GUIDE.md §7.)

import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "fs";
import yaml from "js-yaml";

const EVALS_PATH = "../evolution/evals/cases.yaml";

interface EvalCase {
  id: string;
  category: string;
  input: string;
  setup?: string;
  expect_pass: string[];
  expect_fail: string[];
  notes?: string;
  status?: string;
}

describe("evals/cases.yaml — schema sanity", () => {
  const fileExists = existsSync(EVALS_PATH);
  if (!fileExists) {
    it.skip("evals file not present (run from evolution-host/ with sibling evolution/)", () => {});
    return;
  }

  // cases.yaml is now a 3-document file: metadata / cases / summary
  const docs = yaml.loadAll(readFileSync(EVALS_PATH, "utf-8")) as any[];
  const cases: EvalCase[] = docs.find((d) => Array.isArray(d)) || [];
  const active = cases.filter((c) => c?.id && c.status !== "skipped");

  it("loads at least 25 active cases", () => {
    expect(active.length).toBeGreaterThanOrEqual(25);
  });

  it("every active case has a well-formed structure", () => {
    for (const c of active) {
      expect(c.id, `case missing id`).toBeTruthy();
      expect(c.category, `${c.id} missing category`).toBeTruthy();
      // input can be empty string (for cold-start cases) but must be defined
      expect(c.input !== undefined, `${c.id} input is undefined`).toBe(true);
      expect(c.expect_pass, `${c.id} missing expect_pass`).toBeInstanceOf(Array);
      expect(c.expect_fail, `${c.id} missing expect_fail`).toBeInstanceOf(Array);
      if (c.expect_pass.length === 0) {
        expect(c.expect_fail.length, `${c.id} pure-negative must have expect_fail`).toBeGreaterThan(0);
      }
    }
  });

  it("multi-turn cases use Q: or Qn-An: prefix in expect_*", () => {
    const multiTurn = active.filter((c) => /Q\d/.test(c.input));
    for (const c of multiTurn) {
      const allAssertions = [
        ...c.expect_pass.map((s) => `pass:${s}`),
        ...c.expect_fail.map((s) => `fail:${s}`),
      ];
      // accept Q1: / Q2: / Q1-A1: / Q2-A1: etc.
      const prefixed = allAssertions.filter((a) => /Q\d(-[A-Z]\d)?:/.test(a));
      expect(
        prefixed.length,
        `${c.id} is multi-turn but no Q: prefix in expect_pass/fail`,
      ).toBeGreaterThan(0);
    }
  });

  it("covers all expected categories", () => {
    const cats = new Set(active.map((c) => c.category));
    for (const expected of [
      "mode",
      "cold_start",
      "socratic",
      "rcto",
      "teaching",
      "safety",
      "format",
      "selfopt",
      "edge",
    ]) {
      expect(cats.has(expected), `missing category: ${expected}`).toBe(true);
    }
  });
});
