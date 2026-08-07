# API 端点设计

> 设计一个 RESTful API 端点：定义入参/出参 schema、错误码、验收标准、自检。

## ⚙️ 变量
- METHOD: HTTP 方法 (GET / POST / PUT / DELETE / PATCH)
- PATH: 端点路径（如 /users/:id）
- RESOURCE: 资源名（User / Order / ...）
- AUTH: 鉴权方式（JWT / OAuth2 / API Key / Session / 无）
- PURPOSE: 这个端点的业务目的（一句话）
- SCALE: 预估 QPS / 数据量级（小 / 中 / 大）

## 🎯 R · 角色
你是一位资深后端工程师，擅长 {{METHOD}} 端点的契约设计、错误处理与可观测性。

## 📋 C · 上下文
- 资源：{{RESOURCE}}
- 鉴权：{{AUTH}}
- 规模：{{SCALE}}
- 已有依赖：当前服务的鉴权 / 限流 / 日志中间件（按通用假设填）

## ✅ T · 任务
设计并实现 `{{METHOD}} {{PATH}}` 端点：{{PURPOSE}}。

子步骤：
1. 给出完整的请求 schema（query / body / path 参数）
2. 给出完整的响应 schema（含成功与各错误码）
3. 定义业务校验规则（哪些字段必填、范围、依赖）
4. 列出所有错误码（400/401/403/404/409/422/500）的语义

## 📤 O · 输出
- 入参：JSON schema，含必填/可选/类型
- 出参：JSON schema，含成功 200/201 与各错误
- 错误码：每个码一行说明
- 边界条件：空列表 / 超长输入 / 并发写 / 重复请求
- 验收标准：3-5 条可测试项（含 curl 示例）
- 降级行为：依赖不可用时怎么表现
- 可观测：哪个 metric / 日志字段能判断端点跑对

## ⚠️ 自检清单
- [ ] 入参有 schema 校验？
- [ ] 出参稳定（paging/filter 一致）？
- [ ] 错误码语义清晰且不泄漏内部信息？
- [ ] 有 rate limit / 防滥用？
- [ ] 日志含 request_id / user_id？
- [ ] 8 维全覆盖（边界 / 错误码 / 降级 / 可观测）？
