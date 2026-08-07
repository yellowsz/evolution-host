// src/demo.ts — v3
// Shows all 4 modes (A🟢 A🟡 B🟢 B🟡) and the new user + self-optimization flow.

import { initState, onUserMessage } from "./host.js";

async function main() {
  const state = initState();
  console.log(`# v3 demo: profile.new_user = ${state.profile.new_user !== false}\n`);

  const turns = [
    {
      name: "新用户冷启动 (auto A🟢)",
      input: "", // empty → triggers cold start
    },
    {
      name: "A🟢 询问×学习 (登录场景)",
      input: "帮我写个登录",
    },
    {
      name: "B🟢 直接×学习 (登录场景, 有教学拆解)",
      input: "B🟢 登录提示词",
    },
    {
      name: "B🟡 直接×行动 (爬虫场景)",
      input: "B🟡 爬豆瓣",
    },
    {
      name: "A🟡 询问×行动 (分页场景, 标记为非新用户)",
      input: "A🟡 帮我做分页",
    },
    {
      name: "/profile",
      input: "/profile",
    },
  ];

  for (const t of turns) {
    console.log(`\n=== ${t.name} ===`);
    console.log(`USER: ${t.input || "(empty)"}`);
    const reply = await onUserMessage(state, t.input);
    console.log(`\nASSISTANT:\n${reply}`);
  }

  console.log(`\n# final: interaction_count = ${state.profile.interaction_count}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
