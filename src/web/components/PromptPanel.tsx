// src/web/components/PromptPanel.tsx
// Mode bar + textarea input + submit + Stop (during streaming) + status.

import { useEffect } from "react";
import { useState } from "react";
import { MODES } from "../lib/api";
import type { ModeGrid } from "../../types";

export function PromptPanel({
  pending,
  streaming,
  onSend,
  onStop,
}: {
  pending: boolean;
  streaming: boolean;
  onSend: (content: string, mode?: ModeGrid) => void;
  onStop?: () => void;
}) {
  const [text, setText] = useState("");
  const [pendingMode, setPendingMode] = useState<ModeGrid | null>(null);
  const disabled = pending || streaming;

  // Esc cancels streaming
  useEffect(() => {
    if (!streaming) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onStop?.();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [streaming, onStop]);

  function submit() {
    const trimmed = text.trim();
    if (!trimmed || disabled) return;
    onSend(trimmed, pendingMode ?? undefined);
    setText("");
    setPendingMode(null);
  }

  return (
    <div className="prompt">
      <div className="modes">
        <span className="modes-label">模式：</span>
        {MODES.map((m) => (
          <button
            key={m}
            className={`mode-btn${pendingMode === m ? " active" : ""}`}
            disabled={disabled}
            onClick={() =>
              setPendingMode((cur: ModeGrid | null) => (cur === m ? null : m))
            }
            title={`点击后下一次发送会自动加 ${m} 前缀`}
          >
            {m}
          </button>
        ))}
        {pendingMode && (
          <span className="mode-preview">
            下一条会以 <code>{pendingMode} …</code> 发出
          </span>
        )}
        <button
          className="mode-btn mode-clear"
          disabled={disabled || !pendingMode}
          onClick={() => setPendingMode(null)}
        >
          ✕
        </button>
      </div>

      <div className="input-row">
        <textarea
          className="textarea"
          rows={2}
          placeholder={
            streaming
              ? "生成中…（按 Esc 或点右侧 ■ 中断）"
              : "输入消息，Shift+Enter 换行，Enter 发送"
          }
          value={text}
          disabled={disabled}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
        />
        {streaming ? (
          <button
            className="stop"
            onClick={() => onStop?.()}
            title="中断流式输出（Esc）"
          >
            ■ Stop
          </button>
        ) : (
          <button
            className="send"
            disabled={disabled || !text.trim()}
            onClick={submit}
          >
            发送
          </button>
        )}
      </div>
    </div>
  );
}
