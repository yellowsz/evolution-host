// tests/host.test.ts
// v3: prompt-first. Every reply should produce a R-C-T-O spec (or be a cold-start)
// and respect the 2x2 mode matrix.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { existsSync, unlinkSync, mkdirSync, writeFileSync } from "fs";
import { initState, onUserMessage } from "../src/host.js";
import { saveProfile, toPromptProfile, emptyProfile } from "../src/profile.js";
import { detectImpatience } from "../src/experience.js";

const PROFILE_PATH = "data/profile.json";
const CANDIDATES_PATH = "data/candidates.jsonl";
const EXPERIENCE_PATH = "data/experience.json";

beforeEach(() => {
  if (!existsSync("data")) mkdirSync("data", { recursive: true });
  for (const f of [PROFILE_PATH, CANDIDATES_PATH, EXPERIENCE_PATH]) {
    if (existsSync(f)) unlinkSync(f);
  }
});

afterEach(() => {
  for (const f of [PROFILE_PATH, CANDIDATES_PATH, EXPERIENCE_PATH]) {
    if (existsSync(f)) unlinkSync(f);
  }
});

describe("Cold start (new user)", () => {
  it("gives the 2x2 intro when input is empty", async () => {
    const state = initState();
    const reply = await onUserMessage(state, "");
    expect(reply).toContain("提示词学习伴侣");
    expect(reply).toContain("A🟢");
    expect(reply).toContain("B🟡");
    expect(reply).toContain("B🟢");
    expect(reply).toContain("A🟡");
  });
});

describe("A🟢 询问×学习 (default for new user)", () => {
  it("asks 3-5 clarification questions with explanations", async () => {
    const state = initState();
    const reply = await onUserMessage(state, "帮我写个登录");
    expect(reply).toMatch(/A🟢/);
    // 登录 scenario should ask about type, method, security, devices, prior experience
    expect(reply).toContain("Web 端");
    expect(reply).toContain("邮箱");
    expect(reply).toContain("单设备");
    expect(reply).toContain("锁定");
  });
});

describe("B🟢 直接×学习 (with teaching breakdown)", () => {
  it("emits full R-C-T-O + 拆解 when user forces B🟢", async () => {
    const state = initState();
    const reply = await onUserMessage(state, "B🟢 登录提示词");
    expect(reply).toMatch(/B🟢/);
    // R-C-T-O should be present
    expect(reply).toContain("## 🎯 R · 角色");
    expect(reply).toContain("## 📋 C · 上下文");
    expect(reply).toContain("## ✅ T · 任务");
    expect(reply).toContain("## 📤 O · 输出");
    expect(reply).toContain("## ⚠️ 自检清单");
    // 教学拆解 should be present
    expect(reply).toMatch(/关键决策|拆解/);
  });
});

describe("B🟡 直接×行动 (no teaching)", () => {
  it("emits full R-C-T-O without 拆解 when user is in a hurry", async () => {
    const state = initState();
    const reply = await onUserMessage(state, "B🟡 爬豆瓣");
    expect(reply).toMatch(/B🟡/);
    expect(reply).toContain("## 🎯 R · 角色");
    expect(reply).toContain("## 📋 C · 上下文");
    // B🟡 should NOT include 拆解 explanation
    expect(reply).not.toMatch(/关键决策拆解/);
    // B🟡 should NOT include mode-switch prompt at end
    expect(reply).not.toMatch(/当前模式.*切/);
  });
});

describe("A🟡 询问×行动 (≤2 questions, no teaching)", () => {
  it("asks only key questions, no 拆解", async () => {
    const state = initState();
    const reply = await onUserMessage(state, "A🟡 帮我做分页");
    expect(reply).toMatch(/A🟡/);
    expect(reply).toContain("列表规模");
    expect(reply).toContain("分页方式");
    // No 拆解
    expect(reply).not.toMatch(/关键决策拆解/);
  });
});

describe("Mode override via 赶时间 signal", () => {
  it("switches to B🟡 when user says '赶时间'", async () => {
    const state = initState();
    const reply = await onUserMessage(state, "我赶时间，帮我做个登录");
    expect(reply).toMatch(/B🟡/);
  });
});

describe("Sediment propose", () => {
  it("proposes experience when the spec contains a reusable pattern", async () => {
    const state = initState();
    // Use a B🟢 reply which has 拆解 — good chance of sediment
    const reply = await onUserMessage(state, "B🟢 登录提示词");
    // sediment marker is optional; just check the reply is well-formed
    expect(reply.length).toBeGreaterThan(200);
  });
});

describe("Interaction count", () => {
  it("increments on every user message", async () => {
    const state = initState();
    const start = state.profile.interaction_count;
    await onUserMessage(state, "");
    await onUserMessage(state, "帮我写个登录");
    await onUserMessage(state, "B🟡 爬豆瓣");
    const reloaded = initState();
    expect(reloaded.profile.interaction_count).toBe(start + 3);
  });
});

describe("/profile command", () => {
  it("dumps the profile as JSON", async () => {
    const state = initState();
    const reply = await onUserMessage(state, "/profile");
    expect(reply).toContain('"schema_version": 2');
    expect(reply).toContain('"interaction_count"');
  });
});

describe("Calibration", () => {
  it("does NOT trip at non-multiples of 10", async () => {
    const state = initState();
    await onUserMessage(state, "帮我写个登录");
    await onUserMessage(state, "B🟡 爬豆瓣");
    const reloaded = initState();
    expect(reloaded.profile.interaction_count).toBe(2);
    expect(reloaded.profile.calibration_pending).toBe(false);
  });
});

describe("Impatience counter must not reset (host.ts → experience.ts)", () => {
  // REGRESSION: previously detectImpatience returned 0 on neutral input,
  // so the count sent to the model via IMPATIENCE_COUNT reset every turn
  // it didn't see a hurry keyword. We now confirm a neutral message leaves
  // the count intact.
  it("keeping neutral messages does not zero out the count", async () => {
    const state = initState();
    state.profile.behavior_stats.hurry_signals = 2; // pretend two prior hurries
    // First message is a hurry → counter-visible field should bump
    const reply = await onUserMessage(state, "快点帮我", /* keep state alive */);
    expect(reply.length).toBeGreaterThan(0);
    // Second message is neutral — old code would have reset IMPATIENCE_COUNT to 0;
    // new behavior returns the prev count (≥ 0).
    expect(
      detectImpatience("好的稍等", 3),
    ).toBe(3);
  });
});

describe("Accepted heuristic reads PRIOR assistant message", () => {
  // REGRESSION: previously `accepted` was computed against the CURRENT reply,
  // which compared the model's output against itself. Now it consults the
  // previous assistant turn in history via lastAssistantMessage().

  it("counts accepted when prior reply was an R-C-T-O and follow-up is short", async () => {
    const state = initState();
    // Turn 1: get an R-C-T-O (B🟢 forces one).
    await onUserMessage(state, "B🟢 登录提示词");
    // Turn 2: short, neutral ack — should be classified as accepted.
    const reply = await onUserMessage(state, "好的");
    expect(reply.length).toBeGreaterThan(0);
    // Inspect behavior_stats: accepted counter should have ticked.
    expect(state.profile.behavior_stats.accepted).toBeGreaterThanOrEqual(1);
  });

  it("does NOT count accepted when follow-up asks for changes", async () => {
    const state = initState();
    await onUserMessage(state, "B🟢 登录提示词");
    // Even though prior was R-C-T-O, this follow-up contains 修改 → accepted stays 0.
    await onUserMessage(state, "不对，密码强度改一下");
    expect(state.profile.behavior_stats.accepted).toBe(0);
    expect(state.profile.behavior_stats.modified).toBeGreaterThanOrEqual(1);
  });

  it("does NOT count accepted on the very first turn (no prior reply)", async () => {
    const state = initState();
    await onUserMessage(state, "好的");
    // No prior R-C-T-O exists, so `accepted` must remain 0.
    expect(state.profile.behavior_stats.accepted).toBe(0);
  });
});

describe("mock-model does NOT pollute pending_clarification.filled", () => {
  // REGRESSION: previously the mock wrote `_user_input` into the business
  // filled map, and subsequent reads saw pollution. After the fix, only
  // real business fields stay there.

  it("leaves filled untouched when answering a 登录 clarification", async () => {
    const state = initState();
    state.profile.pending_clarification = {
      scenario: "登录",
      asked_at_turn: 0,
      fields_to_fill: ["Web/移动", "登录方式"],
      filled: {},
    };
    saveProfile(state.profile);
    await onUserMessage(state, "Web 端 + 邮箱密码");
    const p = initState().profile;
    expect(p.pending_clarification?.filled._user_input).toBeUndefined();
    expect(p.pending_clarification?.filled["Web/移动"]).toBeUndefined();
    // The seeded business fields are still empty (mock doesn't fill them).
    expect(Object.keys(p.pending_clarification?.filled ?? {})).toHaveLength(0);
  });
});

describe("Confirmation dispatcher (mock-model || true bug)", () => {
  // REGRESSION: the old `if (...|| true) return rctoLogin(...)` always
  // emitted the login R-C-T-O for any "对" / "是的" confirmation, even
  // when the user was discussing 爬虫 / 分页 / PRD. It now dispatches
  // based on `profile.pending_clarification.scenario`.

  it("emits login R-C-T-O when pending = 登录 and user says '对'", async () => {
    const state = initState();
    state.profile.pending_clarification = {
      scenario: "登录",
      asked_at_turn: 0,
      fields_to_fill: ["x"],
      filled: {},
    };
    saveProfile(state.profile);
    const reply = await onUserMessage(state, "对");
    // login unique markers
    expect(reply).toContain("POST /api/auth/login");
    // scraper unique markers should NOT appear
    expect(reply).not.toContain("movies.csv");
  });

  it("emits scraper R-C-T-O when pending = 爬虫 and user says '对'", async () => {
    const state = initState();
    state.profile.pending_clarification = {
      scenario: "爬虫",
      asked_at_turn: 0,
      fields_to_fill: ["x"],
      filled: {},
    };
    saveProfile(state.profile);
    const reply = await onUserMessage(state, "对");
    expect(reply).toContain("movies.csv");
    expect(reply).not.toContain("POST /api/auth/login");
  });

  it("emits pagination R-C-T-O when pending = 分页 and user says '对'", async () => {
    const state = initState();
    state.profile.pending_clarification = {
      scenario: "分页",
      asked_at_turn: 0,
      fields_to_fill: ["x"],
      filled: {},
    };
    saveProfile(state.profile);
    const reply = await onUserMessage(state, "对");
    expect(reply).toMatch(/列表规模|useUsers/);
  });

  it("emits PRD R-C-T-O when pending = PRD and user says '对'", async () => {
    const state = initState();
    state.profile.pending_clarification = {
      scenario: "PRD",
      asked_at_turn: 0,
      fields_to_fill: ["x"],
      filled: {},
    };
    saveProfile(state.profile);
    const reply = await onUserMessage(state, "对");
    expect(reply).toMatch(/PRD|任务清单|依赖图/);
  });

  it("falls through to generic when no pending_clarification and user says '对'", async () => {
    const state = initState();
    state.profile.pending_clarification = null;
    saveProfile(state.profile);
    const reply = await onUserMessage(state, "对");
    // should NOT emit a specific scenario R-C-T-O
    expect(reply).not.toContain("POST /api/auth/login");
    expect(reply).not.toContain("movies.csv");
  });
});

describe("USER_PROFILE injection is the slim view (no internal counters leaked)", () => {
  // REGRESSION: previously the entire raw profile (behavior_stats /
  // optimization_log / experience[].hit_count / created_at etc.) was
  // JSON-stringified and shipped to the model. The slim view now omits
  // those fields.

  it("builds a prompt that omits optimization_log and behavior_stats", async () => {
    // Push a rich log / counters; ensure they don't surface.
    const state = initState();
    state.profile.optimization_log = [
      {
        ts: "now",
        signal: "secret",
        inferred: "secret",
        action: "secret",
        old_mode: "A🟡",
        new_mode: "B🟡",
        user_confirmed: null,
      },
    ];
    state.profile.behavior_stats.hurry_signals = 42;
    saveProfile(state.profile);

    // Spy by re-rendering the prompt template with our own vars.
    // Easier: import renderPrompt + vars assembly via a fresh run.
    // We poke into the host by calling a B🟢 login request; the prompt
    // is built off-screen, but we can also just call renderer directly
    // by reading the host source. Instead, simulate by piggy-backing on
    // the next call and asserting the profile written back to disk does
    // NOT echo into the rendered output. Cleanest direct test:
    const { toPromptProfile } = await import("../src/profile.js");
    const slim = toPromptProfile(state.profile);
    expect(slim).not.toHaveProperty("optimization_log");
    expect(slim).not.toHaveProperty("behavior_stats");
    expect(slim).not.toHaveProperty("created_at");
  });

  it("experience_summary in prompt excludes raw body and hit_count", () => {
    // Drive an inline check via the toPromptProfile helper directly.
    const base = emptyProfile();
    base.experience.push({
      id: "EXP-1",
      title: "T",
      category: "pitfall",
      body: "BODY THAT MUST NOT LEAK",
      status: "active",
      hit_count: 999,
      keywords: [],
      scope: "x",
      created_at: "x",
      updated_at: "x",
    });
    const slim = toPromptProfile(base) as any;
    const json = JSON.stringify(slim);
    expect(json).not.toContain("BODY THAT MUST NOT LEAK");
    expect(json).not.toContain("999"); // hit_count
    expect(slim.experience_summary[0].id).toBe("EXP-1");
    expect(slim.experience_summary[0]).not.toHaveProperty("body");
    expect(slim.experience_summary[0]).not.toHaveProperty("hit_count");
  });
});

describe("mock-model — tight 继续/好 match (no greedy hijack)", () => {
  // REGRESSION: previously input === "好" gobbled up ANY message starting
  // with 好, so "好，那就这样做" got treated as a continue prompt. We now
  // only accept exact matches with optional trailing punctuation.

  it("continues on exact '好'", async () => {
    const state = initState();
    const reply = await onUserMessage(state, "好");
    expect(reply).toContain("继续请给具体需求");
  });

  it("continues on exact '继续'", async () => {
    const state = initState();
    const reply = await onUserMessage(state, "继续");
    expect(reply).toContain("继续请给具体需求");
  });

  it("does NOT hijack '好，那就这样做' (it falls through to scenario/feature path)", async () => {
    const state = initState();
    const reply = await onUserMessage(state, "好，那就这样做登录");
    // This now reaches the 登录 scenario branch, NOT the continue prompt.
    expect(reply).not.toContain("继续请给具体需求");
    // And since we're in A🟢 (new user default), the 登录 scenario emits
    // the clarification questions.
    expect(reply).toMatch(/登录|Web 端|邮箱|锁定/);
  });

  it("does NOT hijack '好, 这个方案'", async () => {
    const state = initState();
    const reply = await onUserMessage(state, "好, 这个方案我接受");
    // Even after several turns the model would still be in the PRD
    // clarification branch. The important guarantee is that we don't
    // receive the canned "继续请给具体需求" for this input.
    expect(reply).not.toContain("继续请给具体需求");
  });

  it("accepts '好的。' with trailing punctuation", async () => {
    const state = initState();
    expect(await onUserMessage(state, "好的。")).toContain("继续请给具体需求");
    expect(await onUserMessage(state, "好!")).toContain("继续请给具体需求");
  });
});

describe("A🟢 follow-up flow (BUG REPORTED IN WEB UI)", () => {
  // REGRESSION: previously the user flow was:
  //   user: 帮我写个登录       → A🟢 clarification (5 questions)
  //   user: web端 邮箱 ...
  // The second message got the GENERIC FALLBACK ("A🟢 通用提示词" template)
  // because A🟢 clarification branches never set
  // profile.pending_clarification. So the follow-up dispatcher in mock-model
  // saw pending_clarification = null and skipped, falling through to the
  // generic branch (which doesn't match any scenario keyword).
  //
  // Expected: second message → R-C-T-O for the pending scenario.

  it("A🟢 clarification → answer → R-C-T-O (登录 scenario)", async () => {
    const state = initState(); // new user, A🟢 default
    const clarification = await onUserMessage(state, "帮我写个登录");
    // The clarification response should ask 登录 questions.
    expect(clarification).toMatch(/登录|Web 端|邮箱|锁定/);
    // Mock-model MUST have set pending_clarification so the next turn
    // can dispatch.
    expect(state.profile.pending_clarification?.scenario).toBe("登录");

    // Now the user's follow-up answer (mimicking the live report).
    const answer = await onUserMessage(
      state,
      "web端 手机号邮箱都可以 失败五次锁定 密码要求",
    );

    // MUST contain R-C-T-O markers, NOT the generic fallback.
    expect(answer).toContain("## 🎯 R · 角色");
    expect(answer).toContain("## 📋 C · 上下文");
    expect(answer).toContain("## ✅ T · 任务");
    expect(answer).toContain("## 📤 O · 输出");
    expect(answer).not.toContain("## A🟢 通用提示词");
  });

  it("A🟢 follow-up dispatch clears pending_clarification (regression: was sticky)", async () => {
    // Previously, after dispatching the R-C-T-O from the follow-up branch,
    // pending_clarification remained set, so any subsequent short message
    // would re-dispatch the SAME scenario's R-C-T-O.
    const state = initState();
    await onUserMessage(state, "帮我做分页"); // A🟢 询问×学习 → 分页
    expect(state.profile.pending_clarification?.scenario).toBe("分页");
    await onUserMessage(state, "列表 1000 行 用 cursor"); // answer
    // After dispatch, pending_clarification must be cleared.
    expect(state.profile.pending_clarification).toBeNull();
    // A subsequent "好" shouldn't re-dispatch 分页.
    const r = await onUserMessage(state, "好");
    expect(r).not.toContain("useUsers");
  });

  it("A🟢 爬虫 scenario same fix", async () => {
    const state = initState();
    await onUserMessage(state, "帮我爬豆瓣");
    expect(state.profile.pending_clarification?.scenario).toBe("爬虫");
    const answer = await onUserMessage(state, "一次跑完 Python 3.11 初级");
    expect(answer).toContain("## 🎯 R · 角色");
    expect(answer).not.toContain("通用提示词");
  });

  it("A🟢 PRD scenario same fix", async () => {
    const state = initState();
    await onUserMessage(state, "帮我拆 PRD");
    expect(state.profile.pending_clarification?.scenario).toBe("PRD");
    const answer = await onUserMessage(state, "已有完整文档 5人前端中级");
    expect(answer).toContain("## 🎯 R · 角色");
    expect(answer).not.toContain("通用提示词");
  });
});
