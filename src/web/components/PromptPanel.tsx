// src/web/components/PromptPanel.tsx
// Mode bar + textarea input + submit + Stop (during streaming) + status.
//
// v2.2: modes are STICKY. Once the user clicks A🟢 (or any mode), it
// stays active for subsequent messages until they click another mode or
// the clear ✕ button. The pinned mode also survives page reload because
// the server persists profile.pinned_mode.

import { useEffect } from "react";
import { useState } from "react";
import { MODES } from "../lib/api";
import type { ModeGrid } from "../../types";
import { MODE_DESC } from "../lib/i18n";

export function PromptPanel({
  pending,
  streaming,
  hasRCTO,
  defaultMode,
  onSend,
  onStop,
}: {
  pending: boolean;
  streaming: boolean;
  hasRCTO?: boolean;
  /** Initial mode (e.g. profile.pinned_mode from /api/state). null = no pin. */
  defaultMode?: ModeGrid | null;
  onSend: (content: string, mode?: ModeGrid) => void;
  onStop?: () => void;
}) {
  const [activeMode, setActiveMode] = useState<ModeGrid | null>(
    defaultMode ?? null,
  );
  const [text, setText] = useState("");
  const disabled = pending || streaming;

  // Sync local state with prop (e.g. after a /api/state refresh following
  // self-optimize or a settings change).
  useEffect(() => {
    setActiveMode(defaultMode ?? null);
  }, [defaultMode]);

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
    onSend(trimmed, activeMode ?? undefined);
    // v2.2: do NOT reset activeMode here — the user's choice is sticky
    // until they pick another mode or hit ✕.
    setText("");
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
            className={`mode-btn${activeMode === m ? " active pinned" : ""}`}
            disabled={disabled}
            onClick={() => setActiveMode((cur) => (cur === m ? null : m))}
            title={MODE_DESC[m]}
          >
            {m}
          </button>
        ))}
        {activeMode && (
          <span className="mode-preview">
            📌 已锁定 <code>{activeMode}</code> ·{" "}
            <span className="mode-preview-desc">{MODE_DESC[activeMode]}</span>
          </span>
        )}
        <button
          className="mode-btn mode-clear"
          disabled={disabled || !activeMode}
          onClick={() => setActiveMode(null)}
          title="解除锁定，让系统根据行为自动判定模式（自优化会接管）"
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
