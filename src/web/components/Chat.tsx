// src/web/components/Chat.tsx
// Bubble list with auto-scroll. Markdown-rendered assistant bubbles.
// When `streaming` is set, an extra in-progress bubble is rendered
// at the bottom and updated via state (Phase B).
//
// Each bubble has a "Copy" button (top-right, on hover). Pass
// `onFeedback` to enable 👍/👎 on assistant bubbles (Phase C polish).

import { useEffect, useRef, useState } from "react";
import type { ChatMessage } from "../lib/api";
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
        <pre className="content">{msg.content}</pre>
      ) : (
        <div className="content md-content">
          <Markdown>{msg.content}</Markdown>
        </div>
      )}
    </div>
  );
}
