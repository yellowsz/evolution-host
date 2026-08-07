// tests/rcto-lint.test.ts
// v2.3.2: R-C-T-O linter — 8-dim coverage + quality issue detection.

import { describe, it, expect } from "vitest";
import { lintRcto } from "../src/rcto-lint.js";

const PERFECT_RCTO = `## 🎯 R · 角色
你是一位资深后端工程师，擅长 Node.js + TypeScript 后端开发。

## 📋 C · 上下文
- 任务背景：实现 /login 接口
- 技术栈：Node.js + Express + PostgreSQL
- 性能：P99 < 200ms
- 合规：GDPR 数据保护
- 范围：in-scope 是 Web 端，out-of-scope 是移动端
- 假设：使用 JWT 鉴权

## ✅ T · 任务
实现 POST /login 接口，验证用户凭证。

1. 解析请求 body
2. 校验邮箱格式
3. 查数据库对比密码哈希
4. 返回 JWT token

## 📤 O · 输出
- 入参：{ email: string, password: string }
- 出参：{ token: string, expiresIn: number }
- 错误码：400/401/429/500
- 边界条件：空 body / 超长 email / 并发登录
- 降级行为：DB 不可用时返回 503
- 验收：3-5 条 curl 测试
- 示例：POST /login { email, password } → 200 { token }

## ⚠️ 自检清单
- [ ] 入参有 schema 校验
- [ ] 错误码不泄漏内部信息
- [ ] 有 rate limit
- [ ] 日志含 request_id
- [ ] 可观测：login_qps / login_latency
`;

describe("lintRcto", () => {
  it("scores a complete R-C-T-O high (90+)", () => {
    const r = lintRcto(PERFECT_RCTO);
    expect(r.score).toBeGreaterThanOrEqual(90);
    expect(r.coverage).toBe(8);
  });

  it("flags missing section headers", () => {
    const r = lintRcto("## 🎯 R · 角色\n工程师\n");
    const errors = r.issues.filter((i) => i.severity === "error");
    expect(errors.length).toBeGreaterThan(0);
    expect(errors.some((e) => e.message.includes("📋"))).toBe(true);
    expect(errors.some((e) => e.message.includes("✅"))).toBe(true);
  });

  it("warns on too-short R-C-T-O", () => {
    const r = lintRcto("## 🎯 R · 角色\n短\n");
    expect(r.issues.some((i) => i.message.includes("行非空"))).toBe(true);
  });

  it("warns on vague words", () => {
    const r = lintRcto(
      PERFECT_RCTO +
        "\n\n可能 大概 应该 尽量 通常 一般情况下 maybe perhaps usually",
    );
    expect(r.issues.some((i) => i.message.includes("模糊措辞"))).toBe(true);
  });

  it("detects 8-dim coverage progressively", () => {
    const r1 = lintRcto("## 🎯 R · 角色\nrole\n## 📋 C · 上下文\nctx\n## ✅ T · 任务\ntask\n## 📤 O · 输出\nout\n## ⚠️ 自检\ncheck");
    expect(r1.coverage).toBeLessThan(8);
    const r2 = lintRcto(PERFECT_RCTO);
    expect(r2.coverage).toBe(8);
  });

  it("warns when T section doesn't start with a verb", () => {
    const noVerbT = `## 🎯 R · 角色
你

## 📋 C · 上下文
ctx

## ✅ T · 任务
some text without verb

## 📤 O · 输出
out

## ⚠️ 自检
check`;
    const r = lintRcto(noVerbT);
    expect(r.issues.some((i) => i.message.includes("T 段开头不像动词"))).toBe(true);
  });

  it("computes score inversely with issues", () => {
    const high = lintRcto(PERFECT_RCTO);
    const low = lintRcto("## 🎯 R\nshort\n");
    expect(high.score).toBeGreaterThan(low.score);
    expect(low.score).toBeLessThan(50);
  });

  it("returns score in [0, 100]", () => {
    const r = lintRcto("garbage no headers at all");
    expect(r.score).toBeGreaterThanOrEqual(0);
    expect(r.score).toBeLessThanOrEqual(100);
  });

  it("includes dimension hint for uncovered dims", () => {
    const r = lintRcto("## 🎯 R · 角色\n你\n## 📋 C · 上下文\nctx\n## ✅ T · 任务\n实现\n## 📤 O · 输出\nout\n## ⚠️ 自检\ncheck");
    // dimensions not covered should appear with hint
    const dimIssue = r.issues.find((i) => i.dimension !== undefined);
    expect(dimIssue).toBeDefined();
    expect(dimIssue!.hint).toBeTruthy();
  });
});
