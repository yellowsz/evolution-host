// src/web/App.tsx
// Top-level layout: chat column + sidebar with tabs.
// Phase 2: status bar + settings modal + mode display.
// v2.3: theme toggle (dark/light/auto).
// v2.4: two top-level modes — "📝 提示词模式" (original, framework-driven)
//       and "💬 聊天模式" (free chat, no framework). The two modes keep
//       independent message state and independent backend endpoints; the
//       active mode is persisted in localStorage.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Chat } from "./components/Chat";
import { LogTabs } from "./components/LogTabs";
import { PromptPanel } from "./components/PromptPanel";
import { ConversationList } from "./components/ConversationList";
import { SettingsModal } from "./components/SettingsModal";
import { ShortcutsModal, installKeyboardShortcuts } from "./components/ShortcutsModal";
import {
  api,
  type ChatMessage,
  type ApiState,
  type TurnResult,
  type ModeGrid,
  type ConversationMeta,
} from "./lib/api";
import { MODE_DESC } from "./lib/i18n";

type Theme = "auto" | "light" | "dark";
type AppMode = "prompt" | "chat";

function readStoredTheme(): Theme {
  if (typeof window === "undefined") return "auto";
  const v = window.localStorage.getItem("host:theme");
  return v === "light" || v === "dark" ? v : "auto";
}

function readStoredMode(): AppMode {
  if (typeof window === "undefined") return "prompt";
  const v = window.localStorage.getItem("host:appMode");
  return v === "prompt" || v === "chat" ? v : "prompt";
}

function applyTheme(t: Theme) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (t === "auto") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", t);
}

// Markers that indicate an assistant message contains a R-C-T-O block.
// Used to decide whether to show the "继续完善" hint above the input.
const RCTO_MARKERS = ["## 🎯 R", "## 🎯R"];

function lastMessageHasRCTO(messages: ChatMessage[]): boolean {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role === "assistant") {
      const c = messages[i].content;
      return RCTO_MARKERS.some((m) => c.includes(m));
    }
  }
  return false;
}

// ─── Lightweight chat input (used only in 💬 chat mode) ──────────
// v2.4: stripped-down version of PromptPanel — no mode-lock buttons,
// no R-C-T-O templates, no `继续完善` chips. Image attachments ARE
// supported (same DataTransfer / clipboard path as prompt mode).
const MAX_IMAGES = 4;
const MAX_BYTES = 5 * 1024 * 1024;
const ACCEPT = "image/png,image/jpeg,image/gif,image/webp";

function ChatInput({
  pending,
  streaming,
  onSend,
  onStop,
}: {
  pending: boolean;
  streaming: boolean;
  onSend: (content: string, images?: string[]) => void;
  onStop?: () => void;
}) {
  const [text, setText] = useState("");
  const [images, setImages] = useState<string[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  const disabled = pending || streaming;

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
    e.target.value = "";
  }

  function submit() {
    const trimmed = text.trim();
    if ((!trimmed && images.length === 0) || disabled) return;
    onSend(trimmed, images.length > 0 ? images : undefined);
    setText("");
    setImages([]);
  }

  const placeholder = streaming
    ? "生成中…（按 Esc 或点右侧 ■ 中断）"
    : "说点什么吧…（Shift+Enter 换行，Enter 发送）";

  return (
    <div className="prompt chat-input">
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
    </div>
  );
}

export function App() {
  const [appMode, setAppMode] = useState<AppMode>(() => readStoredMode());

  // ── prompt-mode state (preserved from v2.3) ─────────────────────
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [state, setState] = useState<ApiState | null>(null);
  const [conversations, setConversations] = useState<ConversationMeta[]>([]);
  const [activeId, setActiveId] = useState<string>("");
  const [bumpLogs, setBumpLogs] = useState(0);
  const [pending, setPending] = useState(false);
  const [streaming, setStreaming] = useState<{
    content: string;
    startedAt: number;
  } | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [theme, setTheme] = useState<Theme>(() => readStoredTheme());
  const [needsKey, setNeedsKey] = useState(false);
  const streamHandleRef = useRef<{ cancel: () => void } | null>(null);

  // v2.4: prompt-mode sub-mode selection (A🟢 / A🟡 / B🟢 / B🟡).
  // Lifted out of PromptPanel so the click survives the unmount that
  // happens when the user toggles to 💬 chat mode and back.
  // Server-synced via the `pinnedMode` field of /api/state: on a
  // successful send the server pins our choice and we mirror it here;
  // on a server-driven unpin / conversation switch we mirror that too.
  const [promptActiveMode, setPromptActiveMode] = useState<ModeGrid | null>(null);
  useEffect(() => {
    // When the server reports a pinned mode (or no pin), accept it as
    // ground truth — covers: boot, conversation switch, server-driven
    // unpin via handleUnpinMode, profile.mode_grid reset.
    setPromptActiveMode(state?.pinnedMode ?? null);
  }, [state?.pinnedMode]);

  // ── chat-mode state (independent) ───────────────────────────────
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatPending, setChatPending] = useState(false);
  const [chatStreaming, setChatStreaming] = useState<{
    content: string;
    startedAt: number;
  } | null>(null);
  const chatStreamHandleRef = useRef<{ cancel: () => void } | null>(null);

  // v2.3.3: on boot, check whether the user has a real provider key.
  useEffect(() => {
    const ctl = new AbortController();
    api
      .requiresProviderKey(ctl.signal)
      .then((r) => {
        if (r.needsKey) {
          setNeedsKey(true);
          setSettingsOpen(true);
        }
      })
      .catch(() => {
        /* server not up yet; user can manually open settings */
      });
    return () => ctl.abort();
  }, []);

  useEffect(() => {
    applyTheme(theme);
    if (typeof window !== "undefined") {
      window.localStorage.setItem("host:theme", theme);
    }
  }, [theme]);

  // v2.4: persist active mode
  useEffect(() => {
    if (typeof window !== "undefined") {
      window.localStorage.setItem("host:appMode", appMode);
    }
    // Tell <html> so CSS can re-layout side columns in chat mode.
    if (typeof document !== "undefined") {
      document.documentElement.setAttribute("data-app-mode", appMode);
    }
  }, [appMode]);

  const cycleTheme = useCallback(() => {
    setTheme((t) => (t === "auto" ? "light" : t === "light" ? "dark" : "auto"));
  }, []);

  const hasRCTO = useMemo(() => lastMessageHasRCTO(messages), [messages]);

  // Boot: hydrate conversations, history, state (prompt mode).
  useEffect(() => {
    const ctl = new AbortController();
    void (async () => {
      try {
        const convsResp = await api.conversations(ctl.signal);
        setConversations(convsResp.conversations);
        setActiveId(convsResp.active_id);
        const [hist, st] = await Promise.all([
          api.history(ctl.signal),
          api.state(ctl.signal),
        ]);
        setMessages(hist);
        setState(st);
      } catch (e) {
        if ((e as Error).name !== "AbortError") console.error(e);
      }
    })();
    return () => ctl.abort();
  }, []);

  // Boot: hydrate chat history (independent).
  useEffect(() => {
    const ctl = new AbortController();
    api
      .chatHistory(ctl.signal)
      .then((h) => setChatMessages(h))
      .catch((e) => {
        if ((e as Error).name !== "AbortError") console.error(e);
      });
    return () => ctl.abort();
  }, []);

  const refreshConvs = useCallback(async () => {
    try {
      const r = await api.conversations();
      setConversations(r.conversations);
      setActiveId(r.active_id);
    } catch {
      /* ignore */
    }
  }, []);

  // ─── prompt-mode send (preserved from v2.3) ─────────────────────
  const send = useCallback(
    async (content: string, mode?: string, images?: string[]) => {
      if (!content.trim() || pending) return;
      setPending(true);
      const userMsg: ChatMessage = {
        role: "user",
        content,
        ts: Date.now(),
        images: images && images.length > 0 ? images : undefined,
      };
      setMessages((m) => [...m, userMsg]);

      const isLive = state?.apiMode === "deepseek" || state?.apiMode === "anthropic";

      try {
        if (isLive) {
          const startMsg: ChatMessage = {
            role: "assistant",
            content: "",
            ts: Date.now(),
          };
          setStreaming({ content: "", startedAt: startMsg.ts! });
          const handle = api.streamSend(
            content,
            mode as ModeGrid | undefined,
            {
              onToken: (cumulative) => {
                setStreaming({ content: cumulative, startedAt: startMsg.ts! });
              },
              onDone: (payload) => {
                setMessages((m) => [
                  ...m,
                  {
                    role: "assistant",
                    content: payload.reply,
                    ts: Date.now(),
                  },
                ]);
              },
            },
            images,
          );
          streamHandleRef.current = handle;
          await handle.promise;
        } else {
          const r = await api.send(content, mode as any, images);
          const result = r as TurnResult;
          setMessages((m) => [
            ...m,
            {
              role: "assistant",
              content: result.reply,
              ts: Date.now(),
              rctoDiff: result.rctoDiff ?? null,
              rctoLint: result.rctoLint ?? null,
            },
          ]);
        }
        const fresh = await api.state();
        setState(fresh);
        setBumpLogs((b) => b + 1);
      } catch (e) {
        const name = (e as Error).name;
        const msg = (e as Error).message ?? String(e);
        const isAbort =
          name === "AbortError" ||
          (typeof msg === "string" && msg.toLowerCase().includes("abort"));
        if (!isAbort) {
          setMessages((m) => [
            ...m,
            {
              role: "assistant",
              content: `(error: ${msg})`,
              ts: Date.now(),
            },
          ]);
        }
      } finally {
        setStreaming(null);
        setPending(false);
        streamHandleRef.current = null;
      }
    },
    [pending, state?.apiMode],
  );

  // ─── chat-mode send (v2.4; isolated from prompt framework) ──────
  const sendChat = useCallback(
    async (content: string, images?: string[]) => {
      if (!content.trim() || chatPending) return;
      setChatPending(true);
      const userMsg: ChatMessage = {
        role: "user",
        content,
        ts: Date.now(),
        images: images && images.length > 0 ? images : undefined,
      };
      setChatMessages((m) => [...m, userMsg]);

      const isLive = state?.apiMode === "deepseek" || state?.apiMode === "anthropic";

      try {
        if (isLive) {
          const startMsg: ChatMessage = {
            role: "assistant",
            content: "",
            ts: Date.now(),
          };
          setChatStreaming({ content: "", startedAt: startMsg.ts! });
          const handle = api.chatStream(
            content,
            {
              onToken: (cumulative) => {
                setChatStreaming({ content: cumulative, startedAt: startMsg.ts! });
              },
              onDone: (payload) => {
                setChatMessages((m) => [
                  ...m,
                  {
                    role: "assistant",
                    content: payload.reply,
                    ts: Date.now(),
                  },
                ]);
              },
            },
            images,
          );
          chatStreamHandleRef.current = handle;
          await handle.promise;
        } else {
          // mock or unknown — use synchronous endpoint
          const r = await api.chatSend(content, images);
          setChatMessages((m) => [
            ...m,
            {
              role: "assistant",
              content: r.reply,
              ts: Date.now(),
            },
          ]);
        }
      } catch (e) {
        const name = (e as Error).name;
        const msg = (e as Error).message ?? String(e);
        const isAbort =
          name === "AbortError" ||
          (typeof msg === "string" && msg.toLowerCase().includes("abort"));
        if (!isAbort) {
          setChatMessages((m) => [
            ...m,
            {
              role: "assistant",
              content: `(error: ${msg})`,
              ts: Date.now(),
            },
          ]);
        }
      } finally {
        setChatStreaming(null);
        setChatPending(false);
        chatStreamHandleRef.current = null;
      }
    },
    [chatPending, state?.apiMode],
  );

  const reset = useCallback(async () => {
    if (!confirm("重置当前会话？个人设置/学习数据保留；只清空当前会话历史。"))
      return;
    if (streamHandleRef.current) streamHandleRef.current.cancel();
    await api.reset();
    setMessages([]);
    setStreaming(null);
    const fresh = await api.state();
    setState(fresh);
    setBumpLogs((b) => b + 1);
  }, []);

  const resetChat = useCallback(async () => {
    if (!confirm("清空聊天模式的历史记录？（仅聊天会话；提示词模式不受影响）"))
      return;
    if (chatStreamHandleRef.current) chatStreamHandleRef.current.cancel();
    await api.chatReset();
    setChatMessages([]);
    setChatStreaming(null);
  }, []);

  const calibrateDone = useCallback(async () => {
    await api.calibrateDone();
    const fresh = await api.state();
    setState(fresh);
  }, []);

  const handleNewConversation = useCallback(async () => {
    if (streamHandleRef.current) streamHandleRef.current.cancel();
    await api.createConversation();
    await refreshConvs();
    const [hist, st] = await Promise.all([api.history(), api.state()]);
    setMessages(hist);
    setState(st);
    setBumpLogs((b) => b + 1);
  }, [refreshConvs]);

  const handleSwitchConversation = useCallback(
    async (id: string) => {
      if (id === activeId) return;
      if (streamHandleRef.current) streamHandleRef.current.cancel();
      await api.activateConversation(id);
      setActiveId(id);
      const hist = await api.history();
      setMessages(hist);
      const st = await api.state();
      setState(st);
      setBumpLogs((b) => b + 1);
    },
    [activeId],
  );

  const handleUnpinMode = useCallback(async () => {
    if (!activeId) return;
    try {
      await api.setConversationMode(activeId, null);
      const st = await api.state();
      setState(st);
    } catch (e) {
      console.error("unpin failed", e);
    }
  }, [activeId]);

  // v2.3: keyboard shortcuts — registered after handleUnpinMode is in scope.
  useEffect(() => {
    return installKeyboardShortcuts({
      onModeDigit: (n) => {
        if (n === 0) {
          handleUnpinMode();
          return;
        }
        const mode: ModeGrid = (["A🟢", "A🟡", "B🟢", "B🟡"] as const)[n - 1];
        const btn = Array.from(
          document.querySelectorAll<HTMLButtonElement>(".mode-btn"),
        ).find((b) => b.textContent?.trim() === mode);
        if (btn) btn.click();
        else {
          window.dispatchEvent(
            new CustomEvent("host:set-mode", { detail: mode }),
          );
        }
      },
      onShowShortcuts: () => setShortcutsOpen((v) => !v),
      onFocusInput: () => {
        const ta = document.querySelector<HTMLTextAreaElement>(".prompt .textarea");
        ta?.focus();
      },
      onSend: () => {
        const ta = document.querySelector<HTMLTextAreaElement>(".prompt .textarea");
        if (!ta || !ta.value.trim()) return;
        const sendBtn = document.querySelector<HTMLButtonElement>(".prompt .send");
        sendBtn?.click();
      },
      onToggleTheme: () => cycleTheme(),
    });
  }, [handleUnpinMode, cycleTheme]);

  const handleRenameConversation = useCallback(
    async (id: string, title: string) => {
      await api.renameConversation(id, title);
      await refreshConvs();
    },
    [refreshConvs],
  );

  const handleDeleteConversation = useCallback(
    async (id: string) => {
      if (streamHandleRef.current) streamHandleRef.current.cancel();
      await api.deleteConversation(id);
      await refreshConvs();
      const [hist, st] = await Promise.all([api.history(), api.state()]);
      setMessages(hist);
      setState(st);
      setBumpLogs((b) => b + 1);
    },
    [refreshConvs],
  );

  const handleFeedback = useCallback(
    async (msgIndex: number, kind: "positive" | "negative") => {
      try {
        const r = await api.feedback(kind, msgIndex);
        if (r.counts && state) {
          setState({ ...state, counts: r.counts });
        }
        if (kind === "positive" && r.autoSediment) {
          const sed = r.autoSediment;
          setMessages((m) => [
            ...m,
            {
              role: "assistant",
              content:
                `💡 **自动沉淀已记录**：${sed.conclusion}\n\n` +
                `（分类：${sed.category} · 范围：${sed.scope}）\n\n` +
                `去右栏「📌 沉淀候选」tab 查看并 promote 到经验库。`,
              ts: Date.now(),
            },
          ]);
        }
      } catch (e) {
        console.error("feedback failed", e);
      }
    },
    [state],
  );

  const handleSettingsSaved = useCallback(async () => {
    const fresh = await api.state();
    setState(fresh);
    setBumpLogs((b) => b + 1);
    try {
      const r = await api.requiresProviderKey();
      if (!r.needsKey) setNeedsKey(false);
    } catch {
      /* ignore */
    }
  }, []);

  // Quick-fill text into the input. PromptPanel reads `pendingText` via
  // a ref-like trick: we expose this via a custom event on window so we
  // don't have to lift state out of PromptPanel.
  const fillText = useCallback((text: string) => {
    window.dispatchEvent(new CustomEvent("host:fill-input", { detail: text }));
  }, []);

  // Convenience: when the user clicks the chat-mode tab while a
  // prompt-mode stream is in flight, cancel it (and vice-versa).
  const switchMode = useCallback(
    (next: AppMode) => {
      if (next === appMode) return;
      if (next === "prompt" && chatStreamHandleRef.current) {
        chatStreamHandleRef.current.cancel();
      }
      if (next === "chat" && streamHandleRef.current) {
        streamHandleRef.current.cancel();
      }
      setAppMode(next);
    },
    [appMode],
  );

  const isPrompt = appMode === "prompt";
  const isChat = appMode === "chat";

  return (
    <div className="app" data-app-mode={appMode}>
      <header className="topbar">
        <div className="topbar-left">
          <div className="title">进化助手 · evolution-host</div>
          <div className="mode-tabs" role="tablist" aria-label="模式切换">
            <button
              role="tab"
              aria-selected={isPrompt}
              className={`mode-tab-btn${isPrompt ? " active" : ""}`}
              onClick={() => switchMode("prompt")}
              title="提示词模式：完整的 R-C-T-O 框架、模式锁定、提示词库"
            >
              📝 提示词模式
            </button>
            <button
              role="tab"
              aria-selected={isChat}
              className={`mode-tab-btn${isChat ? " active" : ""}`}
              onClick={() => switchMode("chat")}
              title="聊天模式：自由对话，不受提示词框架约束"
            >
              💬 聊天模式
            </button>
          </div>
        </div>
        <div className="topbar-meta">
          {isPrompt && state && (
            <>
              <span
                className="badge"
                data-backend={state.apiMode ?? "loading"}
                title={state.model ?? ""}
              >
                {state.apiMode ?? "·"} · {state.model ?? ""}
              </span>
              <span className="badge" data-mode={state.activeMode ?? state.modeGrid ?? "A🟢"}>
                {state.pinnedMode && "📌 "}
                {state.activeMode ?? state.modeGrid ?? "A🟢"}
              </span>
              <span className="count" title="累计对话轮数">
                轮 {state.interactionCount ?? 0}
              </span>
              {(state.promptsCount ?? 0) > 0 && (
                <span
                  className="badge"
                  data-kind="prompts"
                  title="提示词库收录数（自动从 R-C-T-O 提取）"
                >
                  📦 {state.promptsCount}
                </span>
              )}
              {state.calibrationPending && (
                <button className="calib" onClick={calibrateDone}>
                  校准已问？点我标记完成
                </button>
              )}
            </>
          )}
          {isChat && (
            <>
              <span
                className="badge"
                data-backend={state?.apiMode ?? "loading"}
                title={state?.model ?? ""}
              >
                {state?.apiMode ?? "·"} · {state?.model ?? ""}
              </span>
              <span className="badge" data-mode="chat">
                💬 自由聊天
              </span>
              <span className="count" title="聊天模式累计轮数">
                轮 {chatMessages.filter((m) => m.role === "user").length}
              </span>
              <button
                className="reset"
                onClick={resetChat}
                title="清空聊天模式的历史记录（仅聊天会话；提示词模式不受影响）"
              >
                清空聊天
              </button>
            </>
          )}
          {isPrompt && (
            <button
              className="reset"
              onClick={reset}
              title="重置当前会话历史（学习数据保留）"
            >
              重置
            </button>
          )}
          <button
            className="settings-btn"
            onClick={() => setSettingsOpen(true)}
            title="模型设置（切换 Provider / 配置 API Key / 选模型版本）"
          >
            ⚙ 模型设置
          </button>
          <button
            className="theme-btn"
            onClick={cycleTheme}
            title={`主题：${theme === "auto" ? "跟随系统" : theme === "light" ? "浅色" : "深色"}（点击切换；快捷键 Ctrl+/）`}
          >
            {theme === "dark" ? "🌙" : theme === "light" ? "☀️" : "🖥️"}
          </button>
          <button
            className="shortcuts-btn"
            onClick={() => setShortcutsOpen((v) => !v)}
            title="快捷键面板（按 ? 也行）"
          >
            ⌨
          </button>
        </div>
      </header>

      {state && isPrompt && (
        <div className="status-bar">
          <span className="status-mode" data-mode={state.activeMode ?? state.modeGrid}>
            当前：<b>{state.activeMode ?? state.modeGrid}</b>
            <span className="status-mode-desc">
              {" "}· {MODE_DESC[state.activeMode ?? state.modeGrid]}
            </span>
            {state.pinnedMode && (
              <span className="status-pinned" title="已手动锁定模式；自优化不会自动切换">
                {" "}📌 已锁定
              </span>
            )}
          </span>
          <span className="status-counts">
            本会话已对话 {messages.filter((m) => m.role === "user").length} 轮
          </span>
        </div>
      )}
      {isChat && (
        <div className="status-bar chat-status-bar">
          <span className="status-mode" data-mode="chat">
            💬 <b>聊天模式</b>
            <span className="status-mode-desc">
              {" "}· 不受提示词框架约束，使用相同的模型 key
            </span>
          </span>
          <span className="status-counts">
            聊天会话 {chatMessages.filter((m) => m.role === "user").length} 轮
          </span>
        </div>
      )}

      {needsKey && (
        <div className="needs-key-banner">
          🔑 检测到还没配置 Provider Key。新用户请先
          <button
            className="needs-key-btn"
            onClick={() => setSettingsOpen(true)}
          >
            打开模型设置 →
          </button>
          输入 DeepSeek 或 Anthropic API Key 即可开始对话（mock 模式仅用于本地调试）。
        </div>
      )}

      <main className="main">
        {isPrompt && (
          <aside className="left-col">
            <ConversationList
              conversations={conversations}
              activeId={activeId}
              onNew={handleNewConversation}
              onSwitch={handleSwitchConversation}
              onRename={handleRenameConversation}
              onDelete={handleDeleteConversation}
            />
          </aside>
        )}
        {isChat && (
          <aside className="left-col chat-left-col">
            <div className="chat-side-info">
              <h3>💬 聊天会话</h3>
              <p className="chat-side-help">
                聊天模式使用与提示词模式相同的模型 key；两者历史互不干扰。
              </p>
              <button
                className="settings-btn"
                onClick={resetChat}
                title="清空聊天模式的历史记录"
              >
                清空聊天记录
              </button>
              <div className="chat-side-tip">
                <strong>提示：</strong>聊天模式会调用你配置的同一个模型，但不应用 R-C-T-O / 模式 / 沉淀 / 自优化等框架逻辑。
              </div>
            </div>
          </aside>
        )}
        <section className="chat-col">
          {isPrompt && (
            <>
              <Chat
                messages={messages}
                pending={pending}
                streaming={streaming}
                onFeedback={handleFeedback}
              />
              {hasRCTO && (
                <div className="rcto-hint">
                  <span>💡 上一轮已生成 R-C-T-O。你可以继续完善：</span>
                  <button className="rcto-chip" onClick={() => fillText("把上一条改成：")}>
                    把上一条改成…
                  </button>
                  <button className="rcto-chip" onClick={() => fillText("再加一个例子：")}>
                    再加一个例子
                  </button>
                  <button className="rcto-chip" onClick={() => fillText("更详细一点：")}>
                    更详细一点
                  </button>
                  <button className="rcto-chip" onClick={() => fillText("更简洁：")}>
                    更简洁
                  </button>
                  <button className="rcto-chip" onClick={() => fillText("补全边界条件与错误处理：")}>
                    补全边界
                  </button>
                </div>
              )}
              <PromptPanel
                pending={pending}
                streaming={!!streaming}
                hasRCTO={hasRCTO}
                activeMode={promptActiveMode}
                onModeChange={setPromptActiveMode}
                onSend={(text, mode, images) => send(text, mode, images)}
                onClearPin={handleUnpinMode}
                onStop={() => {
                  streamHandleRef.current?.cancel();
                  setStreaming(null);
                }}
              />
            </>
          )}
          {isChat && (
            <>
              <Chat
                messages={chatMessages}
                pending={chatPending}
                streaming={chatStreaming}
              />
              <ChatInput
                pending={chatPending}
                streaming={!!chatStreaming}
                onSend={(text, images) => sendChat(text, images)}
                onStop={() => {
                  chatStreamHandleRef.current?.cancel();
                  setChatStreaming(null);
                }}
              />
            </>
          )}
        </section>
        {isPrompt && (
          <aside className="side-col">
            <LogTabs bumpKey={bumpLogs} state={state} />
          </aside>
        )}
        {isChat && (
          <aside className="side-col chat-side-col">
            <div className="chat-side-info">
              <h3>💬 聊天模式</h3>
              <p className="chat-side-help">
                <strong>无框架：</strong>直接与模型对话，不注入用户档案 / 经验 / 范例 / 模式指令。
              </p>
              <ul className="chat-side-list">
                <li>✅ 使用相同的 Provider / API Key</li>
                <li>✅ 支持流式输出（live providers）</li>
                <li>✅ 支持图片附件（拖入 / 粘贴 / 点击）</li>
                <li>🚫 不写学习数据 / 提示词库 / 沉淀</li>
                <li>🚫 不触发自优化 / 模式切换</li>
              </ul>
              <div className="chat-side-tip">
                聊天历史独立保存在 <code>data/chat_history.jsonl</code>，与提示词模式的会话完全隔离。
              </div>
            </div>
          </aside>
        )}
      </main>

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onSaved={handleSettingsSaved}
      />
      <ShortcutsModal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />
    </div>
  );
}
