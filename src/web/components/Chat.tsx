// src/web/components/Chat.tsx
// Bubble list with auto-scroll. Markdown-rendered assistant bubbles.
// When `streaming` is set, an extra in-progress bubble is rendered
// at the bottom and updated via state (Phase B).
//
// Each bubble has a "Copy" button (top-right, on hover). Pass
// `onFeedback` to enable 👍/👎 on assistant bubbles (Phase C polish).

import { useEffect, useRef, useState } from "react";
import type { ChatMessage, RctoDiff, LintResult } from "../lib/api";
import { Markdown } from "./Markdown";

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

  function copy() {
    try {
      navigator.clipboard.writeText(msg.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1200);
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
          title="复制"
          onClick={copy}
        >
          {copied ? "✓" : "⧉"}
        </button>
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
          <Markdown>{msg.content}</Markdown>
          {msg.rctoLint && <RctoLintView lint={msg.rctoLint} />}
          {msg.rctoDiff && <RctoDiffView diff={msg.rctoDiff} />}
        </div>
      )}
    </div>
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
