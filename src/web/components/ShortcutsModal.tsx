// src/web/components/ShortcutsModal.tsx
// v2.3: keyboard shortcut help. Press ? to open.

import { useEffect } from "react";

export interface ShortcutDef {
  keys: string[];
  desc: string;
}

export const SHORTCUTS: ShortcutDef[] = [
  { keys: ["?"], desc: "打开 / 关闭快捷键面板" },
  { keys: ["1"], desc: "切换到 A🟢 询问·学习" },
  { keys: ["2"], desc: "切换到 A🟡 询问·行动" },
  { keys: ["3"], desc: "切换到 B🟢 直接·学习" },
  { keys: ["4"], desc: "切换到 B🟡 直接·行动" },
  { keys: ["0"], desc: "清除模式锁定（回到自优化接管）" },
  { keys: ["Ctrl", "K"], desc: "聚焦输入框" },
  { keys: ["Ctrl", "Enter"], desc: "发送消息" },
  { keys: ["Shift", "Enter"], desc: "在输入框内换行" },
  { keys: ["Esc"], desc: "中断流式输出" },
  { keys: ["Ctrl", "/"], desc: "切换暗色 / 浅色主题" },
];

export function ShortcutsModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="settings-backdrop" onClick={onClose}>
      <div
        className="settings-modal shortcuts-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="settings-head">
          <h2>⌨ 快捷键</h2>
          <button className="settings-close" onClick={onClose} aria-label="关闭">
            ✕
          </button>
        </div>
        <div className="settings-body shortcuts-body">
          {SHORTCUTS.map((s, i) => (
            <div key={i} className="shortcut-row">
              <span className="shortcut-keys">
                {s.keys.map((k, j) => (
                  <kbd key={j}>{k}</kbd>
                ))}
              </span>
              <span className="shortcut-desc">{s.desc}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * Global keyboard handler. Call once in App. Returns cleanup fn.
 */
export function installKeyboardShortcuts(handlers: {
  onModeDigit: (n: 0 | 1 | 2 | 3 | 4) => void;
  onShowShortcuts: () => void;
  onFocusInput: () => void;
  onSend: () => void;
  onToggleTheme: () => void;
}): () => void {
  function isTypingInForm(e: KeyboardEvent): boolean {
    const t = e.target as HTMLElement | null;
    if (!t) return false;
    const tag = t.tagName?.toLowerCase();
    return (
      tag === "input" ||
      tag === "textarea" ||
      tag === "select" ||
      t.isContentEditable === true
    );
  }

  function onKey(e: KeyboardEvent) {
    const mod = e.ctrlKey || e.metaKey;
    // ? — always works (even in input, since input rarely types ?)
    if (e.key === "?" && !mod) {
      e.preventDefault();
      handlers.onShowShortcuts();
      return;
    }
    // Mode digits — only when NOT typing (don't intercept input)
    if (
      !isTypingInForm(e) &&
      !mod &&
      ["0", "1", "2", "3", "4"].includes(e.key)
    ) {
      e.preventDefault();
      handlers.onModeDigit(parseInt(e.key, 10) as 0 | 1 | 2 | 3 | 4);
      return;
    }
    // Ctrl+K — focus input (works everywhere)
    if (mod && e.key.toLowerCase() === "k") {
      e.preventDefault();
      handlers.onFocusInput();
      return;
    }
    // Ctrl+Enter — send (works in textarea)
    if (mod && e.key === "Enter") {
      e.preventDefault();
      handlers.onSend();
      return;
    }
    // Ctrl+/ — toggle theme
    if (mod && e.key === "/") {
      e.preventDefault();
      handlers.onToggleTheme();
      return;
    }
  }
  window.addEventListener("keydown", onKey);
  return () => window.removeEventListener("keydown", onKey);
}
