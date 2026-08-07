// src/web/App.tsx
// Top-level layout: chat column + sidebar with tabs.
// Phase 2: status bar + settings modal + mode display.
// v2.3: theme toggle (dark/light/auto).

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

function readStoredTheme(): Theme {
  if (typeof window === "undefined") return "auto";
  const v = window.localStorage.getItem("host:theme");
  return v === "light" || v === "dark" ? v : "auto";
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

export function App() {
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

  // v2.3.3: on boot, check whether the user has a real provider key.
  // If not (first-run or fresh clone), show a blocking overlay that
  // nudges them to the settings modal. The check runs in parallel with
  // history + state hydration so the overlay appears quickly.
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

  const cycleTheme = useCallback(() => {
    setTheme((t) => (t === "auto" ? "light" : t === "light" ? "dark" : "auto"));
  }, []);

  // v2.3: keyboard shortcuts (registered AFTER handleUnpinMode is declared)
  // — see useEffect at end of component.

  const hasRCTO = useMemo(() => lastMessageHasRCTO(messages), [messages]);

  // Boot: hydrate conversations, history, state.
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

  const refreshConvs = useCallback(async () => {
    try {
      const r = await api.conversations();
      setConversations(r.conversations);
      setActiveId(r.active_id);
    } catch {
      /* ignore */
    }
  }, []);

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
        // v2.3: tell user when 👍 auto-wrote a sediment candidate.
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
    // Re-check key requirement — once a real key is set, hide the overlay.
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

  return (
    <div className="app">
      <header className="topbar">
        <div className="title">进化助手 · evolution-host</div>
        <div className="topbar-meta">
          <span
            className="badge"
            data-backend={state?.apiMode ?? "loading"}
            title={state?.model ?? ""}
          >
            {state?.apiMode ?? "·"} · {state?.model ?? ""}
          </span>
          <span className="badge" data-mode={state?.activeMode ?? state?.modeGrid ?? "A🟢"}>
            {state?.pinnedMode && "📌 "}
            {state?.activeMode ?? state?.modeGrid ?? "A🟢"}
          </span>
          <span className="count" title="累计对话轮数">
            轮 {state?.interactionCount ?? 0}
          </span>
          {(state?.promptsCount ?? 0) > 0 && (
            <span
              className="badge"
              data-kind="prompts"
              title="提示词库收录数（自动从 R-C-T-O 提取）"
            >
              📦 {state?.promptsCount}
            </span>
          )}
          {state?.calibrationPending && (
            <button className="calib" onClick={calibrateDone}>
              校准已问？点我标记完成
            </button>
          )}
          <button
            className="reset"
            onClick={reset}
            title="重置当前会话历史（学习数据保留）"
          >
            重置
          </button>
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
            onClick={() => setShortcutsOpen(true)}
            title="快捷键面板（按 ? 也行）"
          >
            ⌨
          </button>
        </div>
      </header>

      {state && (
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
        <section className="chat-col">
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
            defaultMode={state?.pinnedMode ?? null}
            onSend={(text, mode, images) => send(text, mode, images)}
            onClearPin={handleUnpinMode}
            onStop={() => {
              streamHandleRef.current?.cancel();
              setStreaming(null);
            }}
          />
        </section>
        <aside className="side-col">
          <LogTabs bumpKey={bumpLogs} state={state} />
        </aside>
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
