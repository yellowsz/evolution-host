// src/web/components/ConversationList.tsx
// Left rail conversation list. New / rename / switch / delete / export.

import { useEffect, useRef, useState } from "react";
import type { ConversationMeta } from "../lib/api";

export function ConversationList({
  conversations,
  activeId,
  onNew,
  onSwitch,
  onRename,
  onDelete,
}: {
  conversations: ConversationMeta[];
  activeId: string;
  onNew: () => void;
  onSwitch: (id: string) => void;
  onRename: (id: string, title: string) => void;
  onDelete: (id: string) => void;
}) {
  // open the export endpoint as a download — server sends
  // Content-Disposition: attachment with the .md filename.
  function exportConv(id: string) {
    const a = document.createElement("a");
    a.href = `/api/conversations/${encodeURIComponent(id)}/export.md`;
    a.download = "";
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (editingId && inputRef.current) inputRef.current.focus();
  }, [editingId]);

  function commitRename() {
    if (!editingId) return;
    onRename(editingId, editValue.trim() || "(untitled)");
    setEditingId(null);
    setEditValue("");
  }

  function handleDelete(id: string, title: string) {
    if (!confirm(`删除「${title}」？这条会话将不可恢复。`)) return;
    onDelete(id);
  }

  return (
    <div className="conv-list">
      <div className="conv-head">
        <span className="conv-title">对话</span>
        <button
          className="conv-new"
          onClick={onNew}
          title="新建对话"
          aria-label="new conversation"
        >
          + 新会话
        </button>
      </div>
      <ul>
        {conversations.map((c) => {
          const isActive = c.id === activeId;
          const isEditing = editingId === c.id;
          return (
            <li
              key={c.id}
              className={`conv-item${isActive ? " active" : ""}`}
              onClick={() => {
                if (!isActive && !isEditing) onSwitch(c.id);
              }}
            >
              {isEditing ? (
                <input
                  ref={inputRef}
                  className="conv-edit"
                  value={editValue}
                  onChange={(e) => setEditValue(e.target.value)}
                  onBlur={commitRename}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") commitRename();
                    if (e.key === "Escape") {
                      setEditingId(null);
                      setEditValue("");
                    }
                  }}
                />
              ) : (
                <>
                  <span className="conv-label" title={c.title}>
                    {c.title}
                  </span>
                  {isActive && <span className="conv-active">●</span>}
                  <span className="conv-actions">
                    <button
                      className="conv-act"
                      title="导出为 .md"
                      onClick={(e) => {
                        e.stopPropagation();
                        exportConv(c.id);
                      }}
                    >
                      ↓
                    </button>
                    <button
                      className="conv-act"
                      title="重命名"
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditingId(c.id);
                        setEditValue(c.title);
                      }}
                    >
                      ✎
                    </button>
                    {conversations.length > 1 && (
                      <button
                        className="conv-act"
                        title="删除"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDelete(c.id, c.title);
                        }}
                      >
                        ✕
                      </button>
                    )}
                  </span>
                </>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}