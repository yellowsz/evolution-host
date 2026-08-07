// src/web/components/PromptLibrary.tsx
// Right-sidebar tab. Lists every R-C-T-O extracted from assistant replies.
// Each card: title, mode, scenario snippet, timestamp, [Copy/View/Delete].
// "Export all" downloads /api/prompts/export.md as a markdown attachment.

import { useEffect, useState } from "react";
import { api } from "../lib/api";
import type { PromptEntry } from "../../types";

export function PromptLibrary() {
  const [entries, setEntries] = useState<PromptEntry[]>([]);
  const [selected, setSelected] = useState<PromptEntry | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchEntries = async (signal?: AbortSignal) => {
    try {
      const r = await api.prompts(signal);
      setEntries(r.entries);
      setError(null);
    } catch (e) {
      if ((e as Error).name !== "AbortError") {
        setError((e as Error).message);
      }
    }
  };

  // Poll on mount + every 2s (small file; polling matches other tabs).
  useEffect(() => {
    const ctl = new AbortController();
    fetchEntries(ctl.signal);
    const id = window.setInterval(() => fetchEntries(ctl.signal), 2000);
    return () => {
      ctl.abort();
      window.clearInterval(id);
    };
  }, []);

  function showToast(msg: string) {
    setToast(msg);
    window.setTimeout(() => setToast(null), 1500);
  }

  async function copy(entry: PromptEntry) {
    try {
      await navigator.clipboard.writeText(entry.body);
      showToast(`已复制 ${entry.body.length} 字到剪贴板`);
    } catch {
      showToast("复制失败：剪贴板不可用");
    }
  }

  async function del(id: string) {
    if (!confirm("删除这条提示词？")) return;
    try {
      await api.deletePrompt(id);
      setEntries((prev) => prev.filter((e) => e.id !== id));
      if (selected?.id === id) setSelected(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function clearAll() {
    if (!confirm(`清空全部 ${entries.length} 条提示词？此操作不可恢复。`)) return;
    try {
      await api.clearPrompts();
      setEntries([]);
      setSelected(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <div className="prompt-library">
      <div className="prompt-toolbar">
        <span className="prompt-count">共 {entries.length} 条</span>
        <div className="prompt-toolbar-actions">
          <a
            className="prompt-btn"
            href={api.exportPromptsUrl()}
            download
            title="导出全部为 markdown"
          >
            📥 导出全部
          </a>
          {entries.length > 0 && (
            <button className="prompt-btn danger" onClick={clearAll}>
              🧹 清空
            </button>
          )}
        </div>
      </div>

      {error && <div className="logs-error">error: {error}</div>}

      {entries.length === 0 ? (
        <div className="empty">
          还没提示词。对话中产生 R-C-T-O 后会自动收入这里。
        </div>
      ) : (
        <div className="prompt-list">
          {entries.map((e) => (
            <div key={e.id} className="prompt-card">
              <div className="prompt-title">
                {e.title || "(无标题)"}
                {e.updatedAt > e.createdAt && (
                  <span className="prompt-dedupe" title="去重：原条目已更新">
                    📌 已更新
                  </span>
                )}
              </div>
              <div className="prompt-meta">
                <span className="mode" data-mode={e.mode}>
                  {e.mode || "—"}
                </span>
                <span className="ts">{shortTs(e.createdAt)}</span>
                {e.scenario && (
                  <span className="scenario" title={e.scenario}>
                    {e.scenario.slice(0, 30)}
                    {e.scenario.length > 30 ? "…" : ""}
                  </span>
                )}
              </div>
              <div className="prompt-actions">
                <button className="prompt-btn primary" onClick={() => copy(e)}>
                  📋 复制
                </button>
                <button
                  className="prompt-btn"
                  onClick={() => setSelected(e)}
                >
                  👁 查看
                </button>
                <button className="prompt-btn danger" onClick={() => del(e.id)}>
                  🗑 删除
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {selected && (
        <PromptModal entry={selected} onClose={() => setSelected(null)} onCopy={copy} />
      )}

      {toast && <div className="prompt-toast">{toast}</div>}
    </div>
  );
}

// ─── Modal ─────────────────────────────────────────────────────

function PromptModal({
  entry,
  onClose,
  onCopy,
}: {
  entry: PromptEntry;
  onClose: () => void;
  onCopy: (e: PromptEntry) => void;
}) {
  return (
    <div className="prompt-modal-backdrop" onClick={onClose}>
      <div className="prompt-modal" onClick={(e) => e.stopPropagation()}>
        <div className="prompt-modal-head">
          <div className="prompt-modal-title">
            {entry.title || "(无标题)"}
          </div>
          <button className="prompt-modal-close" onClick={onClose}>
            ✕
          </button>
        </div>
        <div className="prompt-modal-meta">
          <span className="mode" data-mode={entry.mode}>
            {entry.mode || "—"}
          </span>
          <span>{shortTs(entry.createdAt)}</span>
          {entry.scenario && <span>{entry.scenario}</span>}
        </div>
        <div className="prompt-modal-body">
          <pre className="prompt-modal-text">{entry.body}</pre>
        </div>
        <div className="prompt-modal-foot">
          <button
            className="prompt-btn primary"
            onClick={() => onCopy(entry)}
          >
            📋 复制全文
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── helpers ───────────────────────────────────────────────────

function shortTs(ts: string): string {
  if (!ts) return "·";
  const d = new Date(ts);
  if (isNaN(d.getTime())) return ts;
  return d.toLocaleString();
}