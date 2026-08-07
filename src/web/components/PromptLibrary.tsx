// src/web/components/PromptLibrary.tsx
// Right-sidebar tab. Lists every R-C-T-O extracted from assistant replies.
// v2.3: ⭐ toggle to mark as few-shot example; filter tabs.

import { useEffect, useMemo, useState } from "react";
import { api } from "../lib/api";
import type { PromptEntry } from "../../types";

type Filter = "all" | "examples";

export function PromptLibrary() {
  const [entries, setEntries] = useState<PromptEntry[]>([]);
  const [selected, setSelected] = useState<PromptEntry | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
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

  useEffect(() => {
    const ctl = new AbortController();
    fetchEntries(ctl.signal);
    const id = window.setInterval(() => fetchEntries(ctl.signal), 2000);
    return () => {
      ctl.abort();
      window.clearInterval(id);
    };
  }, []);

  const visible = useMemo(
    () => (filter === "examples" ? entries.filter((e) => e.isExample) : entries),
    [entries, filter],
  );
  const exampleCount = useMemo(
    () => entries.filter((e) => e.isExample).length,
    [entries],
  );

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

  async function toggleExample(entry: PromptEntry) {
    try {
      const updated = await api.toggleExample(entry.id, !entry.isExample);
      setEntries((prev) =>
        prev.map((e) => (e.id === entry.id ? updated : e)),
      );
      showToast(
        updated.isExample
          ? "⭐ 已设为范例；下次生成 R-C-T-O 时会被模型参考"
          : "已取消范例标记",
      );
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <div className="prompt-library">
      <div className="prompt-toolbar">
        <span className="prompt-count">
          共 {entries.length} 条 · ⭐ {exampleCount}
        </span>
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

      <div className="prompt-filters">
        <button
          className={`prompt-filter${filter === "all" ? " active" : ""}`}
          onClick={() => setFilter("all")}
        >
          全部 ({entries.length})
        </button>
        <button
          className={`prompt-filter${filter === "examples" ? " active" : ""}`}
          onClick={() => setFilter("examples")}
          title="只有标记为范例（⭐）的 R-C-T-O；host 会把这些注入到 system prompt 让模型参考"
        >
          ⭐ 范例 ({exampleCount})
        </button>
      </div>

      {error && <div className="logs-error">错误：{error}</div>}

      {visible.length === 0 ? (
        <div className="empty">
          {filter === "examples"
            ? "还没有范例。点卡片上的 ⭐ 把好的 R-C-T-O 标记为范例。"
            : "还没提示词。对话中产生 R-C-T-O 后会自动收入这里。"}
        </div>
      ) : (
        <div className="prompt-list">
          {visible.map((e) => (
            <div
              key={e.id}
              className={`prompt-card${e.isExample ? " is-example" : ""}`}
            >
              <div className="prompt-title">
                {e.isExample && <span className="prompt-star">⭐</span>}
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
                  className={`prompt-btn star${e.isExample ? " active" : ""}`}
                  onClick={() => toggleExample(e)}
                  title={
                    e.isExample
                      ? "取消范例标记"
                      : "标记为范例：host 会把这个 R-C-T-O 注入 system prompt 让模型参考（最多 3 条）"
                  }
                >
                  {e.isExample ? "⭐ 已范例" : "☆ 设为范例"}
                </button>
                <button className="prompt-btn" onClick={() => setSelected(e)}>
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
        <PromptModal
          entry={selected}
          onClose={() => setSelected(null)}
          onCopy={copy}
          onToggleExample={() => toggleExample(selected)}
        />
      )}

      {toast && <div className="prompt-toast">{toast}</div>}
    </div>
  );
}

function PromptModal({
  entry,
  onClose,
  onCopy,
  onToggleExample,
}: {
  entry: PromptEntry;
  onClose: () => void;
  onCopy: (e: PromptEntry) => void;
  onToggleExample: () => void;
}) {
  return (
    <div className="prompt-modal-backdrop" onClick={onClose}>
      <div className="prompt-modal" onClick={(e) => e.stopPropagation()}>
        <div className="prompt-modal-head">
          <div className="prompt-modal-title">
            {entry.isExample && <span className="prompt-star">⭐</span>}
            {entry.title || "(无标题)"}
          </div>
          <button className="prompt-modal-close" onClick={onClose} aria-label="关闭">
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
            className={`prompt-btn star${entry.isExample ? " active" : ""}`}
            onClick={onToggleExample}
          >
            {entry.isExample ? "⭐ 取消范例" : "☆ 设为范例"}
          </button>
          <button className="prompt-btn primary" onClick={() => onCopy(entry)}>
            📋 复制全文
          </button>
        </div>
      </div>
    </div>
  );
}

function shortTs(ts: string): string {
  if (!ts) return "·";
  const d = new Date(ts);
  if (isNaN(d.getTime())) return ts;
  return d.toLocaleString();
}
