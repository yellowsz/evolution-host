// scripts/reset-profile.cjs
// Wipes data/* to a known-fresh state. Use: `npm run reset`.

const fs = require("fs");
const path = require("path");

const DATA = "data";
fs.mkdirSync(DATA, { recursive: true });

const today = new Date().toISOString().slice(0, 10);
const fresh = {
  schema_version: 2,
  user_id_hash: "local",
  created_at: today,
  updated_at: today,
  skill: {},
  style: { verbosity: "balanced", lang: "auto", examples: "balanced", tone: "direct" },
  learning: { preference: "mixed", proactivity: "balanced" },
  blindspots: [],
  experience: [],
  project_lessons: [],
  locked_modules: [],
  milestones: [],
  interaction_count: 0,
  calibration_pending: false,
  new_user: true,
  mode_grid: "A🟢",
  behavior_stats: { hurry_signals: 0, engaged_answers: 0, accepted: 0, modified: 0, quiz_correct: 0 },
  optimization_log: [],
  pending_clarification: null,
};

fs.writeFileSync(path.join(DATA, "profile.json"), JSON.stringify(fresh, null, 2));
for (const f of ["interaction_log.jsonl", "candidates.jsonl", "experience.json", "project_lessons.json", "locked_modules.json"]) {
  const p = path.join(DATA, f);
  if (fs.existsSync(p)) fs.unlinkSync(p);
}
console.log(`[reset] profile.json → new_user=true, interaction_count=0; logs cleared`);
