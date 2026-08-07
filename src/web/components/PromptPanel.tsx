// src/web/components/PromptPanel.tsx
// Mode bar + textarea input + submit + Stop (during streaming) + status.

import { useEffect } from "react";
import { useState } from "react";
import { MODES } from "../lib/api";
import type { ModeGrid } from "../../types";
import { MODE_DESC } from "../lib/i18n";

export function PromptPanel({
  pending,
  streaming,
  hasRCTO,
  onSend,
  onStop,
}: {
  pending: boolean;
  streaming: boolean;
  hasRCTO?: boolean;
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

  // Listen for fill-input events dispatched by App.tsx (quick-action chips)
  useEffect(() => {
    function onFill(e: Event) {
      const detail = (e as CustomEvent<string>).detail ?? "";
      setText(detail);
      // Focus the textarea so the user can keep typing
      const ta = document.querySelector<HTMLTextAreaElement>(".prompt .textarea");
      ta?.focus();
    }
    window.addEventListener("host:fill-input", onFill as EventListener);
    return () =>
      window.removeEventListener("host:fill-input", onFill as EventListener);
  }, []);

  function submit() {
    const trimmed = text.trim();
    if (!trimmed || disabled) return;
    onSend(trimmed, pendingMode ?? undefined);
    setText("");
    setPendingMode(null);
  }

  const placeholder = streaming
    ? "生成中…（按 Esc 或点右侧 ■ 中断）"
    : hasRCTO
      ? "继续完善上一条 R-C-T-O，或开始新需求…（Shift+Enter 换行，Enter 发送）"
      : "输入你的需求…例如「帮我写登录页的 R-C-T-O」（Shift+Enter 换行，Enter 发送）";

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
            title={MODE_DESC[m]}
          >
            {m}
          </button>
        ))}
        {pendingMode && (
          <span className="mode-preview">
            下一条会以 <code>{pendingMode} {MODE_DESC[pendingMode]}</code> 发出
          </span>
        )}
        <button
          className="mode-btn mode-clear"
          disabled={disabled || !pendingMode}
          onClick={() => setPendingMode(null)}
          title="清除选中的模式（让 host 自动判定）"
        >
          ✕
        </button>
      </div>

      <div className="input-row">
        <textarea
          className="textarea"
          rows={2}
          placeholder={placeholder}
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
          <button className="stop" onClick={() => onStop?.()} title="中断流式输出（Esc）">
            ■ 中断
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
