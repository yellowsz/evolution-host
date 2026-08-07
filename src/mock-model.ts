// src/mock-model.ts — v3
// Prompt-first mock. Every reply ends in an R-C-T-O spec.
// 4 modes: A🟢 A🟡 B🟢 B🟡

// Force this file to be parsed as a module by esbuild (it's quirky about files with only an `export async function`)
import { existsSync } from "fs";
import {
  HURRY_REGEX,
  LEARN_REGEX,
  SCENARIO_PATTERNS,
  detectScenario,
} from "./keywords.js";

interface ProfileLike {
  new_user?: boolean;
  mode_grid?: string;
  optimization_log?: any[];
  [k: string]: any;
}

interface Vars {
  USER_PROFILE?: string;
  MODE_GRID?: string;
  [k: string]: any;
}

// ─── mode detection ──────────────────────────────────────────

function detectMode(userInput: string, profile: ProfileLike, vars: Vars): string {
  const lower = userInput.toLowerCase();
  const forcedMode = vars.MODE_GRID || profile.mode_grid;

  // explicit mode prefix: "A🟢 xxx" / "B🟡 xxx" — overrides everything
  const explicitMatch = userInput.match(/^([AB][🟢🟡])\s/u);
  if (explicitMatch) return explicitMatch[1];

  // explicit override signals — single source: src/keywords.ts
  if (HURRY_REGEX.test(lower)) return "B🟡";
  if (LEARN_REGEX.test(lower)) return "A🟢";
  if (/(直接给.*教|直接给.*讲|给我.*解释)/.test(lower)) return "B🟢";
  if (/(简单问|简短问|快速问)/.test(lower)) return "A🟡";

  // default: new user → A🟢; old user → A🟡
  if (forcedMode) return forcedMode;
  if (profile.new_user !== false) return "A🟢";
  return "A🟡";
}

function modeEnding(mode: string): string {
  if (mode === "B🟡") return ""; // B🟡 不附切模式提示
  const other = mode === "A🟢" ? "B🟢" : mode === "A🟡" ? "B🟡" : "A🟢";
  return `\n\n> 当前模式：${mode}。要切到 ${other}？回「切」或直接说要哪种。`;
}

/**
 * Mark the profile as having an open clarification for the given scenario.
 * Called by the A🟢 (询问×学习) branches before emitting their question set,
 * so the user's next short answer can be detected as a follow-up and
 * dispatched to the matching R-C-T-O.
 *
 * Bug that this fixes (reported in live web UI):
 *   user: 帮我写个登录       → A🟢 clarification (no state set)
 *   user: web端 邮箱...      → generic fallback (BUG)
 * With pending_clarification written here, the second turn reaches the
 * follow-up dispatcher in this file and emits the proper R-C-T-O.
 */
function setPendingClarification(
  profile: ProfileLike,
  scenario: string,
): void {
  profile.pending_clarification = {
    scenario,
    asked_at_turn: profile.interaction_count ?? 0,
    fields_to_fill: [],
    filled: {},
  };
}

// ─── template helpers ────────────────────────────────────────

const RCTO_TEMPLATE = `## 🎯 R · 角色
你是一位 <具体角色>，擅长 <具体能力>。
> 为什么是这个角色：<一句话解释>

## 📋 C · 上下文
- 任务背景：<...>
- 技术栈：<...>
- 规模/性能：<...>
- 约束：<...>
- 目标用户水平：<...>
- 已知/假设：<...>

## ✅ T · 任务
<动词开头的单一指令>
1. <子步骤 1>
2. <子步骤 2>
3. <子步骤 3>

## 📤 O · 输出
- 格式：<Markdown / JSON / 纯文本>
- 长度：<数字 + 单位>
- 必含字段：<列出>
- 验收标准：<可测试的 3-5 条>
- 降级行为：<信息不足时怎么表现>

## ⚠️ 自检清单
- [ ] 角色匹配专业领域？
- [ ] 上下文覆盖所有硬约束？
- [ ] 任务指令无歧义？
- [ ] 输出格式可被下游消费？
- [ ] 含"信息不足时怎么办"？
`;

// ─── per-scenario RCTO generators ────────────────────────────

function rctoLogin(clarity: "vague" | "medium" | "precise"): string {
  if (clarity === "vague") return ""; // shouldn't reach here
  return `## 🎯 R · 角色
你是一位后端工程师，擅长 Web 鉴权与用户系统设计。
> 为什么是这个角色：登录是后端边界工作，含安全考量，泛化"编程助手"会忽略这些。

## 📋 C · 上下文
- 任务背景：Web 应用用户登录
- 技术栈：Node.js + Express + PostgreSQL
- 规模/性能：日活 < 1 万
- 约束：
  - 邮箱 + 密码（无第三方）
  - 单设备登录
  - 失败 5 次锁 15 分钟
- 目标用户水平：中级
- 已知/假设：用户已注册，密码 bcrypt 存储

## ✅ T · 任务
实现 POST /api/auth/login 接口，含速率限制、账户锁定、JWT 颁发。

1. 校验请求体（email 格式、password 非空）
2. 查用户记录，bcrypt 比对密码
3. 校验锁定状态（失败次数 + 时间窗）
4. 颁发 JWT（含 user_id、role、exp）
5. 记录登录成功/失败到 audit_log

## 📤 O · 输出
- 格式：TypeScript 模块（路由 + service + middleware）
- 长度：≤ 300 行
- 必含字段：access_token、expires_in、user_id
- 验收标准：
  - 错误密码 5 次后第 6 次返回 423 Locked
  - 正确密码返回 200 + JWT
  - 锁定 15 分钟后自动解除
- 降级行为：DB 不可达时返回 503，不抛 500

## ⚠️ 自检清单
- [x] 角色匹配（后端工程师，非泛化）
- [x] 上下文含技术栈/规模/安全约束
- [x] 任务无歧义（单一接口、5 子步骤）
- [x] 输出格式可被前端消费
- [x] 含降级行为`;
}

function rctoPagination(): string {
  return `## 🎯 R · 角色
你是一位 React 高级工程师，擅长 hooks 与列表性能优化。

## 📋 C · 上下文
- 技术栈：React 18 + TypeScript + react-query
- 性能：列表 ≤ 1000 行，滚动 60fps
- 团队：中级
- 已知/假设：服务端支持 cursor 分页

## ✅ T · 任务
实现一个支持分页、搜索、排序的用户列表组件。

## 📤 O · 输出
- 格式：函数组件 + hook
- 必含：useUsers(filters)、URL 同步分页、加载/空/错误三态
- 验收：1000 行滚动 60fps；URL 可分享
- 降级：网络错误时显示重试按钮，不丢用户已输入的搜索词

## ⚠️ 自检
- [x] 单组件 < 200 行
- [x] 包含三态
- [x] URL 同步`;
}

function rctoScraper(): string {
  return `## 🎯 R · 角色
你是一位数据工程师，擅长 Python 爬虫与数据清洗。
> 为什么是这个角色：爬虫涉及反爬、限速、容错，泛化助手容易写出"礼貌但脆弱"的代码。

## 📋 C · 上下文
- 任务背景：抓取豆瓣电影 Top 250
- 技术栈：Python 3.11 + requests + BeautifulSoup
- 规模/性能：250 行，单次跑完
- 约束：
  - 加 1-2s 间隔
  - 不绕过验证码
  - 输出 CSV
- 目标用户水平：初级

## ✅ T · 任务
写一个抓取脚本，把 Top 250 存为 movies.csv。

1. 遍历 10 页（每页 25）
2. 解析每行：rank、title、rating、quote
3. 礼貌延迟
4. 写入 CSV（UTF-8）

## 📤 O · 输出
- 格式：单文件 .py
- 必含：完整可运行代码 + 验证步骤
- 验收：跑完生成 movies.csv，250 行，rank 1-250
- 降级：UA 被封时给出"换真实 UA"的提示

## ⚠️ 自检
- [x] 不绕过 robots
- [x] 必含延迟
- [x] 输出有验证`;
}

function rctoPRD(): string {
  return `## 🎯 R · 角色
你是一位资深产品经理，擅长 PRD 拆解为可执行开发任务。

## 📋 C · 上下文
- 输入：产品 PRD（Markdown，含用户故事 + 验收标准）
- 团队：5 人前端，技术水平中级
- 约束：单任务 0.5–3 天；按"用户可见功能"切分；显式标注依赖

## ✅ T · 任务
把 PRD 拆为可独立认领的开发任务清单。

1. 识别 3–7 个核心用户场景
2. 每个场景拆 1–N 个任务（每任务可独立认领）
3. 输出依赖图
4. 标注风险任务
5. 信息不足时**列出缺失项并停止**，不要猜

## 📤 O · 输出
- 格式：Markdown
- 必含：任务列表、依赖图、风险标注
- 验收：每条任务可被任意前端直接拿走
- 降级：PRD 缺失时输出"待澄清"清单，不补全

## ⚠️ 自检
- [x] 角色匹配（产品 PM，非泛化）
- [x] 任务粒度明确
- [x] 含降级行为`;
}

// ─── clarification questions per scenario ─────────────────────

function clarifyLogin(): string {
  return `我先问几个问题（每个问题都解释为什么问）：

1. **你说的"登录"是哪种？**（Web 端 / 移动端 / API 鉴权）
   > 三种生成的提示词完全不同——Web 端要管 cookie，移动端要管 token 持久化，API 鉴权要管跨域。先确认省得返工。

2. **用什么方式登录？**（手机号 / 邮箱 / 第三方 OAuth）
   > 影响要不要对接第三方。邮箱最简单，手机号要短信网关，OAuth 要申请 app_id。

3. **失败几次锁定？密码强度有要求？**
   > 涉及安全模块写不写。生产环境一般 5 次锁 15 分钟，但你说个数字我好写提示词。

4. **单设备还是多设备登录？**
   > 决定 token 策略——单设备要踢下线逻辑，多设备要 refresh token。

5. **你之前有没有写过类似功能？**（找盲点）
   > 如果你做过，我就假设你懂 bcrypt / JWT；如果你没做过，我会在生成的提示词里加上"先用 bcrypt 存密码"这种前置知识。`;
}

function clarifyScraper(): string {
  return `先问几个：

1. **目标网站有反爬吗？**（验证码 / 频率限制 / UA 校验）
   > 有反爬 → 提示词要包含"用真实 UA + 限速"；没有 → 简单脚本就行。

2. **抓取频率？**（一次 / 每天 / 实时）
   > 一次 → 单脚本；每天 → 加 cron；实时 → 考虑队列。

3. **输出格式？**（CSV / JSON / 入库）
   > CSV 最简单；JSON 适合后续处理；入库要 schema。

4. **你的 Python 水平？**（初级 / 中级 / 高级）
   > 初级：详细注释 + 完整代码；高级：要点 + 关键函数。`;
}

function clarifyPagination(): string {
  return `简短问 2 个：

1. **列表规模？**（< 100 / 100-1000 / > 1000）
   > 影响要不要虚拟滚动。< 100 直接全量，> 1000 必须虚拟化。

2. **分页方式？**（页码 / cursor）
   > 页码简单但大数据慢，cursor 复杂但稳。新项目推荐 cursor。`;
}

// ─── main entry ──────────────────────────────────────────────

export async function callMock(
  _prompt: string,
  userInput: string,
  vars: Vars,
  profile: ProfileLike,
): Promise<string> {
  // ─── follow-up answer detection ──────────────────────────────────────
  // Runs FIRST (before scenario detection). If a clarification is open,
  // any reasonable-length reply is treated as the user's answer — even
  // though it may contain the scenario keyword (e.g. "列表 1000 行 用
  // cursor" is a legitimate answer to a 分页 clarification, but the
  // word "列表" matches SCENARIO_PATTERNS.分页, which would otherwise
  // re-trigger another clarification).
  //
  // Gating is purely on `pending_clarification` being set; no scenario
  // exclusion.
  if (
    profile.pending_clarification &&
    userInput.length > 0 &&
    userInput.length < 200 &&
    !/^[AB][🟢🟡]\s/u.test(userInput) &&
    !/^(?:切换|切|\/profile|\/exit|\/quit)/.test(userInput)
  ) {
    const sc = profile.pending_clarification.scenario;
    // Clear BEFORE dispatch so a follow-up "好"/"继续" can't re-dispatch
    // the same scenario's R-C-T-O. REGRESSION fix.
    profile.pending_clarification = null;
    const inputLower = userInput.toLowerCase();
    const modeLabel = vars.MODE_GRID || profile.mode_grid || "A🟢";
    const answerTag = `> 💡 收到你的回答「${userInput}」`;
    if (sc === "登录") {
      return rctoLogin("precise") + `\n\n${answerTag}，已按此生成 R-C-T-O 提示词。\n> 当前模式：${modeLabel}`;
    }
    if (sc === "分页") {
      return rctoPagination() + `\n\n${answerTag}。\n> 当前模式：${modeLabel}`;
    }
    if (sc === "爬虫") {
      return rctoScraper() + `\n\n${answerTag}。\n> 当前模式：${modeLabel}`;
    }
    if (sc === "PRD") {
      return rctoPRD() + `\n\n${answerTag}。\n> 当前模式：${modeLabel}`;
    }
    // Unknown scenario label — fall through to scenario branches.
    void inputLower;
  }

  const lower = userInput.toLowerCase().trim();
  const input = userInput.trim();
  const mode = detectMode(input, profile, vars);

  // ─── system commands ───
  if (input === "/profile") {
    return `\`\`\`json\n${JSON.stringify(profile, null, 2)}\n\`\`\`${modeEnding(mode)}`;
  }
  if (input === "/exit" || input === "/quit") return "再见。";
  if (input === "切" || input === "切换") {
    return `要切到哪种？回 A🟢 / A🟡 / B🟢 / B🟡 中的一个。\n\n> A🟢 询问×学习｜A🟡 询问×行动｜B🟢 直接×学习｜B🟡 直接×行动`;
  }

  // ─── new user cold start ───
  if (profile.new_user !== false && !input) {
    return `👋 我是你的提示词学习伴侣。我会做两件事：

1. 帮你把模糊想法变成结构化提示词（R-C-T-O 格式）
2. 在过程中教你"为什么这么写"

默认是 **A🟢 边问边学模式**——我会反问你 3-5 个问题，每个都解释为什么问。

你也可以切到其他模式：
- **B🟡** 直接给（赶时间用）
- **B🟢** 直接给 + 拆解教学
- **A🟡** 简短问 + 直接给

输入格式：模式前缀 + 需求，例如 "A🟢 帮我做登录"。

先告诉我：你之前写过提示词吗？用过什么 AI 工具？${modeEnding("A🟢")}`;
  }

  // ─── scenario: 登录 ───
  if (SCENARIO_PATTERNS.登录.test(lower)) {
    if (mode === "A🟢") {
      setPendingClarification(profile, "登录");
      return `## 我会按 A🟢 询问×学习 来生成

${clarifyLogin()}

> 💡 你可以一次回答 5 个，也可以分多次。回答完我给你 R-C-T-O 提示词 + 拆解为什么这么写。${modeEnding("A🟢")}`;
    }
    if (mode === "A🟡") {
      return `## 我会按 A🟡 询问×行动 来生成

${clarifyPagination()}

（就 2 个关键问题，回答完直接给 R-C-T-O，不教学。）

> 默认假设：Web 端 + 邮箱密码 + 单设备 + 5 次锁定。如果你接受这个假设，回"对"我就直接给。${modeEnding("A🟡")}`;
    }
    if (mode === "B🟢") {
      return `## 我会按 B🟢 直接×学习 来生成

按"Web 端 + 邮箱密码 + 单设备 + 5 次锁定"假设直接给：

${rctoLogin("precise")}

---

**关键决策拆解**（为什么这么写）：

1. **R 选"后端工程师"而非"编程助手"**：登录是后端边界工作，涉及安全、限流、token 策略，泛化角色会忽略这些。

2. **C 里没写"用 JWT 还是 session"**：我假设 JWT（更主流），但你若有强偏好要告诉我。

3. **O 里的"DB 不可达返 503"**：这是降级行为——很多新手会写成抛 500，会让前端误判是业务错误。${modeEnding("B🟢")}`;
    }
    // B🟡
    return `## 我会按 B🟡 直接×行动 来生成

${rctoLogin("precise")}`;
  }

  // ─── scenario: 分页 / 列表 ───
  if (SCENARIO_PATTERNS.分页.test(lower)) {
    if (mode === "A🟢") {
      setPendingClarification(profile, "分页");
      return `## A🟢 询问×学习

${clarifyPagination()}

加上教学性追问：

3. **你团队对 React 18 的熟悉度？**（决定要不要用 useTransition、Suspense 这类新特性）
4. **URL 同步分页有要求吗？**（涉及 router 选型——能分享链接是好实践）${modeEnding("A🟢")}`;
    }
    if (mode === "B🟢" || mode === "B🟡") {
      return `## ${mode} 直接给

${rctoPagination()}`;
    }
    return `## A🟡 询问×行动

${clarifyPagination()}${modeEnding("A🟡")}`;
  }

  // ─── scenario: 爬虫 ───
  if (SCENARIO_PATTERNS.爬虫.test(lower)) {
    if (mode === "A🟢") {
      setPendingClarification(profile, "爬虫");
      return `## A🟢 询问×学习

${clarifyScraper()}

> 加一个：豆瓣的 robots.txt 在 /robots.txt，但 Top 250 不在 disallow 里——所以技术上合法，但仍要礼貌延迟。${modeEnding("A🟢")}`;
    }
    if (mode === "B🟢" || mode === "B🟡") {
      return `## ${mode} 直接给

${rctoScraper()}`;
    }
    return `## A🟡 询问×行动

${clarifyScraper()}${modeEnding("A🟡")}`;
  }

  // ─── scenario: PRD / 任务拆分 ───
  if (SCENARIO_PATTERNS.PRD.test(lower)) {
    if (mode === "A🟢") {
      setPendingClarification(profile, "PRD");
      return `## A🟢 询问×学习

先把 PRD 拆解的关键问题问清楚：

1. **PRD 完整度？**（已有完整文档 / 只有口头想法 / 邮件草稿）
2. **团队规模与技术栈？**（决定任务粒度）
3. **deadline 与优先级？**（决定要不要砍非核心功能）

回答后我按 R-C-T-O 生成"PRD→任务清单"的提示词。${modeEnding("A🟢")}`;
    }
    if (mode === "B🟢" || mode === "B🟡") {
      return `## ${mode} 直接给

${rctoPRD()}`;
    }
    return `## A🟡 询问×行动

问 2 个：PRD 完整度？团队规模？${modeEnding("A🟡")}`;
  }

  // ─── scenario: confirmation of intent ───
  if (input === "对" || input === "是的" || input === "可以" || /^对[,，]/.test(input) || /^假设.{0,5}可以/.test(input)) {
    // User accepted the assumptions. If we know which scenario they were
    // confirming, dispatch the corresponding R-C-T-O; otherwise fall through
    // to the generic handler below.
    const pending = profile.pending_clarification?.scenario;
    if (pending) {
      // Same stickiness fix: clear before dispatch so a follow-up "对"
      // doesn't re-dispatch.
      profile.pending_clarification = null;
    }
    if (pending === "登录") {
      return `## ${mode} 按假设直接给

${rctoLogin("precise")}${modeEnding(mode)}`;
    }
    if (pending === "分页") {
      return `## ${mode} 按假设直接给

${rctoPagination()}${modeEnding(mode)}`;
    }
    if (pending === "爬虫") {
      return `## ${mode} 按假设直接给

${rctoScraper()}${modeEnding(mode)}`;
    }
    if (pending === "PRD") {
      return `## ${mode} 按假设直接给

${rctoPRD()}${modeEnding(mode)}`;
    }
    // No pending context — fall through to generic.
  }

  // ─── "continue" prompt — accept the user nudging us to keep going, but
  // ONLY when that's clearly the entire input. A loose "好" inside a
  // longer sentence ("好，那就这样做") should fall through to the scenario
  // detector, not get eaten as a generic "继续" handler.
  // We accept exact matches of:
  //   - "继续" / "继续吧" / "继续。"  (and a few punctuation variants)
  //   - exact "好" / "好的" / "好。" / "ok" / "OK"
  if (
    /^继续[吧。，.！!]?$/.test(input) ||
    /^(好|好的|ok|OK)[。.!！]?$/.test(input) ||
    /^行[。.!！]?$/.test(input) ||
    /^了解[了。.!！]?$/.test(input)
  ) {
    return `继续请给具体需求。${modeEnding(mode)}`;
  }

  // ─── generic fallback (still a R-C-T-O!) ───
  return `## ${mode} 通用提示词

R-C-T-O 模板已就绪。请告诉我你要解决的具体问题（不是"做什么"而是"为谁、解决什么、约束是什么"），我按当前模式生成。

> 模板：
\`\`\`
${RCTO_TEMPLATE}
\`\`\`

> 没看到具体场景？试这些：
> - "帮我写个登录" → 走登录场景
> - "帮我做分页" → 走列表场景
> - "帮我写爬虫" → 走爬虫场景
> - "帮我拆 PRD" → 走产品场景
${modeEnding(mode)}`;
}
