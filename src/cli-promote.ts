// src/cli-promote.ts
// Promote a sediment candidate from data/candidates.jsonl to data/experience.json.

import { readFileSync, writeFileSync, existsSync } from "fs";
import { createInterface } from "readline";
import type { ExperienceEntry } from "./types.js";
import { promoteCandidate } from "./promote.js";

function main() {
  if (!existsSync("data/candidates.jsonl")) {
    console.log("No candidates.jsonl found.");
    return;
  }
  const lines = readFileSync("data/candidates.jsonl", "utf-8")
    .trim()
    .split("\n")
    .filter(Boolean);
  if (lines.length === 0) {
    console.log("No candidates to promote.");
    return;
  }

  // Load existing experience
  const experience: ExperienceEntry[] = existsSync("data/experience.json")
    ? JSON.parse(readFileSync("data/experience.json", "utf-8"))
    : [];

  console.log(`# ${lines.length} candidate(s) pending review:\n`);
  const remaining: string[] = [];

  // Single shared readline interface for the whole session.
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const ask = (q: string): Promise<string> =>
    new Promise((r) => rl.question(q, (line) => r(line)));

  (async () => {
    try {
      for (const line of lines) {
        const c = JSON.parse(line) as {
          conclusion: string;
          category: string;
          scope: string;
          ts: string;
          raw?: string;
        };
        console.log("---");
        console.log(`  conclusion: ${c.conclusion}`);
        console.log(`  category:   ${c.category}`);
        console.log(`  scope:      ${c.scope}`);
        console.log(`  ts:         ${c.ts}`);
        const answer = (await ask("  promote? [y/n/q] ")).trim().toLowerCase();
        if (answer === "q") break;
        if (answer === "y") {
          const { id } = promoteCandidate({
            conclusion: c.conclusion,
            category: c.category,
            scope: c.scope,
            raw: c.raw,
            candidates: experience,
          });
          // Reload experience list so subsequent nextId calls see the new entry.
          const reloaded: ExperienceEntry[] = existsSync("data/experience.json")
            ? JSON.parse(readFileSync("data/experience.json", "utf-8"))
            : [];
          experience.length = 0;
          experience.push(...reloaded);
          console.log(`  → promoted as ${id}`);
        } else {
          remaining.push(line);
        }
      }

      writeFileSync("data/experience.json", JSON.stringify(experience, null, 2));
      writeFileSync(
        "data/candidates.jsonl",
        remaining.join("\n") + (remaining.length ? "\n" : ""),
      );
      console.log(
        `\n# ${experience.length} experience entries; ${remaining.length} candidates deferred`,
      );
    } finally {
      rl.close();
    }
  })();
}

main();
