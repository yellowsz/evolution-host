// src/web/components/PromptPanel.tsx
// Mode bar + textarea input + submit + Stop (during streaming) + status.
//
// v2.2: modes are STICKY. Once the user clicks A🟢 (or any mode), it
// stays active for subsequent messages until they click another mode or
// the clear ✕ button. The pinned mode also survives page reload because
// the server persists profile.pinned_mode.

import { useEffect } from "react";
import { useState } from "react";
import { MODES, api, type RctoTemplate } from "../lib/api";
import type { ModeGrid } from "../../types";
import { MODE_DESC } from "../lib/i18n";

export function PromptPanel({
  pending,
  streaming,
  hasRCTO,
  defaultMode,
  onSend,
  onClearPin,
  onStop,
}: {
  pending: boolean;
  streaming: boolean;
  hasRCTO?: boolean;
  /** Initial mode (e.g. pinned_mode of active conv from /api/state). */
  defaultMode?: ModeGrid | null;
  onSend: (content: string, mode?: ModeGrid) => void;
  onClearPin?: () => void;
  onStop?: () => void;
}) {
  const [activeMode, setActiveMode] = useState<ModeGrid | null>(
    defaultMode ?? null,
  );
  const [text, setText] = useState("");
  const [templates, setTemplates] = useState<RctoTemplate[]>([]);
  const [templateOpen, setTemplateOpen] = useState<RctoTemplate | null>(null);
  const disabled = pending || streaming;

  // Load built-in templates once on mount
  useEffect(() => {
    const ctl = new AbortController();
    api
      .rctoTemplates(ctl.signal)
      .then((r) => setTemplates(r.templates))
      .catch(() => {
        /* ignore */
      });
    return () => ctl.abort();
  }, []);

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
    // v2.3: do NOT reset activeMode here — the per-conv pin keeps the
    // mode sticky for next message too.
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
          onClick={() => {
            setActiveMode(null);
            onClearPin?.();
          }}
          title="解除本会话的模式锁定；自优化会接管并按信号切档"
        >
          ✕
        </button>
        {templates.length > 0 && (
          <button
            className="template-btn"
            disabled={disabled}
            onClick={() => setTemplateOpen(templates[0])}
            title="从 R-C-T-O 模板开始：预置 API 设计 / UI 组件 / DB schema / 数据流水线 / CI 流水线 5 种"
          >
            📋 模板
          </button>
        )}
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

      {templateOpen && (
        <TemplatePickerModal
          templates={templates}
          current={templateOpen}
          onPick={setTemplateOpen}
          onCancel={() => setTemplateOpen(null)}
          onApply={(filled) => {
            setText(filled);
            const ta = document.querySelector<HTMLTextAreaElement>(".prompt .textarea");
            ta?.focus();
            setTemplateOpen(null);
          }}
        />
      )}
    </div>
  );
}

// ─── Template Picker Modal ──────────────────────────────────────

function TemplatePickerModal({
  templates,
  current,
  onPick,
  onCancel,
  onApply,
}: {
  templates: RctoTemplate[];
  current: RctoTemplate;
  onPick: (t: RctoTemplate) => void;
  onCancel: () => void;
  onApply: (filled: string) => void;
}) {
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(current.variables.map((v) => [v.key, ""])),
  );

  function fill(): string {
    return current.body.replace(/\{\{([A-Z_][A-Z0-9_]*)\}\}/g, (_, k: string) =>
      values[k]?.trim() ? values[k].trim() : `{{${k}}}`,
    );
  }

  function apply() {
    onApply(fill());
  }

  return (
    <div className="settings-backdrop" onClick={onCancel}>
      <div
        className="settings-modal template-picker"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="settings-head">
          <h2>📋 R-C-T-O 模板</h2>
          <button className="settings-close" onClick={onCancel} aria-label="关闭">
            ✕
          </button>
        </div>

        <div className="settings-body">
          <div className="template-list">
            {templates.map((t) => (
              <button
                key={t.id}
                className={`template-item${current.id === t.id ? " active" : ""}`}
                onClick={() => {
                  onPick(t);
                  setValues(
                    Object.fromEntries(t.variables.map((v) => [v.key, ""])),
                  );
                }}
              >
                <div className="template-item-title">{t.title}</div>
                <div className="template-item-desc">{t.description}</div>
              </button>
            ))}
          </div>

          <div className="template-form">
            <h3>{current.title}</h3>
            <p className="template-help">{current.description}</p>
            {current.variables.length === 0 ? (
              <div className="template-help">此模板无变量。</div>
            ) : (
              current.variables.map((v) => (
                <div className="settings-section" key={v.key}>
                  <label className="settings-label">
                    <code>{v.key}</code>
                  </label>
                  <input
                    type="text"
                    className="settings-input"
                    placeholder={v.description}
                    value={values[v.key] ?? ""}
                    onChange={(e) =>
                      setValues((s) => ({ ...s, [v.key]: e.target.value }))
                    }
                  />
                  <div className="settings-help">{v.description}</div>
                </div>
              ))
            )}
            <details className="template-preview">
              <summary>预览（填充后）</summary>
              <pre>{fill()}</pre>
            </details>
          </div>
        </div>

        <div className="settings-foot">
          <button className="settings-btn secondary" onClick={onCancel}>
            取消
          </button>
          <button className="settings-btn primary" onClick={apply}>
            填入输入框
          </button>
        </div>
      </div>
    </div>
  );
}
