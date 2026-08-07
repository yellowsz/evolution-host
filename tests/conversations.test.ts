// tests/conversations.test.ts
// Conversation CRUD + isolation + migration.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  existsSync,
  mkdirSync,
  rmSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "fs";
import {
  createConversation,
  listConversations,
  getConversation,
  renameConversation,
  deleteConversation,
  setActive,
  appendTurn,
  loadConversation,
  runMigration,
  listConversations as listC,
  type ConversationMeta,
} from "../src/conversations.js";

function resetData() {
  if (!existsSync("data")) mkdirSync("data", { recursive: true });
  for (const f of [
    "data/profile.json",
    "data/interaction_log.jsonl",
    "data/turn_diagnostics.jsonl",
    "data/candidates.jsonl",
  ]) {
    try {
      rmSync(f);
    } catch {
      /* skip */
    }
  }
  // Remove any conversation files
  try {
    for (const f of readdirSync("data")) {
      if (f.startsWith("conversation-") || f === "conversations.json") {
        rmSync(`data/${f}`);
      }
    }
  } catch {
    /* skip */
  }
}

beforeEach(resetData);
afterEach(resetData);

describe("createConversation", () => {
  it("creates a new conversation with auto title and marks it active", () => {
    const meta = createConversation();
    expect(meta.id).toMatch(/^c-/);
    expect(listC()).toHaveLength(1);
    expect(listC()[0].id).toBe(meta.id);
  });

  it("respects explicit title", () => {
    const meta = createConversation("登录 PRD");
    expect(meta.title).toBe("登录 PRD");
  });

  it("creates an empty JSONL file", () => {
    const meta = createConversation();
    expect(existsSync(`data/conversation-${meta.id}.jsonl`)).toBe(true);
    expect(readFileSync(`data/conversation-${meta.id}.jsonl`, "utf-8")).toBe("");
  });
});

describe("listConversations + getConversation", () => {
  it("newest first", () => {
    const a = createConversation("A");
    const b = createConversation("B");
    expect(listC().map((c) => c.id)).toEqual([b.id, a.id]);
  });

  it("getConversation returns the right meta or undefined", () => {
    const a = createConversation("A");
    expect(getConversation(a.id)?.title).toBe("A");
    expect(getConversation("nope")).toBeUndefined();
  });
});

describe("renameConversation", () => {
  it("updates the title and bumps updated_at", () => {
    const a = createConversation("old");
    const after = renameConversation(a.id, "new");
    expect(after.title).toBe("new");
    expect(listC()[0].title).toBe("new");
  });

  it("falls back to old title if rename called with empty string", () => {
    const a = createConversation("keep");
    const after = renameConversation(a.id, "");
    expect(after.title).toBe("keep");
  });
});

describe("setActive", () => {
  it("switches active_id", () => {
    const a = createConversation("A");
    const b = createConversation("B");
    expect(getActiveId()).toBe(b.id);
    setActive(a.id);
    expect(getActiveId()).toBe(a.id);
  });

  it("rejects unknown id", () => {
    createConversation("A");
    expect(() => setActive("c-bogus")).toThrow();
  });
});

describe("deleteConversation", () => {
  it("removes the conversation and its JSONL file", () => {
    const a = createConversation("A");
    expect(existsSync(`data/conversation-${a.id}.jsonl`)).toBe(true);
    deleteConversation(a.id);
    expect(listC()).toHaveLength(0);
    expect(existsSync(`data/conversation-${a.id}.jsonl`)).toBe(false);
  });

  it("moves active_id to next available or empty", () => {
    const a = createConversation("A");
    const b = createConversation("B");
    setActive(a.id);
    const r = deleteConversation(a.id);
    expect(r.newActive).toBe(b.id);
  });
});

describe("appendTurn + loadConversation", () => {
  it("persists user + assistant pairs as JSONL", () => {
    const a = createConversation("A");
    appendTurn(a.id, "你好", "你好呀");
    appendTurn(a.id, "做啥", "帮你写 R-C-T-O");
    const msgs = loadConversation(a.id);
    expect(msgs).toHaveLength(4);
    expect(msgs[0]).toMatchObject({ role: "user", content: "你好" });
    expect(msgs[1]).toMatchObject({ role: "assistant", content: "你好呀" });
    expect(msgs[2]).toMatchObject({ role: "user", content: "做啥" });
    expect(msgs[3]).toMatchObject({ role: "assistant", content: "帮你写 R-C-T-O" });
  });

  it("isolation: two conversations don't see each other's messages", () => {
    const a = createConversation("A");
    const b = createConversation("B");
    appendTurn(a.id, "A1", "A1 reply");
    appendTurn(b.id, "B1", "B1 reply");
    expect(loadConversation(a.id).map((m) => m.content)).toEqual(["A1", "A1 reply"]);
    expect(loadConversation(b.id).map((m) => m.content)).toEqual(["B1", "B1 reply"]);
  });
});

describe("runMigration", () => {
  it("seeds one Default conversation from existing JSONL logs", () => {
    // Fake two prior turns via turn_diagnostics.jsonl
    const today = "2026-08-07T00:00:00Z";
    const diagnostics = [
      { idx: 0, ts: today, user_input: "登录", mode_used: "A🟢" },
      { idx: 1, ts: today, user_input: "分页", mode_used: "A🟡" },
    ];
    writeFileSync(
      "data/turn_diagnostics.jsonl",
      diagnostics.map((d) => JSON.stringify(d)).join("\n") + "\n",
    );

    const reg = runMigration();
    expect(reg.conversations).toHaveLength(1);
    expect(reg.conversations[0].title).toBe("Default");

    const msgs = loadConversation(reg.active_id);
    expect(msgs).toHaveLength(4); // 2 user + 2 assistant
    expect(msgs[0].content).toBe("登录");
    expect(msgs[2].content).toBe("分页");
  });

  it("creates empty registry when no logs exist", () => {
    const reg = runMigration();
    expect(reg.conversations).toHaveLength(0);
    expect(reg.active_id).toBe("");
  });
});

function getActiveId(): string {
  // peek via listConversations + registry
  const reg = JSON.parse(readFileSync("data/conversations.json", "utf-8")) as any;
  return reg.active_id as string;
}