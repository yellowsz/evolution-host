// src/web/components/Chat.tsx
// Bubble list with auto-scroll. Markdown-rendered assistant bubbles.
// When `streaming` is set, an extra in-progress bubble is rendered
// at the bottom and updated via state (Phase B).
//
// Each bubble has a "Copy" button (top-right, on hover). Pass
// `onFeedback` to enable 👍/👎 on assistant bubbles (Phase C polish).
//
// v2.4: when an assistant bubble contains an R-C-T-O block, render
// it inside a highlighted "可交付提示词" frame with a dedicated
// "📋 复制可用提示词" button that copies ONLY the R-C-T-O body
// (no teaching / explanations). This makes the deliverable obvious
// and one-click portable to other LLMs.

import { useEffect, useRef, useState } from "react";
import type { ChatMessage, RctoDiff, LintResult } from "../lib/api";
import { Markdown } from "./Markdown";

/**
 * Extract the R-C-T-O block (Role → 自检清单 inclusive) from a
 * generated reply. Mirrors the server-side `extractRCTO` in
 * `src/prompt-library.ts` so the frontend shows exactly the same
 * slice that gets saved to the prompt library.
 */
function extractRctoBody(content: string): string | null {
  const startRe = /^## 🎯 R · 角色\s*$/m;
  const endRe = /^## ⚠️ (?:自检|自检清单)\s*$/m;
  const startMatch = startRe.exec(content);
  if (!startMatch) return null;
  const tail = content.slice(startMatch.index + 1);
  const endMatch = endRe.exec(tail);
  if (!endMatch) return null;
  const endAbs =
    startMatch.index + 1 + endMatch.index + endMatch[0].length;
  return content.slice(startMatch.index, endAbs).trim();
}

export function Chat({
  messages,
  pending,
  streaming,
  onFeedback,
}: {
  messages: ChatMessage[];
  pending: boolean;
  streaming: { content: string; startedAt: number } | null;
  onFeedback?: (msgIndex: number, kind: "positive" | "negative") => void;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (ref.current) {
      ref.current.scrollTop = ref.current.scrollHeight;
    }
  }, [messages, pending, streaming]);

  return (
    <div className="chat" ref={ref}>
      {messages.length === 0 && !pending && !streaming && (
        <div className="empty">
          发送消息开始对话；右上角「⚙ 模型设置」可切换 DeepSeek / Anthropic / Mock。
        </div>
      )}
      {messages.map((m, i) => (
        <Bubble
          key={i}
          msg={m}
          index={i}
          onFeedback={m.role === "assistant" ? onFeedback : undefined}
        />
      ))}
      {pending && !streaming && (
        <div className="bubble assistant pending">
          <div className="role">助手</div>
          <div className="content md-content">
            <Markdown>…</Markdown>
          </div>
        </div>
      )}
      {streaming && (
        <div
          key={`stream-${streaming.startedAt}`}
          className="bubble assistant streaming"
        >
          <div className="role">助手</div>
          <div className="content md-content">
            <Markdown>{streaming.content || "…"}</Markdown>
            <span className="cursor">▍</span>
          </div>
        </div>
      )}
    </div>
  );
}

function Bubble({
  msg,
  index,
  onFeedback,
}: {
  msg: ChatMessage;
  index: number;
  onFeedback?: (i: number, kind: "positive" | "negative") => void;
}) {
  const [copied, setCopied] = useState(false);
  const [rctoCopied, setRctoCopied] = useState(false);

  function copy() {
    try {
      navigator.clipboard.writeText(msg.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1200);
    } catch {
      /* clipboard unavailable */
    }
  }

  // v2.4: when the assistant message contains an R-C-T-O block, we
  // extract just that body and offer a dedicated "📋 复制可用提示词"
  // button. The slice mirrors what the prompt library stores, so
  // copy → paste into any LLM works as a portable prompt.
  const rctoBody =
    msg.role === "assistant" ? extractRctoBody(msg.content) : null;

  function copyRcto() {
    if (!rctoBody) return;
    try {
      navigator.clipboard.writeText(rctoBody);
      setRctoCopied(true);
      window.setTimeout(() => setRctoCopied(false), 1500);
    } catch {
      /* clipboard unavailable */
    }
  }

  return (
    <div className={`bubble ${msg.role}`}>
      <div className="role">
        {msg.role === "user" ? "你" : "助手"}
        <button
          className="bubble-act"
          title="复制整条消息"
          onClick={copy}
        >
          {copied ? "✓ 已复制" : "⧉ 复制"}
        </button>
        {rctoBody && (
          <button
            className="bubble-act bubble-act-rcto"
            title="只复制 R-C-T-O 提示词主体（不含教学/拆解），可直接粘贴到任意 LLM 使用"
            onClick={copyRcto}
          >
            {rctoCopied ? "✓ 已复制提示词" : "📋 复制可用提示词"}
          </button>
        )}
        {onFeedback && (
          <>
            <button
              className="bubble-act"
              title="赞"
              onClick={() => onFeedback(index, "positive")}
            >
              👍
            </button>
            <button
              className="bubble-act"
              title="踩"
              onClick={() => onFeedback(index, "negative")}
            >
              👎
            </button>
          </>
        )}
      </div>
      {msg.role === "user" ? (
        <>
          {msg.images && msg.images.length > 0 && (
            <div className="bubble-images">
              {msg.images.map((src, i) => (
                <img key={i} src={src} alt={`附件 ${i + 1}`} />
              ))}
            </div>
          )}
          <pre className="content">{msg.content}</pre>
        </>
      ) : (
        <div className="content md-content">
          {rctoBody ? (
            <RctoDeliverable body={rctoBody} fullContent={msg.content} />
          ) : (
            <Markdown>{msg.content}</Markdown>
          )}
          {msg.rctoLint && <RctoLintView lint={msg.rctoLint} />}
          {msg.rctoDiff && <RctoDiffView diff={msg.rctoDiff} />}
        </div>
      )}
    </div>
  );
}

/**
 * v2.4: visually highlight the R-C-T-O block inside an assistant
 * message so the user can immediately see "this is the deliverable".
 * Renders the R-C-T-O body inside a styled frame, then renders the
 * post-R-C-T-O content (teaching / explanations) below it.
 */
function RctoDeliverable({
  body,
  fullContent,
}: {
  body: string;
  fullContent: string;
}) {
  const endRe = /^## ⚠️ (?:自检|自检清单)\s*$/m;
  const startRe = /^## 🎯 R · 角色\s*$/m;
  const startMatch = startRe.exec(fullContent);
  const tail = startMatch ? fullContent.slice(startMatch.index + 1) : "";
  const endMatch = endRe.exec(tail);
  const endAbs =
    startMatch && endMatch
      ? startMatch.index + 1 + endMatch.index + endMatch[0].length
      : -1;
  const after = endAbs >= 0 ? fullContent.slice(endAbs).trim() : "";

  return (
    <>
      <div className="rcto-deliverable">
        <div className="rcto-deliverable-head">
          <span className="rcto-deliverable-tag">🎯 可直接交付的提示词</span>
          <span className="rcto-deliverable-hint">
            这是「给其他大模型」用的产物；下面的拆解是给你（人）看的。
          </span>
        </div>
        <div className="rcto-deliverable-body">
          <Markdown>{body}</Markdown>
        </div>
      </div>
      {after && (
        <div className="rcto-after">
          <div className="rcto-after-head">💡 教学 / 拆解（人看，不复制）</div>
          <Markdown>{after}</Markdown>
        </div>
      )}
    </>
  );
}

/** v2.3.2: R-C-T-O quality score + issue list. */
function RctoLintView({ lint }: { lint: LintResult }) {
  const [open, setOpen] = useState(true);
  const tone =
    lint.score >= 90 ? "ok" : lint.score >= 70 ? "warn" : "bad";
  const toneLabel =
    lint.score >= 90
      ? "优秀"
      : lint.score >= 70
        ? "可用"
        : lint.score >= 50
          ? "需改进"
          : "差";
  return (
    <details
      className={`rcto-lint rcto-lint-${tone}`}
      open={open}
      onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}
    >
      <summary>
        🎯 R-C-T-O 质量：<b>{lint.score}</b> 分（{toneLabel}） · 8 维覆盖{" "}
        <b>{lint.coverage}/8</b> · {lint.issues.length} 条建议
      </summary>
      <div className="rcto-lint-body">
        {lint.issues.length === 0 ? (
          <div className="rcto-lint-empty">
            ✓ 没有发现问题。这条 R-C-T-O 可以放心使用。
          </div>
        ) : (
          <ul>
            {lint.issues.map((i, idx) => (
              <li key={idx} className={`rcto-lint-issue rcto-lint-${i.severity}`}>
                <span className={`rcto-lint-badge rcto-lint-badge-${i.severity}`}>
                  {i.severity === "error"
                    ? "错误"
                    : i.severity === "warn"
                      ? "警告"
                      : "提示"}
                </span>
                <div>
                  <div className="rcto-lint-msg">{i.message}</div>
                  {i.hint && <div className="rcto-lint-hint">💡 {i.hint}</div>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </details>
  );
}

/** v2.3: collapsible line-by-line diff between current and previous R-C-T-O. */
function RctoDiffView({ diff }: { diff: RctoDiff }) {
  const [open, setOpen] = useState(true);
  const { added, removed } = diff.summary;
  if (added === 0 && removed === 0) return null;
  return (
    <details
      className="rcto-diff"
      open={open}
      onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}
    >
      <summary>
        📊 R-C-T-O 改动：<span className="diff-added">+{added}</span>{" "}
        <span className="diff-removed">-{removed}</span> 行
      </summary>
      <div className="rcto-diff-body">
        {diff.lines.map((l, i) => (
          <div
            key={i}
            className={`rcto-diff-line rcto-diff-${l.kind}`}
          >
            <span className="rcto-diff-marker">
              {l.kind === "added" ? "+" : l.kind === "removed" ? "-" : " "}
            </span>
            <span className="rcto-diff-text">{l.text || " "}</span>
          </div>
        ))}
      </div>
    </details>
  );
}
