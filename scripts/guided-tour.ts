// scripts/guided-tour.ts
// Walks the host through every interesting code path with annotated headers.
// Use: `npm run tour`
//
// Pre-req: a fresh `data/profile.json` (new_user=true, interaction_count=0).
//   See scripts/reset-profile.mjs.

import { initState, onUserMessage } from "../src/host.js";
import { saveProfile } from "../src/profile.js";

async function turn(
  state: Awaited<ReturnType<typeof initState>>,
  label: string,
  input: string,
) {
  console.log(`\n┌── [${label}]  user: "${input || "(empty)"}"`);
  const reply = await onUserMessage(state, input);
  // Indent the reply for readability
  const indented = reply
    .split("\n")
    .map((l) => "│   " + l)
    .join("\n");
  console.log(indented);
  console.log("└──");
}

async function main() {
  const state = initState();
  console.log("══════════════════════════════════════════════════════════════");
  console.log("  evolution-host · guided tour");
  console.log(
    `  start: new_user=${state.profile.new_user !== false}, mode=${state.profile.mode_grid}, count=${state.profile.interaction_count}`,
  );
  console.log("══════════════════════════════════════════════════════════════");

  // 1) Cold start
  await turn(
    state,
    "1/8 · 空消息 = 冷启动",
    "",
  );

  // 2) Inspect profile (system cmd)
  await turn(
    state,
    "2/8 · /profile 查看档案",
    "/profile",
  );

  // 3) 登录场景 — 新用户默认 A🟢，应返回"边问边学"5 个问题
  await turn(
    state,
    "3/8 · 默认模式（A🟢 询问×学习）— 登录场景",
    "帮我写个登录",
  );

  // 4) B🟡 显式直给（赶时间用，零教学）
  await turn(
    state,
    "4/8 · 显式 B🟡 — 爬虫场景",
    "B🟡 爬豆瓣",
  );

  // 5) A🟡 简短确认（≤2 问，不教学）
  await turn(
    state,
    "5/8 · 显式 A🟡 — 分页场景",
    "A🟡 帮我做分页",
  );

  // 6) "赶时间" 信号：应自动切到 B🟡
  await turn(
    state,
    "6/8 · '赶时间' 信号 → 自动 B🟡",
    "我赶时间，帮我做个登录",
  );

  // 7) "好" 单独输入 = 续接
  await turn(
    state,
    "7a/8 · 紧的'好' = 续接",
    "好",
  );

  // 7b) 含 '好' 的长句 = 落入正常逻辑
  await turn(
    state,
    "7b/8 · 含 '好' 的长句不被劫持",
    "好，那就这样做登录",
  );

  // 8) Final profile state
  await turn(
    state,
    "8/8 · /profile 看更新后的状态",
    "/profile",
  );

  // Persist & summary
  saveProfile(state.profile);
  console.log("\n══════════════════════════════════════════════════════════════");
  console.log(
    `  end:  interaction_count=${state.profile.interaction_count}, hurry=${state.profile.behavior_stats.hurry_signals}, mode=${state.profile.mode_grid}`,
  );
  console.log("══════════════════════════════════════════════════════════════\n");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
