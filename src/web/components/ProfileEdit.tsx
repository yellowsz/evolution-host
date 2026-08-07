// src/web/components/ProfileEdit.tsx
// Editable form for the user's style + learning preferences. Saves
// via PATCH /api/profile.

import { useState } from "react";
import type { Profile } from "../../types";
import { api } from "../lib/api";

const VERBOSITY = ["concise", "balanced", "detailed"] as const;
const TONE = ["direct", "mentor", "casual"] as const;
const LANG = ["zh", "en", "auto"] as const;
const PREFERENCE = ["video", "doc", "code", "mixed"] as const;
const PROACTIVITY = ["passive", "balanced", "active"] as const;

function pick<T extends string>(
  arr: readonly T[],
  v: string | undefined,
  fallback: T,
): T {
  return (arr as readonly string[]).includes(v ?? "") ? (v as T) : fallback;
}

export function ProfileEdit({ profile }: { profile: Profile }) {
  const [verbosity, setVerbosity] = useState(profile.style.verbosity);
  const [tone, setTone] = useState(profile.style.tone);
  const [lang, setLang] = useState(profile.style.lang);
  const [preference, setPreference] = useState(profile.learning.preference);
  const [proactivity, setProactivity] = useState(profile.learning.proactivity);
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
    proactivity !== profile.learning.proactivity;

  async function save() {
    setStatus({ kind: "saving" });
    try {
      await api.patchProfile({
        style: { verbosity, tone, lang },
        learning: { preference, proactivity },
      });
      setStatus({ kind: "saved", at: Date.now() });
    } catch (e) {
      setStatus({ kind: "error", msg: (e as Error).message });
    }
  }

  return (
    <div className="profile-edit">
      <h4>style</h4>
      <Row label="verbosity">
        <select
          value={verbosity}
          onChange={(e) => setVerbosity(pick(VERBOSITY, e.target.value, "balanced"))}
        >
          {VERBOSITY.map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </Row>
      <Row label="tone">
        <select
          value={tone}
          onChange={(e) => setTone(pick(TONE, e.target.value, "direct"))}
        >
          {TONE.map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </Row>
      <Row label="lang">
        <select
          value={lang}
          onChange={(e) => setLang(pick(LANG, e.target.value, "auto"))}
        >
          {LANG.map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </Row>

      <h4>learning</h4>
      <Row label="preference">
        <select
          value={preference}
          onChange={(e) =>
            setPreference(pick(PREFERENCE, e.target.value, "mixed"))
          }
        >
          {PREFERENCE.map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </Row>
      <Row label="proactivity">
        <select
          value={proactivity}
          onChange={(e) =>
            setProactivity(pick(PROACTIVITY, e.target.value, "balanced"))
          }
        >
          {PROACTIVITY.map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </Row>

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