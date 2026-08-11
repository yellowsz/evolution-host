// src/web/components/LogTabs.tsx
// Sidebar with 6 tabs. Polls ONLY the active tab on a single 2s interval.
// AbortController cancels in-flight requests on tab switch / unmount.
//
// v2.1: all user-visible labels routed through src/web/lib/i18n.ts.

import { useEffect, useState } from "react";
import {
  api,
  type ApiState,
  type TurnSignals,
  type Profile,
} from "../lib/api";
import type { OptimizationEntry } from "../../types";
import { ProfileEdit } from "./ProfileEdit";
import { PromptLibrary } from "./PromptLibrary";
import {
  TAB_LABELS,
  STATUS_TAGS,
  KV_LABELS,
  BEHAVIOR_LABELS,
} from "../lib/i18n";

type TabKey = "profile" | "interactions" | "candidates" | "optimization" | "learned" | "prompts" | "search";

const TAB_ORDER: TabKey[] = [
  "interactions",
  "candidates",
  "optimization",
  "learned",
  "prompts",
  "profile",
  "search",
];

export function LogTabs({
  bumpKey,
  state,
}: {
  bumpKey: number;
  state: ApiState | null;
}) {
  const [activeTab, setActiveTab] = useState<TabKey>("interactions");
  const [interactions, setInteractions] = useState<TurnSignals[]>([]);
  const [candidates, setCandidates] = useState<unknown[]>([]);
  const [optimizations, setOptimizations] = useState<OptimizationEntry[]>([]);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Reload the editable profile when the user opens the Profile tab.
  useEffect(() => {
    if (activeTab !== "profile") return;
    const ctl = new AbortController();
    api
      .profile(ctl.signal)
      .then((p) => setProfile(p))
      .catch((e) => {
        if ((e as Error).name !== "AbortError") setError((e as Error).message);
      });
    return () => ctl.abort();
  }, [activeTab, bumpKey]);

  // v2.4: clear handler for log tabs. Confirms before wiping; on
  // success the 2s poll below will refresh the empty state. We also
  // optimistically clear local state so the UI updates immediately.
  const handleClear = async (
    kind: "interactions" | "candidates" | "optimization",
  ) => {
    const labels: Record<typeof kind, string> = {
      interactions: "互动记录",
      candidates: "沉淀候选",
      optimization: "自优化事件",
    };
    if (
      !confirm(
        `确认清空「${labels[kind]}」？\n\n此操作只清空日志文件；学习数据 / 行为统计 / 提示词库 / 当前会话 均不受影响。`,
      )
    ) {
      return;
    }
    try {
      await api.clearLogs(kind);
      if (kind === "interactions") setInteractions([]);
      else if (kind === "candidates") setCandidates([]);
      else setOptimizations([]);
      setError(null);
    } catch (e) {
      setError(`清空失败：${(e as Error).message}`);
    }
  };

  // Single polling interval. Only the active tab is fetched at each tick.
  useEffect(() => {
    let cancelled = false;
    let inFlight: AbortController | null = null;

    async function fetchActive() {
      if (inFlight) inFlight.abort();
      const ctl = new AbortController();
      inFlight = ctl;
      try {
        if (cancelled) return;
        if (activeTab === "interactions") {
          setInteractions(await api.logsInteractions(ctl.signal));
        } else if (activeTab === "candidates") {
          setCandidates(await api.logsCandidates(ctl.signal));
        } else if (activeTab === "optimization") {
          setOptimizations(await api.logsOptimization(ctl.signal));
        }
        setError(null);
      } catch (e) {
        if ((e as Error).name !== "AbortError") setError((e as Error).message);
      }
    }

    fetchActive();
    const id = window.setInterval(fetchActive, 2000);
    return () => {
      cancelled = true;
      if (inFlight) inFlight.abort();
      window.clearInterval(id);
    };
  }, [activeTab, bumpKey]);

  return (
    <div className="logs">
      <div className="logs-tabs">
        {TAB_ORDER.map((key) => (
          <button
            key={key}
            className={`logs-tab${activeTab === key ? " active" : ""}`}
            onClick={() => setActiveTab(key)}
          >
            {TAB_LABELS[key]}
            {key === "interactions" && (
              <span className="count">({interactions.length})</span>
            )}
            {key === "candidates" && (
              <span className="count">({candidates.length})</span>
            )}
            {key === "optimization" && (
              <span className="count">({optimizations.length})</span>
            )}
            {key === "learned" && (
              <span className="count">({interactions.length})</span>
            )}
            {key === "search" && <span>🔍</span>}
          </button>
        ))}
      </div>
      <div className="logs-body">
        {error && <div className="logs-error">错误：{error}</div>}
        {activeTab === "profile" && state && (
          <>
            <StateView state={state} />
            {profile && <ProfileEdit profile={profile} />}
          </>
        )}
        {activeTab === "interactions" && (
          <InteractionsView
            rows={interactions}
            onClear={() => handleClear("interactions")}
          />
        )}
        {activeTab === "candidates" && (
          <CandidatesView
            rows={candidates}
            onClear={() => handleClear("candidates")}
          />
        )}
        {activeTab === "optimization" && (
          <OptimizationView
            rows={optimizations}
            onClear={() => handleClear("optimization")}
          />
        )}
        {activeTab === "learned" && state && state.learned_preferences && (
          <LearnedView prefs={state.learned_preferences} />
        )}
        {activeTab === "prompts" && <PromptLibrary />}
        {activeTab === "search" && <SearchView onOpen={(kind, _id) => {
          if (kind === "message") {
            // switch to interactions tab — the message list shows ts but
            // not specific message; user can scroll. Future: deep-link.
            setActiveTab("interactions");
          } else {
            setActiveTab("prompts");
          }
        }} />}
      </div>
    </div>
  );
}

function k(label: string): string {
  return KV_LABELS[label] ?? label;
}

function LearnedView({ prefs }: { prefs: NonNullable<ApiState["learned_preferences"]> }) {
  return (
    <div className="learned">
      <KV k={k("default_mode")} v={prefs.default_mode} />
      <KV k={k("hurry_count")} v={String(prefs.hurry_count)} />
      <KV k={k("accept_rate")} v={`${(prefs.accept_rate * 100).toFixed(0)}%`} />
      <KV k={k("modify_rate")} v={`${(prefs.modify_rate * 100).toFixed(0)}%`} />
      <KV
        k={k("top_scenarios")}
        v={prefs.top_scenarios.length > 0 ? prefs.top_scenarios.join("、") : "（暂无）"}
      />
      <KV
        k={k("recent_optimizations")}
        v={`${prefs.recent_optimizations} 次（近 30 天）`}
      />
      <KV k={k("total_turns")} v={String(prefs.total_turns)} />
    </div>
  );
}

function StateView({ state }: { state: ApiState }) {
  // Render counts with Chinese labels but stable keys
  const counts = state.counts as unknown as Record<string, number>;
  const countsZh = Object.fromEntries(
    Object.entries(counts).map(([k2, v]) => [BEHAVIOR_LABELS[k2] ?? k2, v]),
  );
  return (
    <div className="state">
      <KV k={k("backend")} v={state.apiMode} />
      <KV k={k("mode_grid")} v={state.modeGrid} />
      <KV k={k("interaction_count")} v={String(state.interactionCount)} />
      <KV k={k("new_user")} v={state.newUser ? "是" : "否"} />
      <KV k={k("calibration_pending")} v={state.calibrationPending ? "是" : "否"} />
      <KV k={k("uptime_ms")} v={String(state.uptime)} />
      <h4>{KV_LABELS["behavior_stats"] ?? "行为统计"}</h4>
      <pre>{JSON.stringify(countsZh, null, 2)}</pre>
      {state.pendingClarification && (
        <>
          <h4>{KV_LABELS["pending_clarification"] ?? "待澄清"}</h4>
          <pre>{JSON.stringify(state.pendingClarification, null, 2)}</pre>
        </>
      )}
    </div>
  );
}

function KV({ k: key, v }: { k: string; v: string }) {
  return (
    <div className="kv">
      <span className="k">{key}</span>
      <span className="v">{v}</span>
    </div>
  );
}

function InteractionsView({ rows, onClear }: { rows: TurnSignals[]; onClear: () => void }) {
  return (
    <div className="rows-wrap">
      <div className="rows-toolbar">
        <span className="rows-toolbar-count">
          {rows.length > 0 ? `共 ${rows.length} 条` : "暂无记录"}
        </span>
        {rows.length > 0 && (
          <button
            className="rows-clear-btn"
            onClick={onClear}
            title="清空 data/interaction_log.jsonl 与 turn_diagnostics.jsonl（学习数据 / 行为统计 / 提示词库不受影响）"
          >
            🧹 清空互动记录
          </button>
        )}
      </div>
      {rows.length === 0 ? (
        <div className="empty">还没有交互记录。发一条消息开始吧。</div>
      ) : (
        <div className="rows">
          {[...rows].reverse().map((r) => (
            <div key={r.idx} className="row">
              <div className="row-head">
                <span className="ts">{shortTs(r.ts)}</span>
                <span className="mode" data-mode={r.mode_used}>
                  {r.mode_used}
                </span>
                {r.scenario_detected && (
                  <span className="tag">#{r.scenario_detected}</span>
                )}
                {r.optimization_event && (
                  <span className="tag opt">⚙ {STATUS_TAGS["optimization"]}</span>
                )}
                {r.hurry && <span className="tag warn">{STATUS_TAGS["hurry"]}</span>}
                {r.modified && (
                  <span className="tag warn">{STATUS_TAGS["modified"]}</span>
                )}
                {r.locked && (
                  <span className="tag warn">{STATUS_TAGS["locked"]}</span>
                )}
                {r.accepted && (
                  <span className="tag ok">{STATUS_TAGS["accepted"]}</span>
                )}
                {r.engaged && (
                  <span className="tag ok">{STATUS_TAGS["engaged"]}</span>
                )}
              </div>
              <pre className="row-body">{r.user_input}</pre>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function CandidatesView({ rows, onClear }: { rows: unknown[]; onClear: () => void }) {
  return (
    <div className="rows-wrap">
      <div className="rows-toolbar">
        <span className="rows-toolbar-count">
          {rows.length > 0 ? `共 ${rows.length} 条` : "暂无记录"}
        </span>
        {rows.length > 0 && (
          <button
            className="rows-clear-btn"
            onClick={onClear}
            title="清空 data/candidates.jsonl（提示词库 / 经验库不受影响）"
          >
            🧹 清空沉淀候选
          </button>
        )}
      </div>
      {rows.length === 0 ? (
        <div className="empty">还没有沉淀候选。</div>
      ) : (
        <div className="rows">
          {[...rows].reverse().map((r, i) => {
            const c = r as { ts?: string; conclusion?: string; category?: string; scope?: string };
            return (
              <div key={i} className="row">
                <div className="row-head">
                  <span className="ts">{shortTs(c.ts ?? "")}</span>
                  <span className="tag">#{c.category}</span>
                </div>
                <div className="row-body">{c.conclusion}</div>
                <div className="row-meta">范围：{c.scope}</div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function OptimizationView({ rows, onClear }: { rows: OptimizationEntry[]; onClear: () => void }) {
  return (
    <div className="rows-wrap">
      <div className="rows-toolbar">
        <span className="rows-toolbar-count">
          {rows.length > 0 ? `共 ${rows.length} 条` : "暂无记录"}
        </span>
        {rows.length > 0 && (
          <button
            className="rows-clear-btn"
            onClick={onClear}
            title="清空 profile.optimization_log（行为统计不受影响）"
          >
            🧹 清空自优化事件
          </button>
        )}
      </div>
      {rows.length === 0 ? (
        <div className="empty">还没有自优化事件。</div>
      ) : (
        <div className="rows">
          {[...rows].reverse().map((r, i) => (
            <div key={i} className="row">
              <div className="row-head">
                <span className="ts">{shortTs(r.ts)}</span>
                <span className={`tag ${r.old_mode === r.new_mode ? "info" : "warn"}`}>
                  {r.old_mode ?? "·"} → {r.new_mode ?? "·"}
                </span>
              </div>
              <div className="row-body">{r.action}</div>
              <div className="row-meta">
                信号：<code>{r.signal}</code> · 推断：<code>{r.inferred}</code>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function shortTs(ts: string): string {
  if (!ts) return "·";
  const d = new Date(ts);
  if (isNaN(d.getTime())) return ts;
  return d.toLocaleTimeString();
}

// ─── Global Search (v2.3) ───────────────────────────────────────

interface SearchHit {
  kind: "message" | "prompt";
  id: string;
  label: string;
  snippet: string;
  ts: string;
  mode?: string;
}

function SearchView({
  onOpen,
}: {
  onOpen: (kind: "message" | "prompt", id: string) => void;
}) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<{
    messages: SearchHit[];
    prompts: SearchHit[];
  }>({ messages: [], prompts: [] });
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    if (q.trim().length < 2) {
      setHits({ messages: [], prompts: [] });
      return;
    }
    const ctl = new AbortController();
    setSearching(true);
    const t = setTimeout(() => {
      api
        .search(q, ctl.signal)
        .then((r) => {
          setHits({ messages: r.messages, prompts: r.prompts });
          setSearching(false);
        })
        .catch((e) => {
          if ((e as Error).name !== "AbortError") setSearching(false);
        });
    }, 200); // small debounce
    return () => {
      ctl.abort();
      clearTimeout(t);
    };
  }, [q]);

  return (
    <div className="search-view">
      <input
        className="search-input"
        placeholder="搜索所有会话和提示词（≥ 2 字）"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        autoFocus
      />
      {q.trim().length < 2 ? (
        <div className="empty">输入至少 2 个字开始搜索</div>
      ) : searching ? (
        <div className="empty">搜索中…</div>
      ) : hits.messages.length === 0 && hits.prompts.length === 0 ? (
        <div className="empty">没有匹配结果</div>
      ) : (
        <div className="search-results">
          {hits.messages.length > 0 && (
            <div className="search-section">
              <h4>💬 会话消息 ({hits.messages.length})</h4>
              {hits.messages.map((h, i) => (
                <div
                  key={`m-${i}`}
                  className="search-hit search-hit-message"
                  onClick={() => onOpen("message", h.id)}
                >
                  <div className="search-hit-head">
                    <span className="search-hit-label">{h.label}</span>
                    <span className="search-hit-mode">
                      {h.mode === "assistant" ? "助手" : "你"}
                    </span>
                    <span className="search-hit-ts">{shortTs(h.ts)}</span>
                  </div>
                  <div className="search-hit-snippet">
                    {highlightTerm(h.snippet, q)}
                  </div>
                </div>
              ))}
            </div>
          )}
          {hits.prompts.length > 0 && (
            <div className="search-section">
              <h4>📦 提示词 ({hits.prompts.length})</h4>
              {hits.prompts.map((h, i) => (
                <div
                  key={`p-${i}`}
                  className="search-hit search-hit-prompt"
                  onClick={() => onOpen("prompt", h.id)}
                >
                  <div className="search-hit-head">
                    <span className="search-hit-label">{h.label}</span>
                    {h.mode && (
                      <span className="mode" data-mode={h.mode}>
                        {h.mode}
                      </span>
                    )}
                    <span className="search-hit-ts">{shortTs(h.ts)}</span>
                  </div>
                  <div className="search-hit-snippet">
                    {highlightTerm(h.snippet, q)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function highlightTerm(text: string, term: string) {
  const lower = text.toLowerCase();
  const t = term.toLowerCase();
  const idx = lower.indexOf(t);
  if (idx < 0) return text;
  return (
    <>
      {text.slice(0, idx)}
      <mark>{text.slice(idx, idx + t.length)}</mark>
      {text.slice(idx + t.length)}
    </>
  );
}
