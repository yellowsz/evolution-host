// src/web/App.tsx
// Top-level layout: chat column + sidebar with tabs.

import { useCallback, useEffect, useRef, useState } from "react";
import { Chat } from "./components/Chat";
import { LogTabs } from "./components/LogTabs";
import { PromptPanel } from "./components/PromptPanel";
import { ConversationList } from "./components/ConversationList";
import {
  api,
  type ChatMessage,
  type ApiState,
  type TurnResult,
  type ModeGrid,
  type ConversationMeta,
} from "./lib/api";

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
  const streamHandleRef = useRef<{ cancel: () => void } | null>(null);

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
    async (content: string, mode?: string) => {
      if (!content.trim() || pending) return;
      setPending(true);
      const userMsg: ChatMessage = { role: "user", content, ts: Date.now() };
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
          const handle = api.streamSend(content, mode as ModeGrid | undefined, {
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
          });
          streamHandleRef.current = handle;
          // Awaiting the promise means: resolves on `done` (UI keeps the
          // message in messages), rejects on cancel/abort/stream-error.
          await handle.promise;
        } else {
          const r = await api.send(content, mode as any);
          const result = r as TurnResult;
          setMessages((m) => [
            ...m,
            {
              role: "assistant",
              content: result.reply,
              ts: Date.now(),
            },
          ]);
        }
        const fresh = await api.state();
        setState(fresh);
        setBumpLogs((b) => b + 1);
      } catch (e) {
        const name = (e as Error).name;
        const msg = (e as Error).message ?? String(e);
        // Suppress any abort-flavoured error — visible in UI only for
        // genuine upstream failures.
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
    if (!confirm("重置当前会话？profile 学习数据保留；只清空当前会话历史。"))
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
      } catch (e) {
        console.error("feedback failed", e);
      }
    },
    [state],
  );

  return (
    <div className="app">
      <header className="topbar">
        <div className="title">evolution-host</div>
        <div className="topbar-meta">
          <span
            className="badge"
            data-backend={state?.apiMode ?? "loading"}
            title={state?.model ?? ""}
          >
            {state?.apiMode ?? "·"}
          </span>
          <span className="badge" data-mode={state?.modeGrid ?? "A🟢"}>
            {state?.modeGrid ?? "A🟢"}
          </span>
          <span className="count">
            turns: {state?.interactionCount ?? 0}
          </span>
          {state?.calibrationPending && (
            <button className="calib" onClick={calibrateDone}>
              校准已问？点我标记完成
            </button>
          )}
          <button className="reset" onClick={reset} title="重置当前会话">
            reset
          </button>
        </div>
      </header>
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
          <PromptPanel
            pending={pending}
            streaming={!!streaming}
            onSend={(text, mode) => send(text, mode)}
            onStop={() => {
              streamHandleRef.current?.cancel();
              setStreaming(null); // immediate UI feedback
            }}
          />
        </section>
        <aside className="side-col">
          <LogTabs bumpKey={bumpLogs} state={state} />
        </aside>
      </main>
    </div>
  );
}