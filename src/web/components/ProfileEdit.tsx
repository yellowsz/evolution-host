// src/web/components/ProfileEdit.tsx
// Editable form for the user's style + learning preferences. Saves
// via PATCH /api/profile.
//
// v2.1: Chinese labels; values stay as backend enums for backward compat.

import { useState } from "react";
import type { Profile, SkillLevel } from "../../types";
import { api } from "../lib/api";
import {
  VERBOSITY_LABELS,
  TONE_LABELS,
  LANG_LABELS,
  PREFERENCE_LABELS,
  PROACTIVITY_LABELS,
  PROFILE_SECTIONS,
  SKILL_LEVEL_LABELS,
  COMMON_SKILL_TOPICS,
} from "../lib/i18n";

const VERBOSITY = ["concise", "balanced", "detailed"] as const;
const TONE = ["direct", "mentor", "casual"] as const;
const LANG = ["zh", "en", "auto"] as const;
const PREFERENCE = ["video", "doc", "code", "mixed"] as const;
const PROACTIVITY = ["passive", "balanced", "active"] as const;
const SKILL_LEVELS: SkillLevel[] = ["novice", "intermediate", "advanced", "expert"];

function pick<T extends string>(
  arr: readonly T[],
  v: string | undefined,
  fallback: T,
): T {
  return (arr as readonly string[]).includes(v ?? "") ? (v as T) : fallback;
}

function labelFor(map: Record<string, string>, key: string): string {
  return map[key] ?? key;
}

export function ProfileEdit({ profile }: { profile: Profile }) {
  const [verbosity, setVerbosity] = useState(profile.style.verbosity);
  const [tone, setTone] = useState(profile.style.tone);
  const [lang, setLang] = useState(profile.style.lang);
  const [preference, setPreference] = useState(profile.learning.preference);
  const [proactivity, setProactivity] = useState(profile.learning.proactivity);
  const [skill, setSkill] = useState<Record<string, SkillLevel>>(
    { ...profile.skill },
  );
  const [status, setStatus] = useState<
    | { kind: "idle" }
    | { kind: "saving" }
    | { kind: "saved"; at: number }
    | { kind: "error"; msg: string }
  >({ kind: "idle" });

  const dirty =
    verbosity !== profile.style.verbosity ||
    tone !== profile.style.tone ||
    lang !== profile.style.lang ||
    preference !== profile.learning.preference ||
    proactivity !== profile.learning.proactivity ||
    !sameSkillMap(skill, profile.skill);

  async function save() {
    setStatus({ kind: "saving" });
    try {
      await api.patchProfile({
        style: { verbosity, tone, lang },
        learning: { preference, proactivity },
        skill,
      });
      setStatus({ kind: "saved", at: Date.now() });
    } catch (e) {
      setStatus({ kind: "error", msg: (e as Error).message });
    }
  }

  return (
    <div className="profile-edit">
      <h4>{PROFILE_SECTIONS.style}</h4>
      <Row label="详细度 (verbosity)">
        <select
          value={verbosity}
          onChange={(e) => setVerbosity(pick(VERBOSITY, e.target.value, "balanced"))}
        >
          {VERBOSITY.map((v) => (
            <option key={v} value={v}>
              {labelFor(VERBOSITY_LABELS, v)}
            </option>
          ))}
        </select>
      </Row>
      <Row label="语气 (tone)">
        <select
          value={tone}
          onChange={(e) => setTone(pick(TONE, e.target.value, "direct"))}
        >
          {TONE.map((v) => (
            <option key={v} value={v}>
              {labelFor(TONE_LABELS, v)}
            </option>
          ))}
        </select>
      </Row>
      <Row label="语言 (lang)">
        <select
          value={lang}
          onChange={(e) => setLang(pick(LANG, e.target.value, "auto"))}
        >
          {LANG.map((v) => (
            <option key={v} value={v}>
              {labelFor(LANG_LABELS, v)}
            </option>
          ))}
        </select>
      </Row>

      <h4>{PROFILE_SECTIONS.learning}</h4>
      <Row label="媒介 (preference)">
        <select
          value={preference}
          onChange={(e) =>
            setPreference(pick(PREFERENCE, e.target.value, "mixed"))
          }
        >
          {PREFERENCE.map((v) => (
            <option key={v} value={v}>
              {labelFor(PREFERENCE_LABELS, v)}
            </option>
          ))}
        </select>
      </Row>
      <Row label="主动性 (proactivity)">
        <select
          value={proactivity}
          onChange={(e) =>
            setProactivity(pick(PROACTIVITY, e.target.value, "balanced"))
          }
        >
          {PROACTIVITY.map((v) => (
            <option key={v} value={v}>
              {labelFor(PROACTIVITY_LABELS, v)}
            </option>
          ))}
        </select>
      </Row>

      <h4>技术栈熟练度 (skill)</h4>
      <p className="skill-help">
        显式告诉 host 你在各技术栈的水平，host 会据此调整 R-C-T-O 的
        详略（新手会展开解释、专家会跳过基础）。
      </p>
      <div className="skill-grid">
        {Object.entries(skill).map(([topic, level]) => (
          <SkillRow
            key={topic}
            topic={topic}
            level={level}
            onChange={(lvl) =>
              setSkill((s) => ({ ...s, [topic]: lvl as SkillLevel }))
            }
            onRemove={() =>
              setSkill((s) => {
                const { [topic]: _, ...rest } = s;
                return rest;
              })
            }
          />
        ))}
      </div>
      <SkillAdder
        onAdd={(topic, level) =>
          setSkill((s) => ({ ...s, [topic]: level }))
        }
        existing={Object.keys(skill)}
      />

      <div className="profile-save-row">
        <button
          className="profile-save"
          disabled={!dirty || status.kind === "saving"}
          onClick={save}
        >
          {status.kind === "saving" ? "保存中…" : "保存"}
        </button>
        {status.kind === "saved" && (
          <span className="profile-status saved">已保存</span>
        )}
        {status.kind === "error" && (
          <span className="profile-status error">{status.msg}</span>
        )}
      </div>
    </div>
  );
}

function Row({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="profile-row">
      <label>{label}</label>
      {children}
    </div>
  );
}

function SkillRow({
  topic,
  level,
  onChange,
  onRemove,
}: {
  topic: string;
  level: SkillLevel;
  onChange: (l: SkillLevel) => void;
  onRemove: () => void;
}) {
  return (
    <div className="skill-row">
      <span className="skill-topic">{topic}</span>
      <select
        className="skill-select"
        value={level}
        onChange={(e) => onChange(e.target.value as SkillLevel)}
      >
        {SKILL_LEVELS.map((l) => (
          <option key={l} value={l}>
            {SKILL_LEVEL_LABELS[l]}
          </option>
        ))}
      </select>
      <button className="skill-remove" onClick={onRemove} title="移除">
        ✕
      </button>
    </div>
  );
}

function SkillAdder({
  onAdd,
  existing,
}: {
  onAdd: (topic: string, level: SkillLevel) => void;
  existing: string[];
}) {
  const [topic, setTopic] = useState("");
  const [level, setLevel] = useState<SkillLevel>("intermediate");
  const suggestions = COMMON_SKILL_TOPICS.filter((t) => !existing.includes(t));

  function add(t: string) {
    if (!t.trim()) return;
    onAdd(t.trim(), level);
    setTopic("");
  }

  return (
    <div className="skill-adder">
      <input
        className="skill-input"
        placeholder="添加技术栈（如 React / Python / 系统设计）"
        value={topic}
        onChange={(e) => setTopic(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") add(topic);
        }}
      />
      <select
        className="skill-select"
        value={level}
        onChange={(e) => setLevel(e.target.value as SkillLevel)}
      >
        {SKILL_LEVELS.map((l) => (
          <option key={l} value={l}>
            {SKILL_LEVEL_LABELS[l]}
          </option>
        ))}
      </select>
      <button
        className="skill-add"
        onClick={() => add(topic)}
        disabled={!topic.trim()}
      >
        + 添加
      </button>
      {suggestions.length > 0 && (
        <div className="skill-suggestions">
          常用：
          {suggestions.slice(0, 6).map((s) => (
            <button
              key={s}
              className="skill-suggestion"
              onClick={() => add(s)}
            >
              {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function sameSkillMap(
  a: Record<string, SkillLevel>,
  b: Record<string, SkillLevel>,
): boolean {
  const ak = Object.keys(a);
  const bk = Object.keys(b);
  if (ak.length !== bk.length) return false;
  for (const k of ak) {
    if (a[k] !== b[k]) return false;
  }
  return true;
}
