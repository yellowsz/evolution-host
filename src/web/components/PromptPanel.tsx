// src/web/components/PromptPanel.tsx
// v2.3: image attachments. User can click 📎 to pick a PNG/JPG, or
// paste an image from clipboard. Each image is read as a base64 data
// URL and sent to the backend via /api/message's `images` field.

import { useCallback, useEffect, useRef, useState } from "react";
import { MODES, api, type RctoTemplate } from "../lib/api";
import type { ModeGrid } from "../../types";
import { MODE_DESC } from "../lib/i18n";

const MAX_IMAGES = 4;
const MAX_BYTES = 5 * 1024 * 1024; // 5 MB per image
const ACCEPT = "image/png,image/jpeg,image/gif,image/webp";

export function PromptPanel({
  pending,
  streaming,
  hasRCTO,
  activeMode,
  onModeChange,
  onSend,
  onClearPin,
  onStop,
}: {
  pending: boolean;
  streaming: boolean;
  hasRCTO?: boolean;
  /** v2.4: lifted to App so the selection survives mode-switch unmounts. */
  activeMode?: ModeGrid | null;
  onModeChange?: (mode: ModeGrid | null) => void;
  onSend: (content: string, mode?: ModeGrid, images?: string[]) => void;
  onClearPin?: () => void;
  onStop?: () => void;
}) {
  const [text, setText] = useState("");
  const [images, setImages] = useState<string[]>([]);
  const [templates, setTemplates] = useState<RctoTemplate[]>([]);
  const [templateOpen, setTemplateOpen] = useState<RctoTemplate | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const disabled = pending || streaming;

  const setActiveMode = useCallback(
    (next: ModeGrid | null) => onModeChange?.(next),
    [onModeChange],
  );
  const toggleMode = useCallback(
    (m: ModeGrid) => setActiveMode(activeMode === m ? null : m),
    [activeMode, setActiveMode],
  );
  const clearMode = useCallback(() => {
    setActiveMode(null);
    onClearPin?.();
  }, [setActiveMode, onClearPin]);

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

  useEffect(() => {
    // paste-image handler: Ctrl+V anywhere with an image in clipboard
    function onPaste(e: ClipboardEvent) {
      if (disabled) return;
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const it of items) {
        if (it.kind === "file" && it.type.startsWith("image/")) {
          const f = it.getAsFile();
          if (f) handleFile(f);
          e.preventDefault();
          break;
        }
      }
    }
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [disabled]);

  useEffect(() => {
    const ctl = new AbortController();
    api
      .rctoTemplates(ctl.signal)
      .then((r) => setTemplates(r.templates))
      .catch(() => {});
    return () => ctl.abort();
  }, []);

  function handleFile(f: File) {
    if (images.length >= MAX_IMAGES) {
      alert(`最多 ${MAX_IMAGES} 张图片`);
      return;
    }
    if (f.size > MAX_BYTES) {
      alert(`图片超过 ${(MAX_BYTES / 1024 / 1024).toFixed(0)}MB 上限`);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result ?? "");
      if (dataUrl.startsWith("data:image/")) {
        setImages((prev) => [...prev, dataUrl]);
      }
    };
    reader.readAsDataURL(f);
  }

  function onPickFiles(e: React.ChangeEvent<HTMLInputElement>) {
    const files = e.target.files;
    if (!files) return;
    for (let i = 0; i < files.length; i++) handleFile(files[i]);
    e.target.value = ""; // allow re-selecting same file
  }

  function submit() {
    const trimmed = text.trim();
    if ((!trimmed && images.length === 0) || disabled) return;
    onSend(trimmed, activeMode ?? undefined, images.length > 0 ? images : undefined);
    setText("");
    setImages([]);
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
            onClick={() => toggleMode(m)}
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
          onClick={clearMode}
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

      {images.length > 0 && (
        <div className="prompt-images">
          {images.map((src, i) => (
            <div key={i} className="prompt-image">
              <img src={src} alt={`附件 ${i + 1}`} />
              <button
                className="prompt-image-remove"
                onClick={() =>
                  setImages((prev) => prev.filter((_, idx) => idx !== i))
                }
                title="移除"
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      )}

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
        <input
          ref={fileRef}
          type="file"
          accept={ACCEPT}
          multiple
          onChange={onPickFiles}
          style={{ display: "none" }}
        />
        <button
          className="attach-btn"
          disabled={disabled}
          onClick={() => fileRef.current?.click()}
          title={`添加图片（最多 ${MAX_IMAGES} 张；可粘贴 / 点击 / 拖入）`}
        >
          📎
        </button>
        {streaming ? (
          <button className="stop" onClick={() => onStop?.()} title="中断流式输出（Esc）">
            ■ 中断
          </button>
        ) : (
          <button
            className="send"
            disabled={disabled || (!text.trim() && images.length === 0)}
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
