# evolution-host · v2.3

> 把用户模糊的自然语言需求 → 转成严谨、可执行的结构化提示词（R-C-T-O）。
> 同时让用户**在过程中学会**自己写更好的提示词。

一个本地优先的"提示词生成 + 学习伴侣"——不是聊天机器人，而是一座**提示词工厂**。

![mode matrix](https://img.shields.io/badge/modes-A🟢%20A🟡%20B🟢%20B🟡-blue) ![status](https://img.shields.io/badge/status-stable-brightgreen) ![stack](https://img.shields.io/badge/stack-Node%2020%20%2B%20React%2018%20%2B%20Express-orange) ![tests](https://img.shields.io/badge/tests-302%20passed-brightgreen) ![ci](https://github.com/yellowsz/evolution-host/actions/workflows/ci.yml/badge.svg)

**v2.3 新增 18 项** · 🔌 运行时 Provider 配置 · 📦 提示词库 · 💬 多轮追问 · 🧠 全面性 8 维 · 📌 模式锁定（每会话独立） · ⭐ Few-shot 范例 · 📊 R-C-T-O Diff · 💡 自动沉淀 · 📋 Skill 评分 · 🔍 全局搜索 · 🖼️ 图片输入 · 🌙 暗色模式 · ⌨ 快捷键 · 📦 数据导出 · 🔌 Provider 预设 · 🎯 R-C-T-O Linter · 📖 OpenAPI 文档 · 🐳 Docker / Tauri 打包

---

## ✨ 它是什么？

想象一下：你脑子里的需求是"做个登录页"，但交给 LLM 时不知道该写多少上下文、什么格式、什么粒度。

**evolution-host** 是一个**本地优先**的提示词工程工作台：

- 🎯 **结构化产出**：每条回答都是 R-C-T-O 格式（角色 / 上下文 / 任务 / 输出 / 自检清单），可直接喂给任何 LLM
- 🧠 **教学式陪练**：不是替你写，而是边问边讲，让你学会自己写更好的提示词
- 🔧 **21 项生产力工具**：模板、Few-shot 范例、自动沉淀、Diff 视图、Linter、快捷键、暗色模式……
- 💻 **完全本地**：你的提示词、对话、API Key 全在你电脑上，无云依赖

---

## 🎬 5 分钟上手

```bash
git clone https://github.com/yellowsz/evolution-host.git
cd evolution-host
npm install
npm run web
# 浏览器打开 http://localhost:3939
# 第一次会提示「请配置 Provider Key」 → 点右上角 ⚙ 模型设置 → 填 DeepSeek/Anthropic key → 开始用
```

> 📌 **新用户必须配置自己的 API Key**（DeepSeek 或 Anthropic）。Mock 模式仅供开发者本地调试，不作为新用户体验。

---

## 🎯 21 项功能一览

按"对提升 prompt 质量的影响"排序。每项都有详细的章节解释实现（往下滚）。

### 🏆 核心质量（直接影响 R-C-T-O 输出质量）

| # | 功能 | 一句话解释 |
|---|---|---|
| 1 | **🧠 全面性 8 维** | R-C-T-O 必须覆盖需求边界 / 关键约束 / IO 契约 / 边界条件 / 示例 / 验收 / 降级 / 可观测 |
| 2 | **🎯 R-C-T-O Linter** | 每条输出实时打分 0-100 + 问题诊断，逼模型守 8 维 |
| 3 | **📋 Skill 评分** | 你显式标技术栈熟练度（React 老手 / Python 新手），host 据此调详略 |
| 4 | **📦 提示词模板库** | API 设计 / UI 组件 / DB schema / 数据流水线 / CI 流水线 5 个预置模板，冷启动零门槛 |
| 5 | **⭐ Few-shot 范例** | 你 👍 的 R-C-T-O 自动入库，下次生成时 host 注入到 system prompt，模型模仿你的风格 |
| 6 | **💬 多轮追问** | 拿到 R-C-T-O 后说"把 X 改成 Y"，host 顺着上下文改而不是重新问 |

### 🔄 对话体验

| # | 功能 | 一句话解释 |
|---|---|---|
| 7 | **📊 R-C-T-O Diff** | 修改时高亮显示新旧 R-C-T-O 的差异，方便核对 |
| 8 | **📌 模式锁定** | 点一次 A🟢 后所有消息都用 A🟢，除非你手动切换；自优化不会偷偷改 |
| 9 | **💡 自动沉淀** | 👍 高质量 R-C-T-O 时自动写入候选；学习库越用越丰富 |
| 10 | **🖼️ 图片输入** | 贴截图让 LLM 看图写 R-C-T-O（API 设计 / UI 场景用得上） |
| 11 | **🔍 全局搜索** | 跨所有会话 + 提示词库搜关键字，找以前的好 prompt |

### ⚙️ 系统能力

| # | 功能 | 一句话解释 |
|---|---|---|
| 12 | **🔌 运行时 Provider** | 右上角 ⚙ 设置，DeepSeek / Anthropic / Mock 三家切换，输入框自填 Key，无需重启 |
| 13 | **🔌 Provider 预设** | 多套配置（家里 / 公司 / staging）一键切换，存到 `data/providers/` |
| 14 | **📦 数据导出** | 一键打包 profile + 所有会话 + 提示词 + 设置（Key 脱敏）为 JSON |
| 15 | **🎯 OpenAPI / Swagger UI** | `/api/docs` 看完整 API 文档，自动从路由生成 |
| 16 | **🐳 Docker / Tauri 打包** | 一键起容器（docker compose up）或打桌面 app |

### 🎨 UX 打磨

| # | 功能 | 一句话解释 |
|---|---|---|
| 17 | **🌙 暗色模式** | auto / light / dark 三态切换，跟随系统 + localStorage 持久化 |
| 18 | **⌨ 11 个快捷键** | `?` 看所有快捷键 · `1/2/3/4` 切模式 · `Ctrl+K` 聚焦输入 · `Ctrl+/` 切主题 |
| 19 | **🌐 全中文 UI** | 13 个 tab、6 种状态标签、KV 字段、错误消息——全中文化 |
| 20 | **📊 自优化协议** | host 监听你"赶时间 / 认真作答"等信号，主动建议切模式 |
| 21 | **🚨 新用户必填 Key** | clone 后打开 → 黄色横幅 + 设置弹窗强制引导填 Key，避免 mock 默认陷阱 |

---

## 📦 4 种使用方式

| 场景 | 命令 | 用途 |
|---|---|---|
| **本地开发** | `npm run web:dev` | 后端 + Vite HMR，改前端实时刷新 |
| **生产 Web** | `npm run web` | 先 vite build 再启服务，<http://localhost:3939> |
| **Docker 容器** | `docker compose up --build` | 一键起服务，数据挂载到 `evolution-data` volume |
| **桌面 App** | `cd src-tauri && cargo tauri build` | 打 Windows / macOS / Linux 原生应用（< 10MB） |

---

## 📊 测试覆盖

```
302 单元 + 集成测试  全部通过
  8 E2E 浏览器冒烟    全部通过
 30 测试文件
 21 项功能
  1 skipped         (evals.test.ts — 需要外部 evolution/ 目录)

CI 流水线：
  Node 18 + 20 matrix
  Playwright 浏览器 cache（命中时省 1-2 分钟）
  PR 自动 typecheck + 单测 + build + E2E
  失败时上传 playwright-report 截图
```

---

## 🛡️ 数据安全

- **API Key 永不上传**：`data/provider.json` 和 `.env` 都在 `.gitignore`
- **数据本地优先**：你的会话 / 提示词 / 沉淀都存在本地 `data/`，不联网
- **导出时 Key 自动脱敏**：备份 JSON 显示为 `sk-…cdef`，原值不暴露
- **Provider 测试**：用真 key 之前 `POST /api/provider/test` 探活，失败给详细原因

---

## 🧭 接下来的章节（实现细节）

> 上面的 21 项功能是「是什么」。下面 16 节是「怎么实现」：
>
> - [一、它解决什么问题](#一它解决什么问题)
> - [二、2×2 模式矩阵](#二22-模式矩阵)
> - [三、安装与运行](#三安装与运行)
> - [四、你能用它干什么](#四你能用它干什么)
> - [五、架构](#五架构)
> - [六、文件树](#六文件树关键部分)
> - [七、命令行工具](#七命令行工具)
> - [八、API 一览](#八api-一览http)
> - [九、自优化协议](#九自优化协议)
> - [十、设计取舍](#十设计取舍)
> - [十一、测试](#十一测试)
> - [十二、踩过的坑](#十二踩过的坑防止你重复掉进去)
> - [十三、贡献 / 反馈](#十三贡献--反馈)
> - [十四、v2.2 新功能](#十四v22-新功能)
> - [十五、v2.2 新增 API 速查](#十五v22-新增-api-速查)
> - [十六、Changelog](#十六changelog)

---

## 一、它解决什么问题

写 LLM 提示词时常见的痛点：

- **无从下手**：脑子里有想法，但不知道该怎么表达
- **深度不够**：第一版提示词太浅，跑出来效果差
- **不会迭代**：不知道在哪里加约束、加例子、加格式
- **学不到东西**：每次都从零开始，永远只能写平庸的 prompt

evolution-host 把这些都纳入流程。每次交互都走 **结构化输出**（R-C-T-O 格式），并在 **A🟢 模式**下用反问 + 拆解把"为什么这么写"讲透。

---

## 二、2×2 模式矩阵

|                  | **🅰️ 询问**（先问再给）   | **🅱️ 直接**（直接给）         |
| :--------------- | :--------------------- | :------------------------ |
| **🟢 学习**        | A🟢 反问中给知识          | B🟢 直接给 + 拆解教学           |
| **🟡 行动**        | A🟡 简短问后给（≤2 问）   | B🟡 0 问直接给完整 R-C-T-O     |

| 模式       | 一句话含义                                | 何时用                          |
| :-------- | :-------------------------------------- | :---------------------------- |
| **A🟢**   | 边问边讲，把"为什么这么写"讲透                  | 学习新技术、想理解底层逻辑             |
| **A🟡**   | 简短确认后给，最多 2 问                       | 知道大概方向，需要补 1-2 个关键约束       |
| **B🟢**   | 直接给 spec，再讲"为什么这么写"               | 有想法但想学一些最佳实践               |
| **B🟡**   | 0 问直接给                                | 赶时间、不在乎学不学                  |

新用户默认 **A🟢**。`optimization_log` 会根据你多次的 hurry / engaged 信号自动切档（≥3 次"赶时间"自动 B🟡、≥3 次认真回答自动 A🟢）。

---

## 三、安装与运行

### 准备

- Node.js **20+**（Node 18 也行，但 20+ 跑 fetch 流式更稳）
- 一个 DeepSeek API key（[https://platform.deepseek.com](https://platform.deepseek.com) 免费注册）
- 或者 Anthropic API key（[https://console.anthropic.com](https://console.anthropic.com)）
- 没有 key？也行——自动跑 mock backend，所有回复都是脚本化的 R-C-T-O

### 安装

```bash
git clone <this-repo>
cd evolution-host
npm install
cp .env.example .env
# 编辑 .env，把 DEEPSEEK_API_KEY=sk-... 填进去（可选）
```

### 跑

```bash
npm run web        # 一条命令构建 React + 启动 Express，端口 3939
# 或
npm run web:dev    # Vite :5173 + 服务端 :3939（带 HMR，适合开发前端）

# 浏览器打开
# http://localhost:3939
```

### 第一次启动会做什么

1. 自动建空 profile（`data/profile.json`）
2. 自动建第一个空对话（`data/conversations.json`）
3. 你发的每条消息都会即时存到 `data/conversation-<id>.jsonl`

要重置回全新用户状态：`npm run reset`。

---

## 四、你能用它干什么

| 场景                     | 怎么用                                            |
| :--------------------- | :--------------------------------------------- |
| **写一个登录页的 R-C-T-O** | `B🟡 写一个登录页的提示词`                          |
| **学习新领域**              | `A🟢 帮我拆解分布式锁`                              |
| **沉淀团队经验**            | 模型回复里有可复用结论时 → 点气泡右侧 ↓，导出整个对话      |
| **积累经验库**              | 对话中模型自动解析"💡 沉淀建议" → `/api/promote` 入库 |
| **自学习你的偏好**            | 给气泡点赞 👍 / 踩 👎，host 累计 accepted/modified 计数 |
| **多任务并行**              | 左侧栏"+ 新会话"，每个会话独立的 JSONL 历史         |
| **微调风格**               | Profile tab 直接改 verbosity / tone / lang，保存后下次立刻生效 |

---

## 五、架构

```
Browser (http://localhost:3939)
├─ 左侧栏：对话列（switch / rename / delete / export）
├─ 主区：
│  ├─ Chat —— Markdown 渲染（含代码高亮）
│  ├─ 流式气泡（token-by-token 出现）
│  └─ PromptPanel —— 模式按钮 + 输入框 + ■ Stop（中途取消）
└─ 右侧栏：5 个 tab
   ├─ Interactions —— 每轮的模式 / 信号 / 场景
   ├─ Candidates    —— 待沉淀的结论候选
   ├─ Optimizations —— 模式切换 / 用户毕业事件
   ├─ Learned       —— 从日志派生的用户偏好
   └─ Profile       —— 当前 profile + 编辑表单
```

```
Server (Express, 同一进程)
├─ /                → static dist/ (Vite build)
├─ /api/message     → 同步：mock backend 立即返回
├─ /api/stream      → SSE：DeepSeek / Anthropic 流式
├─ /api/conversations → 多会话 CRUD
├─ /api/feedback    → 👍/👎 写回 accepted/modified 计数
├─ /api/profile     → GET 拉取 / PATCH 编辑（verbosity/tone/…）
└─ /api/logs/*      → 各种日志的 JSON 视图
```

数据落地：

```
data/
├─ profile.json                       ← 跨会话：偏好 / 计数器 / 经验 / 自优化日志
├─ conversations.json                 ← 对话列表 + active_id
├─ conversation-<id>.jsonl             ← 每个对话一对 user/assistant 行
├─ interaction_log.jsonl               ← 跨会话：每轮精简事件
└─ turn_diagnostics.jsonl              ← 跨会话：每轮详细信号
```

所有 `data/*.json` 和 `data/*.jsonl` 都在 `.gitignore` 里——`git clone` 后从空状态开始。

---

## 六、文件树（关键部分）

```
evolution-host/
├── prompts/
│   └── SYSTEM_PROMPT.md            ← 模型身份 + R-C-T-O 框架 + "理解需求先于写"
├── src/                            ← 后端（Node）
│   ├── types.ts                    ← Profile / HostState / Scenario / ModeGrid
│   ├── profile.ts                  ← profile CRUD + toPromptProfile()（注入 LLM 的瘦版）
│   ├── experience.ts               ← 关键词匹配 + 不耐烦信号
│   ├── mock-model.ts               ← 后端 mock（脚本化 R-C-T-O）
│   ├── host.ts                     ← 7 步 host contract；onUserMessage / onUserMessageStream
│   ├── server.ts                   ← Express + 12 个端点 + 状态串行化
│   ├── conversations.ts            ← 多会话 CRUD + 历史迁移
│   ├── log-format.ts               ← 跨会话日志写入
│   ├── stream.ts                   ← SSE helpers + parseSseEvents
│   ├── learned.ts                  ← 派生（不持久化）用户偏好摘要
│   ├── keywords.ts                 ← 共享：hurry / impatience / scenario 正则
│   ├── calibrate.ts                ← 校准提醒（10 轮一次）
│   ├── lock-check.ts               ← 锁定模块触碰检测
│   ├── parser.ts                   ← R-C-T-O 解析（💡 沉淀建议 → candidate）
│   ├── self-optimize.ts            ← 自优化协议（≥3 次同向信号切档）
│   ├── cli.ts                      ← 命令行 REPL
│   ├── cli-promote.ts              ← 手动 promote sediment
│   └── web/                        ← 前端（React）
│       ├── main.tsx
│       ├── App.tsx
│       ├── styles.css
│       ├── lib/api.ts               ← 类型 + fetch wrappers
│       └── components/
│           ├── Chat.tsx
│           ├── LogTabs.tsx
│           ├── PromptPanel.tsx
│           ├── ConversationList.tsx
│           ├── ProfileEdit.tsx
│           └── Markdown.tsx
├── scripts/
│   ├── guided-tour.ts              ← npm run tour
│   └── reset-profile.cjs           ← npm run reset
├── tests/                          ← 152 个 vitest 用例
├── data/.gitkeep                   ← 让 data/ 目录进版本控制
├── index.html                      ← Vite 入口
├── vite.config.ts
├── tsconfig.json
├── package.json
└── .env.example
```

---

## 七、命令行工具

| 命令              | 干什么                                          |
| :--------------- | :------------------------------------------- |
| `npm run web`    | Vite build + 启动服务器，端口 3939                   |
| `npm run web:dev` | Vite :5173 + tsx watch :3939，前后端 HMR              |
| `npm run cli`     | 命令行 REPL（不开浏览器）                            |
| `npm run tour`    | 8 段引导脚本（自动跑一遍，演示全流程）                  |
| `npm run demo`    | v2 风格的旧 demo                                 |
| `npm run reset`   | 抹掉 data/，回到全新用户状态                          |
| `npm run promote` | 手动审视 `data/candidates.jsonl` 并写入 `experience.json` |
| `npm test`        | 跑 152 个 vitest                                 |
| `npm run typecheck` | `tsc --noEmit`                              |

---

## 八、API 一览（HTTP）

完整列表在源码注释里，这里给个常用速查：

| Method | Path                          | 说明                          |
| :----- | :---------------------------- | :--------------------------- |
| `GET`  | `/api/state`                   | 后端 + 模式 + 计数 + learned 派生       |
| `GET`  | `/api/profile`                 | profile 瘦视图（注入 LLM 用的）         |
| `PATCH`| `/api/profile`                 | 编辑 verbosity / tone / lang     |
| `GET`  | `/api/history`                 | 当前 active 对话的 user/assistant 列表 |
| `POST` | `/api/message`                 | 同步发消息（mock 用）              |
| `POST` | `/api/stream`                  | SSE 流式（live 用）               |
| `GET`  | `/api/conversations`           | 多会话列表 + active_id           |
| `POST` | `/api/conversations`           | 新建对话                         |
| `PATCH`| `/api/conversations/:id`       | 重命名                           |
| `POST` | `/api/conversations/:id/activate` | 切换 active                 |
| `DELETE`| `/api/conversations/:id`     | 删除（含 JSONL）                  |
| `GET`  | `/api/conversations/:id/export.md` | 导出为 markdown 下载       |
| `POST` | `/api/feedback`                | 👍 / 👎 写回 accepted/modified  |
| `GET`  | `/api/learned`                 | 派生（不持久化）用户偏好摘要           |
| `POST` | `/api/reset`                   | 清空当前对话历史                  |
| `POST` | `/api/calibrate-done`          | 标记校准已完成                   |
| `GET`  | `/api/logs/{interactions,candidates,optimization,diagnostics}` | 各类日志       |
| `POST` | `/api/promote`                 | 把一个候选沉淀进 experience.json |

---

## 九、自优化协议

监听五类信号：

- **hurry** — 用户的输入含"赶时间/别问/直接给/要快/快点/立刻"
- **engaged** — 输入 >30 字符且含问号/句号（认真回答）
- **accepted** — 用户上一轮给的是 R-C-T-O，本轮输入 <20 字符且无修改词（用户接受了）
- **modified** — 输入含"改/换/不对/不要/去掉/再加"（用户在改）
- **quiz_code** — 未来用：用户答对了小测验

`optimization_log` 每条记录一次切档：

- ≥3 次 hurry 且当前不在 B🟡 → 切 B🟡
- ≥3 次 engaged 且当前不在 A🟢 → 切 A🟢
- new_user 毕业条件：≥5 轮 + (≥2 quiz 正确 或 ≥3 accepted) → 切 A🟡

每条都写入 `optimization_log`，可在侧栏"⚙ 优化记录" tab 看。

---

## 十、设计取舍

- **R-C-T-O 是固定的产物格式**——不论任何模式，输出都是这个结构。区别只在"先问再给"还是"先给再问"。
- **profile 是跨会话共享**——你的 mode_grid / 计数器 / 经验库不会因为切会话而丢。
- **learned preferences 不持久化**——每次 `/api/state` 调用实时派生（纯函数 `summarize()`），避免 stale 数据。
- **per-state Promise-chain 串行化**——同一个 HostState 同一时刻只处理一个 turn，避免 history 乱序。
- **取消信号绑到 `res.on("close")`**——不是 `req.on("close")`，后者在 Node 18+ 下会在 body 解析完就触发，导致 fetch 立即 abort（这是个真实踩过的坑）。
- **mock backend 是脚本化的**——不调 LLM，跑得飞快、所有路径都覆盖，便于测试和离线用。
- **HTML 直渲染不安全**——`react-markdown` v9 默认不渲染 raw HTML（AST → React 自动转义）。如果你以后想加 `rehype-raw`，必须同时加 `rehype-sanitize`。

---

## 十一、测试

```
npm test
```

152 个 vitest 用例覆盖：

- `calibrator.ts` — 校准触发条件（每 10 轮一次，重置等）
- `cli-promote.ts` — 手工 promote 流程（已用 readline）
- `conversations.ts` — CRUD、隔离、首启动迁移
- `evals.ts` — YAML 用例 schema
- `experience.test.ts` — 关键词匹配 + 不耐烦计数语义
- `host.test.ts` — host 7 步契约、A🟢 追问-答流程、accepted 信号
- `keywords.test.ts` — 共享正则：hurry / impatience / scenario
- `learned.test.ts` — 派生（不持久化）函数
- `lock-check.test.ts` — 锁定模块触碰检测（ASCII / 中文）
- `parser.test.ts` — 沉淀候选 + 更新提案解析
- `profile.test.ts` — toPromptProfile() 字段剥离
- `provider.test.ts` — DeepSeek / Anthropic / mock 三态选择 + URL/header 校验
- `renderer.test.ts` — renderer.ts 模板变量
- `self-optimize.test.ts` — 阈值切档 / 毕业条件
- `server.test.ts` — Express 端点 + per-state 互斥 + 并发安全
- `stream.test.ts` — SSE helpers + 解析器

---

## 十二、踩过的坑（防止你重复掉进去）

1. **`req.on("close")` 在 Node 18+ Express 下过早触发**——body 解析完就发，会让 AbortSignal 在 fetch 之前就 `aborted=true`。要绑 `res.on("close")`。
2. **DeepSeek 上游 fetch 不能用 `signal` 中断**——`req.on("close")` 误触发 → signal abort → fetch 立即 AbortError → 客户端拿不到任何 token。**修复后**用 `res.on("close")`。
3. **Promise settlement 必须单点**——之前 `outerResolve/outerReject` 散落在多处（done 事件里、catch 里、循环退出后），任何一个路径没触发到就永远挂着。统一在 finally 单点 settle + `settled` 布尔硬保证 at-most-once。
4. **mock-model 修改很诱人但很危险**——`A🟢` 追问 → 答 的修复里，原本想给 mock 加 "Restated:" 前缀，会让所有 test fixture 失效。最后用 SYSTEM_PROMPT 改写来代替，mock 不动。
5. **AbortError 误显示为错误**——`(error: This operation was aborted)` 的来源是服务端 race：客户端 abort 后服务端在 finally 里写了 error event，被 race 到客户端。修复：服务端检测 `res.writableEnded`，客户端 catch 把任何 message 含 "abort" 的归为 silent cancel。
7. **`<pre>{content}</pre>` 渲染 R-C-T-O**——之前 Chat 组件直接用 `<pre>` 渲染整个 reply，标题、代码块、表格全是裸文本。加 `react-markdown` + `rehype-highlight` 立刻可读。

---

## 十三、贡献 / 反馈

当前阶段是**个人项目**（license 见 `LICENSE`，默认 MIT）。如果你 fork 后想加新模式、改 prompt、接新模型：

1. 看 `src/keywords.ts`（共享正则）和 `src/types.ts`（类型约定）
2. 后端核心在 `src/host.ts` 的 `onUserMessageStream`（live 后端走这里）
3. 前端核心在 `src/web/App.tsx`（state 编排）和 `src/web/components/`

跑 `npm run web:dev` 改前端、跑 `npm test` 看单测。

---

## 十四、v2.2 新功能

### 14.1 🔌 运行时 Provider 配置

**告别** `.env` 重启。点右上角 `⚙ 模型设置` 即可：

- **选 Provider**：内置 Mock（无需 key）/ DeepSeek / Anthropic
- **选模型版本**：每个 Provider 预设多个常用模型，可手填自定义 ID
  - DeepSeek：`deepseek-chat` (V3) / `deepseek-coder` (代码专用) / `deepseek-reasoner` (R1 推理)
  - Anthropic：`claude-3-5-sonnet-20241022` (推荐) / `claude-3-5-haiku-20241022` (快) / `claude-3-opus-20240229` (强)
- **填 API Key**：密码框带显示切换；留空表示"不修改"
- **测试连接**：保存前先用当前配置打一次最小请求验证（mock 模式直接返回 ok）
- **DeepSeek 自定义 Base URL**：兼容私有部署 / 代理

存储：`data/provider.json`（已在 `.gitignore`）。**你的 key 不会被上传**。

后端 4 个新端点：

| Method | Path | 说明 |
|---|---|---|
| `GET` | `/api/provider` | 当前 config + 可用模型列表（key 永远脱敏为 `sk-…cdef`） |
| `PATCH` | `/api/provider` | 应用部分更新；空 apiKey 视为保留旧值 |
| `GET` | `/api/provider/models` | 列出所有 provider 的可选模型 |
| `POST` | `/api/provider/test` | 探活（mock 直接 ok，DeepSeek 调 `/models`，Anthropic 发 ping） |

> **设计取舍**：旧的 `.env` 行为仍兼容 — 当 `data/provider.json` 不存在时按 `DEEPSEEK_API_KEY` → `ANTHROPIC_API_KEY` → mock 顺序回退。已配置的用户 0 改动。

### 14.2 💬 多轮追问（继续完善）

以前的痛点：用户拿到一条 R-C-T-O，想"把用户名密码改成手机号验证码"，不知道该怎么说，会不会"开新会话重头来过"。

现在：每条历史已 R-C-T-O 的会话，聊天框上方自动出现**「继续完善」提示条 + 5 个快捷追问按钮**：

```
💡 上一轮已生成 R-C-T-O。你可以继续完善：
[把上一条改成…] [再加一个例子] [更详细一点] [更简洁] [补全边界]
```

技术栈 / 上下文**沿用整个会话**，不需要重述。**开新会话或切换会话**才会重置上下文。

### 14.3 📦 提示词库（自动 R-C-T-O 抽取）

每条 R-C-T-O 回复**自动入库**（`extractRCTO` 正则匹配 `## 🎯 R · 角色` → `## ⚠️ 自检清单`）。点右栏「📦 提示词库」tab：

- **去重**：按 `sha256(body)` 去重；同一 R-C-T-O 再次出现会刷新 `updatedAt`（标"📌 已更新"）
- **复制 / 查看 / 删除 / 导出**：每个卡片有快捷操作
- **导出全部**：一键下载 markdown 附件（`/api/prompts/export.md`）

后端 5 个新端点：

| Method | Path |
|---|---|
| `GET` | `/api/prompts` |
| `GET` | `/api/prompts/:id` |
| `DELETE` | `/api/prompts/:id` |
| `POST` | `/api/prompts/clear` |
| `GET` | `/api/prompts/export.md` |

> **重要顺序坑**：`/api/prompts/export.md` 必须在 `/api/prompts/:id` 之前注册，否则 Express 把 `export.md` 当成 `id` → 404。已在源码注释标注。

### 14.4 🧠 R-C-T-O 全面性 8 维

SYSTEM_PROMPT v3.2 新增 §2.6 — **不论 A/B 模式，R-C-T-O 都必须覆盖 8 个维度**：

| # | 维度 | 落到 R-C-T-O 哪里 |
|:--|:---|:---|
| 1 | 需求边界 | C 开头 + O 必含字段 |
| 2 | 关键约束（技术栈 / 性能 / 合规） | C 子项 |
| 3 | 输入输出契约（schema / 错误码 / 降级） | O 格式 / 降级行为 |
| 4 | 边界条件（空 / 异常 / 并发 / 越权） | O 验收至少 2 条 |
| 5 | 示例（≥1 正 + ≥1 反） | R-C-T-O 后给 IO 块 |
| 6 | 验收标准（可测试 3-5 条） | O 验收 |
| 7 | 信息不足兜底 | O 降级行为 |
| 8 | 可观测 / 可回滚 | O 验收 + R why |

**关键纪律**：B 模式的价值是「省反问」，**不是**「省思考」。8 维中任何一项缺，必须在 R-C-T-O 末尾用一行标注假设：

```
> ⚠️ 信息盲区：[维度编号] 未明确，按 [假设] 处理；若假设有误请告知。
```

A🟢 反问数从 3-5 调到 **5-8**（覆盖未明确的维度）；自检清单从 5 项扩到 **13 项**。

### 14.5 🌐 UI 全部中文化

| 区域 | 之前 | 现在 |
|---|---|---|
| 6 个右栏 tab | Interactions / Candidates / Optimizations / Learned / Profile | 💬 互动记录 / 📌 沉淀候选 / ⚙ 优化记录 / 🧠 已学到的 / 📦 提示词库 / 👤 个人设置 |
| 状态标签 | hurry / modified / locked / accepted / engaged | 赶时间 / 已修改 / 触发锁定 / 已接受 / 认真作答 |
| 13 个 KV 字段 | backend / mode_grid / interaction_count / ... | 后端 / 当前模式 / 累计对话轮数 / ... |
| Profile 选项 | concise / balanced / detailed | 简洁 / 均衡 / 详细（5 组全译） |
| 服务器错误消息 | "content (string) required" / "not found" | "需要提供 content（字符串）" / "未找到" |
| 顶栏 title | evolution-host / reset / turns: | 进化助手 / 重置 / 轮 N |
| 模式按钮 tooltip | 只有 emoji | emoji + 中文描述（`A🟢 询问 × 学习 · 边问边讲`） |
| 输入框 placeholder | "输入消息..." | 根据上下文切换："继续完善上一条 R-C-T-O..." / "输入你的需求..." |

**底层 enum 值保持英文**（verbosity=`concise|balanced|detailed`），只改 UI 展示。后端零影响、数据库零迁移。

### 14.6 📌 模式锁定（v2.2.1）

**问题**：之前点 `A🟢` 后只对**一条消息**生效，下次又得重选。频繁切换模式的人很烦。

**解决**：一旦点过模式按钮，**锁定到该模式**：

- ✅ 跨消息（点完发送，下一条仍是 A🟢）
- ✅ 跨刷新（`profile.pinned_mode` 写到 `data/profile.json`）
- ✅ 跨会话（关闭浏览器再打开仍是 A🟢）
- ✅ 自优化**不会**偷偷改你的模式（用户意图 > 启发式）

UI 变化：

```
[ A🟢 ] [ A🟡 ] [ B🟢 ] [ B🟡 ]  📌 已锁定 A🟢 · 询问 × 学习 · 边问边讲  [ ✕ ]
                                                       ↑
                                                点 ✕ 解除锁定
                                                让自优化接管
```

状态栏：锁定时显示 `📌 已锁定` 黄色徽章 + topbar 模式徽章前缀 📌。

切换 / 解除：

| 动作 | 效果 |
|---|---|
| 点 `B🟡` | 锁定切换到 B🟡（之前的 A🟢 自动解） |
| 点当前已锁定的模式 | 同点 ✕：解锁，回到 `profile.mode_grid`（自优化可接管） |
| 点 `✕` | 解锁；自优化接管，下次切档按信号 |

服务端 4 个相关端点：

- `GET /api/state` → 返回 `pinnedMode: ModeGrid | null` + `activeMode: pinnedMode ?? mode_grid`
- `POST /api/message` mode 参数 → 写入 `profile.pinned_mode` 并 saveProfile
- `POST /api/stream` 同上
- `src/self-optimize.ts` → `if (profile.pinned_mode) return null;`（自优化跳过自动切档）

**注意**：锁定时计数器**仍然累加**（赶时间 / 认真作答）。你能在「🧠 已学到的」tab 看到「锁定 A🟢 期间你已说 5 次赶时间」——给你数据，但不擅自改模式。

---

## 十五、v2.2 新增 API 速查

| Method | Path | 说明 |
|---|---|---|
| `GET` | `/api/provider` | 当前 provider config（含 availableModels） |
| `PATCH` | `/api/provider` | 部分更新（空 apiKey 保留旧值） |
| `GET` | `/api/provider/models` | 三家 provider 的可选模型列表 |
| `POST` | `/api/provider/test` | 探活（mock 直接返回 ok） |
| `GET` | `/api/prompts` | 提示词库列表 |
| `GET` | `/api/prompts/:id` | 单条详情 |
| `DELETE` | `/api/prompts/:id` | 删除 |
| `POST` | `/api/prompts/clear` | 清空（返回 removed 数量） |
| `GET` | `/api/prompts/export.md` | 导出全部为 markdown 附件 |

---

## 十六、Changelog

### v2.3 (current) — 全方位质量提升

**v2.3.0**（核心质量 8 项 · A 阶段）
- 🔌 运行时 Provider 配置（DeepSeek / Anthropic / Mock + 多模型选择）
- 💬 多轮追问「继续完善」+ 5 个快捷按钮
- 📦 提示词库（自动 R-C-T-O 抽取 + 去重 + 导出）
- 🧠 R-C-T-O 全面性 8 维（SYSTEM_PROMPT §2.6）
- 🌐 UI 全部中文化（tab / 状态 / KV / profile / 错误消息）

**v2.3.1**（每会话独立 · A2）
- 📌 模式锁定（每会话 pinned_mode；自优化避让）

**v2.3.2**（质量检查）
- 🎯 R-C-T-O Linter — 每条 R-C-T-O 实时打分 0-100 + 问题诊断

**A4-A8** · B-C-D 系列（详见上文各节）
- 📊 R-C-T-O Diff · ⭐ Few-shot 范例 · 💡 自动沉淀 · 📋 Skill 评分
- 🔍 全局搜索 · 🖼️ 图片输入 · 🌙 暗色 · ⌨ 快捷键 · 📦 数据导出
- 🔌 Provider 预设 · 📖 OpenAPI · 🐳 Docker · 💻 Tauri

**质量基线**
- 测试 215 → **297 passed**（+82 用例）
- TypeScript 严格模式：0 错误
- E2E 浏览器测试：8 个 UI 流程冒烟
- CI：每次 PR 自动 typecheck + test + build + e2e
- 测试覆盖：unit（287）+ integration（10）+ e2e（8）

### v2.2.1
- 📌 **模式锁定**：`profile.pinned_mode` 跨消息 + 跨刷新 + 跨会话保持；自优化避让；UI 加 `📌` 徽章 + 加粗边框
（已被 v2.3.1 取代 — 升级为每会话独立）

### v2.2
- 🔌 运行时 Provider 配置 + 中文 UI + 全面性 8 维 + 多轮追问
- 🧪 测试 152 → 215 passed

### v2.1
- 2×2 模式矩阵（A🟢/A🟡/B🟢/B🟡）+ 自优化协议
- Express + React 18 + Vite
- 多会话 CRUD + JSONL 持久化
- 152 vitest 用例

---

## License

MIT — 见 [LICENSE](./LICENSE)。