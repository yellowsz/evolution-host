// tests/parser.test.ts
import { describe, it, expect } from "vitest";
import {
  parseSedimentCandidates,
  isSedimentConfirmed,
  parseUpdateProposals,
} from "../src/parser.js";

describe("parseSedimentCandidates", () => {
  it("extracts a single candidate in §12.3 format", () => {
    const reply = `Some explanation here.

> 💡 沉淀建议：Prisma 嵌套事务会耗尽连接池
>    分类：踩坑｜可复用范围：所有 Prisma 5.x 项目
>    要写进经验吗？`;
    const c = parseSedimentCandidates(reply);
    expect(c).toHaveLength(1);
    expect(c[0].conclusion).toBe("Prisma 嵌套事务会耗尽连接池");
    expect(c[0].category).toBe("踩坑");
    expect(c[0].scope).toBe("所有 Prisma 5.x 项目");
  });

  it("returns empty when no candidate present", () => {
    expect(parseSedimentCandidates("just a regular reply")).toEqual([]);
  });

  it("handles multiple candidates", () => {
    const reply = `> 💡 沉淀建议：A
>    分类：踩坑｜可复用范围：X 项目
> 💡 沉淀建议：B
>    分类：实践｜可复用范围：Y 项目`;
    const c = parseSedimentCandidates(reply);
    expect(c).toHaveLength(2);
    expect(c[0].conclusion).toBe("A");
    expect(c[1].conclusion).toBe("B");
  });
});

describe("isSedimentConfirmed", () => {
  it("detects confirmation marker", () => {
    const reply = "✅ 提议收到\n(沉淀待写入: EXP-007 标题=X)";
    const r = isSedimentConfirmed(reply);
    expect(r.confirmed).toBe(true);
    expect(r.raw).toContain("EXP-007");
  });

  it("returns false when no marker", () => {
    expect(isSedimentConfirmed("普通回复").confirmed).toBe(false);
  });
});

describe("parseUpdateProposals", () => {
  it("extracts §12.5 update proposal", () => {
    const reply = "💡 EXP-007 需要更新：API 已变更。要更新吗？";
    const u = parseUpdateProposals(reply);
    expect(u).toHaveLength(1);
    expect(u[0].reason).toBe("API 已变更");
  });
});
