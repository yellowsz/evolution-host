// tests/lock-check.test.ts
import { describe, it, expect } from "vitest";
import {
  checkLockedModuleTouched,
  appendLockConfirmation,
} from "../src/lock-check.js";
import { emptyProfile } from "../src/profile.js";

describe("checkLockedModuleTouched", () => {
  it("returns false when no locked modules", () => {
    const p = emptyProfile();
    expect(checkLockedModuleTouched("改一下 user-management", p).touched).toBe(false);
  });

  it("detects module name + action word", () => {
    const p = {
      ...emptyProfile(),
      locked_modules: [
        {
          name: "user-management",
          version: "1.0",
          files: ["src/user.ts"],
          interfaces: ["POST /users"],
          locked_at: "2026-08-06",
        },
      ],
    };
    const r = checkLockedModuleTouched(
      "我准备给 user-management 加一个手机号字段",
      p,
    );
    expect(r.touched).toBe(true);
    expect(r.module?.name).toBe("user-management");
  });

  it("detects file path mention", () => {
    const p = {
      ...emptyProfile(),
      locked_modules: [
        {
          name: "user-management",
          version: "1.0",
          files: ["src/modules/user/user.entity.ts"],
          interfaces: [],
          locked_at: "2026-08-06",
        },
      ],
    };
    const r = checkLockedModuleTouched(
      "需要修改 src/modules/user/user.entity.ts 加 phone 列",
      p,
    );
    expect(r.touched).toBe(true);
  });

  it("does NOT trigger on plain mention without action", () => {
    const p = {
      ...emptyProfile(),
      locked_modules: [
        {
          name: "user-management",
          version: "1.0",
          files: [],
          interfaces: [],
          locked_at: "2026-08-06",
        },
      ],
    };
    expect(
      checkLockedModuleTouched("user-management 已经做完了", p).touched,
    ).toBe(false);
  });

  it("REGRESSION: cached lowercase module name still matches case-insensitively", () => {
    // After the cache tweak (per-iteration toLowerCase), ASCII module
    // names should still match a reply that uses mixed case.
    const p = {
      ...emptyProfile(),
      locked_modules: [
        {
          name: "UserManagement",
          version: "1.0",
          files: [],
          interfaces: [],
          locked_at: "2026-08-06",
        },
      ],
    };
    const r = checkLockedModuleTouched(
      "我要修改 usermanagement 加个字段",
      p,
    );
    expect(r.touched).toBe(true);
    expect(r.module?.name).toBe("UserManagement");
  });

  it("Chinese module names: cached toLowerCase is a no-op, behaviour identical", () => {
    const p = {
      ...emptyProfile(),
      locked_modules: [
        {
          name: "用户管理",
          version: "1.0",
          files: [],
          interfaces: [],
          locked_at: "2026-08-06",
        },
      ],
    };
    const r1 = checkLockedModuleTouched("修改用户管理模块", p);
    const r2 = checkLockedModuleTouched("修改 用户管理 模块", p); // with whitespace
    expect(r1.touched).toBe(true);
    expect(r2.touched).toBe(true);
    // Without action word should NOT trigger.
    expect(
      checkLockedModuleTouched("用户管理已经做完了", p).touched,
    ).toBe(false);
  });
});

describe("appendLockConfirmation", () => {
  it("appends warning when touched", () => {
    const r = appendLockConfirmation("原回复", {
      touched: true,
      module: {
        name: "x",
        version: "1",
        files: [],
        interfaces: [],
        locked_at: "2026-08-06",
      },
      reason: "测试",
    });
    expect(r).toContain("⚠️");
    expect(r).toContain("x");
  });

  it("returns reply unchanged when not touched", () => {
    const r = appendLockConfirmation("原回复", { touched: false });
    expect(r).toBe("原回复");
  });
});
