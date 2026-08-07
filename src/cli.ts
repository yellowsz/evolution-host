// src/cli.ts
// REPL entry. Use `npx tsx src/cli.ts` to start a session.

import { initState, onUserMessage, onUserResponseToCalibration } from "./host.js";
import { createInterface } from "readline";

async function main() {
  const state = initState();
  const rl = createInterface({ input: process.stdin, output: process.stdout });

  console.log("evolution-host · REPL (Ctrl+C to exit)");
  console.log(`profile.interaction_count = ${state.profile.interaction_count}`);
  console.log(`profile.calibration_pending = ${state.profile.calibration_pending}`);
  console.log();

  const prompt = (q: string) => new Promise<string>((r) => rl.question(q, r));

  while (true) {
    const line = await prompt("> ");
    if (line === "") continue;
    if (line === "/exit" || line === "/quit") break;
    if (line === "/profile") {
      console.log(JSON.stringify(state.profile, null, 2));
      continue;
    }
    if (line === "/calibrate-done") {
      onUserResponseToCalibration(state);
      console.log("(calibration reset)");
      continue;
    }

    const reply = await onUserMessage(state, line);
    console.log();
    console.log(reply);
    console.log();
  }
  rl.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
