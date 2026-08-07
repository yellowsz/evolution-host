// src/web/components/LogTabs.tsx
// Sidebar with 5 tabs. Polls ONLY the active tab on a single 2s interval.
// AbortController cancels in-flight requests on tab switch / unmount.

import { useEffect, useState } from "react";
import {
  api,
  type ApiState,
  type TurnSignals,
  type Profile,
} from "../lib/api";
import type { OptimizationEntry } from "../../types";
import { ProfileEdit } from "./ProfileEdit";

type TabKey = "profile" | "interactions" | "candidates" | "optimization" | "learned";

const TABS: { key: TabKey; label: string }[] = [
  { key: "interactions", label: "Interactions" },
  { key: "candidates", label: "Candidates" },
  { key: "optimization", label: "Optimizations" },
  { key: "learned", label: "Learned" },
  { key: "profile", label: "Profile" },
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

  // Single polling interval. Only the active tab is fetched at each tick.
  useEffect(() => {
    let cancelled = false;
    let inFlight: AbortController | null = null;

    async function fetchActive() {
      // Cancel any prior in-flight request (rapid tab switches).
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
        {TABS.map((t) => (
          <button
            key={t.key}
            className={`logs-tab${activeTab === t.key ? " active" : ""}`}
            onClick={() => setActiveTab(t.key)}
          >
            {t.label}
            {t.key === "interactions" && (
              <span className="count">({interactions.length})</span>
            )}
            {t.key === "candidates" && (
              <span className="count">({candidates.length})</span>
            )}
            {t.key === "optimization" && (
              <span className="count">({optimizations.length})</span>
            )}
            {t.key === "learned" && (
              <span className="count">({interactions.length})</span>
            )}
          </button>
        ))}
      </div>
      <div className="logs-body">
        {error && <div className="logs-error">error: {error}</div>}
        {activeTab === "profile" && state && (
          <>
            <StateView state={state} />
            {profile && <ProfileEdit profile={profile} />}
          </>
        )}
        {activeTab === "interactions" && (
          <InteractionsView rows={interactions} />
        )}
        {activeTab === "candidates" && <CandidatesView rows={candidates} />}
        {activeTab === "optimization" && (
          <OptimizationView rows={optimizations} />
        )}
        {activeTab === "learned" && state && state.learned_preferences && (
          <LearnedView prefs={state.learned_preferences} />
        )}
      </div>
    </div>
  );
}

function LearnedView({ prefs }: { prefs: NonNullable<ApiState["learned_preferences"]> }) {
  return (
    <div className="learned">
      <KV k="default_mode" v={prefs.default_mode} />
      <KV k="hurry_count" v={String(prefs.hurry_count)} />
      <KV
        k="accept_rate"
        v={`${(prefs.accept_rate * 100).toFixed(0)}%`}
      />
      <KV
        k="modify_rate"
        v={`${(prefs.modify_rate * 100).toFixed(0)}%`}
      />
      <KV
        k="top_scenarios"
        v={prefs.top_scenarios.length > 0 ? prefs.top_scenarios.join("、") : "（暂无）"}
      />
      <KV
        k="recent_optimizations"
        v={`${prefs.recent_optimizations} (last 30 days)`}
      />
      <KV k="total_turns" v={String(prefs.total_turns)} />
    </div>
  );
}

function StateView({ state }: { state: ApiState }) {
  return (
    <div className="state">
      <KV k="backend" v={state.apiMode} />
      <KV k="mode_grid" v={state.modeGrid} />
      <KV k="interaction_count" v={String(state.interactionCount)} />
      <KV k="new_user" v={String(state.newUser)} />
      <KV k="calibration_pending" v={String(state.calibrationPending)} />
      <KV k="uptime_ms" v={String(state.uptime)} />
      <h4>behavior_stats</h4>
      <pre>{JSON.stringify(state.counts, null, 2)}</pre>
      {state.pendingClarification && (
        <>
          <h4>pending_clarification</h4>
          <pre>{JSON.stringify(state.pendingClarification, null, 2)}</pre>
        </>
      )}
    </div>
  );
}

function KV({ k, v }: { k: string; v: string }) {
  return (
    <div className="kv">
      <span className="k">{k}</span>
      <span className="v">{v}</span>
    </div>
  );
}

function InteractionsView({ rows }: { rows: TurnSignals[] }) {
  if (rows.length === 0) return <div className="empty">还没轮交互。</div>;
  const recent = [...rows].reverse();
  return (
    <div className="rows">
      {recent.map((r) => (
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
              <span className="tag opt">⚙ optimization</span>
            )}
            {r.hurry && <span className="tag warn">hurry</span>}
            {r.modified && <span className="tag warn">modified</span>}
            {r.locked && <span className="tag warn">locked</span>}
            {r.accepted && <span className="tag ok">accepted</span>}
            {r.engaged && <span className="tag ok">engaged</span>}
          </div>
          <pre className="row-body">{r.user_input}</pre>
        </div>
      ))}
    </div>
  );
}

function CandidatesView({ rows }: { rows: unknown[] }) {
  if (rows.length === 0)
    return <div className="empty">还没沉淀候选。</div>;
  const recent = [...rows].reverse();
  return (
    <div className="rows">
      {recent.map((r, i) => {
        const c = r as { ts?: string; conclusion?: string; category?: string; scope?: string };
        return (
          <div key={i} className="row">
            <div className="row-head">
              <span className="ts">{shortTs(c.ts ?? "")}</span>
              <span className="tag">#{c.category}</span>
            </div>
            <div className="row-body">{c.conclusion}</div>
            <div className="row-meta">scope: {c.scope}</div>
          </div>
        );
      })}
    </div>
  );
}

function OptimizationView({ rows }: { rows: OptimizationEntry[] }) {
  if (rows.length === 0)
    return <div className="empty">还没有自优化事件。</div>;
  const recent = [...rows].reverse();
  return (
    <div className="rows">
      {recent.map((r, i) => (
        <div key={i} className="row">
          <div className="row-head">
            <span className="ts">{shortTs(r.ts)}</span>
            <span className={`tag ${r.old_mode === r.new_mode ? "info" : "warn"}`}>
              {r.old_mode ?? "·"} → {r.new_mode ?? "·"}
            </span>
          </div>
          <div className="row-body">{r.action}</div>
          <div className="row-meta">
            signal: <code>{r.signal}</code> · inferred: <code>{r.inferred}</code>
          </div>
        </div>
      ))}
    </div>
  );
}

function shortTs(ts: string): string {
  if (!ts) return "·";
  const d = new Date(ts);
  if (isNaN(d.getTime())) return ts;
  return d.toLocaleTimeString();
}
