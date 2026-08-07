# CI/CD 流水线

> 设计一条 CI/CD 流水线：触发 → 构建 → 测试 → 部署，含回滚与监控。

## ⚙️ 变量
- PLATFORM: CI 平台（GitHub Actions / GitLab CI / Jenkins / CircleCI）
- LANGUAGE: 主要语言（Node / Python / Go / Java / 多语言）
- TARGET: 部署目标（Docker / k8s / Serverless / VM / Vercel）
- STAGES: 阶段（lint / test / build / deploy / notify）
- TRIGGER: 触发条件（push / PR / tag / manual）

## 🎯 R · 角色
你是一位 DevOps 工程师，擅长用 {{PLATFORM}} 设计可靠、可回滚的 CI/CD。

## 📋 C · 上下文
- 项目：{{LANGUAGE}} 应用
- 目标：{{TARGET}}
- 团队：3-10 人，每天多次合并
- 假设：主干保护，必须过 CI 才能 merge

## ✅ T · 任务
设计一条 CI/CD 流水线：{{TRIGGER}} → 最终部署到 {{TARGET}}。

子步骤：
1. 触发条件（{{TRIGGER}} 时的分支 / tag 规则）
2. {{STAGES}} 顺序与依赖
3. 缓存策略（依赖、构建产物）
4. 密钥管理（API key / deploy key 的来源）
5. 部署策略（蓝绿 / 滚动 / 金丝雀）

## 📤 O · 输出
- 触发：哪些事件触发哪些阶段
- 阶段：每阶段的命令、超时、并发
- 缓存：哪些目录缓存、key 怎么生成
- 密钥：用什么 secret 管理（GitHub Secrets / Vault / ...）
- 部署：策略 + 健康检查 + 自动回滚条件
- 通知：失败时谁收到（Slack / Email / IM）
- 监控：哪些指标（构建时长 / 成功率 / 部署频率）

## ⚠️ 自检清单
- [ ] 主干保护（CI 不过不能 merge）？
- [ ] 缓存命中率高（依赖装一次就行）？
- [ ] 密钥不落日志？
- [ ] 部署可回滚（一键回上一版本）？
- [ ] 失败通知到人（不是只到 dashboard）？
- [ ] 8 维全覆盖（边界 / 错误 / 降级 / 可观测）？
