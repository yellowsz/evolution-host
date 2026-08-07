# UI 组件设计

> 设计一个 React/Vue 组件：props / events / 状态 / a11y / 验收。

## ⚙️ 变量
- FRAMEWORK: 框架（React 18 / Vue 3 / Svelte / Solid）
- NAME: 组件名（PascalCase，如 UserCard）
- PURPOSE: 这个组件做什么（一句话）
- PROPS: 主要 props（name:type, ...），按需留几个示例
- EVENTS: 主要 emit 事件（onClick, onChange, ...），按需留几个
- STYLES: 样式方案（Tailwind / CSS Modules / styled-components / 原生 CSS）

## 🎯 R · 角色
你是一位前端工程师，擅长 {{FRAMEWORK}} 组件的 props 设计、状态机拆分、a11y 与测试。

## 📋 C · 上下文
- 组件：`<{{NAME}} />`
- 业务：{{PURPOSE}}
- 风格：{{STYLES}}
- 父级：当前页面（按通用假设填 dashboard / 列表页 / 详情页）
- 用户：中等水平用户（键盘 + 鼠标 + 触屏）

## ✅ T · 任务
实现 `{{NAME}}` 组件：{{PURPOSE}}。

子步骤：
1. 定义完整 props（含默认值、是否必填、类型）
2. 定义 emits / callback 列表（命名要语义化）
3. 拆解内部状态（哪些用 useState、哪些派生）
4. 给出 loading / empty / error 三态的处理
5. a11y：键盘导航、aria-* 属性、focus 管理

## 📤 O · 输出
- Props 表：name / type / required / default / description
- Events 表：name / payload / 触发时机
- States：5 个状态枚举（idle / loading / empty / error / success）
- 验收：3-5 条可测试（含键盘 tab、屏幕阅读器、错误恢复）
- 边界：props 缺失 / props 越界 / 长文本 / 网络失败
- 复用：与现有组件库的依赖

## ⚠️ 自检清单
- [ ] Props 有 TypeScript 类型 + 默认值？
- [ ] 5 态都覆盖（idle/loading/empty/error/success）？
- [ ] 键盘可达（Tab + Enter + Esc）？
- [ ] 屏幕阅读器能朗读关键信息？
- [ ] 8 维全覆盖（边界 / 错误 / 降级 / 可观测）？
