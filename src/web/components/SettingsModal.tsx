// src/web/components/SettingsModal.tsx
// 右上角齿轮按钮触发。配置 Provider / API Key / 模型版本，
// 保存后调用 /api/provider PATCH，下次请求立即生效（无需重启）。

import { useEffect, useState } from "react";
import { api } from "../lib/api";
import type { ProviderInfoView, ProviderId } from "../lib/api";
import { PROVIDER_LABELS, PROVIDER_HELP } from "../lib/i18n";

export function SettingsModal({
  open,
  onClose,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  onSaved?: () => void;
}) {
  const [info, setInfo] = useState<ProviderInfoView | null>(null);
  const [provider, setProvider] = useState<ProviderId>("mock");
  const [model, setModel] = useState<string>("");
  const [apiKey, setApiKey] = useState<string>("");
  const [baseUrl, setBaseUrl] = useState<string>("");
  const [showKey, setShowKey] = useState(false);
  const [status, setStatus] = useState<
    | { kind: "idle" }
    | { kind: "saving" }
    | { kind: "saved"; at: number }
    | { kind: "error"; msg: string }
  >({ kind: "idle" });
  const [testResult, setTestResult] = useState<
    | { kind: "idle" }
    | { kind: "running" }
    | { kind: "ok"; msg: string; latencyMs?: number }
    | { kind: "fail"; msg: string }
  >({ kind: "idle" });
  const [presets, setPresets] = useState<
    Array<{ name: string; provider: ProviderId; model: string; updatedAt: string }>
  >([]);
  const [presetName, setPresetName] = useState("");

  useEffect(() => {
    if (!open) return;
    const ctl = new AbortController();
    Promise.all([
      api.provider(ctl.signal),
      api.providerPresets(ctl.signal),
    ])
      .then(([p, pr]) => {
        setInfo(p);
        setProvider(p.provider);
        setModel(p.model);
        setBaseUrl(p.baseUrl ?? "");
        setApiKey("");
        setPresets(pr.presets);
      })
      .catch((e) => {
        if ((e as Error).name !== "AbortError")
          setStatus({ kind: "error", msg: (e as Error).message });
      });
    return () => ctl.abort();
  }, [open]);

  if (!open) return null;

  const modelOptions = info?.availableModels[provider] ?? [];
  const isDeepseek = provider === "deepseek";

  async function save() {
    setStatus({ kind: "saving" });
    setTestResult({ kind: "idle" });
    try {
      const updated = await api.patchProvider({
        provider,
        model,
        apiKey: apiKey || undefined,
        baseUrl: isDeepseek ? baseUrl || undefined : undefined,
      });
      setInfo(updated);
      setApiKey(""); // don't keep the key in state after save
      setStatus({ kind: "saved", at: Date.now() });
      onSaved?.();
    } catch (e) {
      setStatus({ kind: "error", msg: (e as Error).message });
    }
  }

  async function test() {
    setTestResult({ kind: "running" });
    try {
      // Save first so the test reflects the form state
      if (apiKey || model !== info?.model || provider !== info?.provider) {
        await api.patchProvider({
          provider,
          model,
          apiKey: apiKey || undefined,
          baseUrl: isDeepseek ? baseUrl || undefined : undefined,
        });
      }
      const r = await api.testProvider();
      if (r.ok) {
        setTestResult({ kind: "ok", msg: r.message, latencyMs: r.latencyMs });
      } else {
        setTestResult({ kind: "fail", msg: r.message });
      }
    } catch (e) {
      setTestResult({ kind: "fail", msg: (e as Error).message });
    }
  }

  async function saveAsPreset() {
    if (!presetName.trim()) return;
    try {
      await api.saveProviderPreset(presetName.trim());
      const pr = await api.providerPresets();
      setPresets(pr.presets);
      setPresetName("");
    } catch (e) {
      setStatus({ kind: "error", msg: (e as Error).message });
    }
  }

  async function activatePreset(name: string) {
    try {
      const updated = await api.activateProviderPreset(name);
      setInfo(updated);
      setProvider(updated.provider);
      setModel(updated.model);
      setBaseUrl(updated.baseUrl ?? "");
      setApiKey(""); // reset; preset already has key on server
      onSaved?.();
    } catch (e) {
      setStatus({ kind: "error", msg: (e as Error).message });
    }
  }

  async function deletePresetByName(name: string) {
    if (!confirm(`删除预设「${name}」？`)) return;
    try {
      await api.deleteProviderPreset(name);
      const pr = await api.providerPresets();
      setPresets(pr.presets);
    } catch (e) {
      setStatus({ kind: "error", msg: (e as Error).message });
    }
  }

  return (
    <div className="settings-backdrop" onClick={onClose}>
      <div className="settings-modal" onClick={(e) => e.stopPropagation()}>
        <div className="settings-head">
          <h2>⚙ 模型设置</h2>
          <button className="settings-close" onClick={onClose} aria-label="关闭">
            ✕
          </button>
        </div>

        <div className="settings-section">
          <label className="settings-label">预设 (Presets)</label>
          <div className="presets-row">
            {presets.length === 0 ? (
              <div className="settings-help">还没有预设。先填好下面表单 → 点「保存为预设」</div>
            ) : (
              <div className="presets-list">
                {presets.map((p) => (
                  <div key={p.name} className="preset-item">
                    <span className="preset-name">
                      <code>{p.name}</code>
                      <span className="preset-meta">
                        {PROVIDER_LABELS[p.provider] ?? p.provider} · {p.model}
                      </span>
                    </span>
                    <span className="preset-actions">
                      <button
                        className="settings-btn-small"
                        onClick={() => activatePreset(p.name)}
                      >
                        激活
                      </button>
                      <button
                        className="settings-btn-small danger"
                        onClick={() => deletePresetByName(p.name)}
                      >
                        ✕
                      </button>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="preset-adder">
            <input
              className="settings-input"
              placeholder="预设名（如 work / home / staging）"
              value={presetName}
              onChange={(e) => setPresetName(e.target.value)}
            />
            <button
              className="settings-btn-small"
              disabled={!presetName.trim()}
              onClick={saveAsPreset}
              title="把当前表单里的配置存为预设"
            >
              💾 保存为预设
            </button>
          </div>
        </div>

        <div className="settings-body">
          <div className="settings-section">
            <label className="settings-label">提供商 (Provider)</label>
            <div className="settings-radios">
              {(["mock", "deepseek", "anthropic"] as ProviderId[]).map((p) => (
                <label
                  key={p}
                  className={`settings-radio${provider === p ? " active" : ""}`}
                >
                  <input
                    type="radio"
                    name="provider"
                    value={p}
                    checked={provider === p}
                    onChange={() => {
                      setProvider(p);
                      const opts = info?.availableModels[p] ?? [];
                      if (opts.length > 0) setModel(opts[0].id);
                    }}
                  />
                  <span>{PROVIDER_LABELS[p]}</span>
                </label>
              ))}
            </div>
            <div className="settings-help">{PROVIDER_HELP[provider]}</div>
          </div>

          <div className="settings-section">
            <label className="settings-label">模型 (Model)</label>
            <select
              className="settings-select"
              value={model}
              onChange={(e) => setModel(e.target.value)}
            >
              {modelOptions.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label} ({m.id})
                </option>
              ))}
              {!modelOptions.some((m) => m.id === model) && model && (
                <option value={model}>{model}（自定义）</option>
              )}
            </select>
            <input
              type="text"
              className="settings-input"
              placeholder="或输入自定义模型 ID"
              value={model}
              onChange={(e) => setModel(e.target.value)}
            />
          </div>

          {provider !== "mock" && (
            <div className="settings-section">
              <label className="settings-label">
                API Key{" "}
                {info?.hasKey && (
                  <span className="settings-current-key">
                    当前：{info.maskedKey}
                  </span>
                )}
              </label>
              <div className="settings-key-row">
                <input
                  type={showKey ? "text" : "password"}
                  className="settings-input"
                  placeholder="留空表示不修改"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                />
                <button
                  type="button"
                  className="settings-btn-small"
                  onClick={() => setShowKey((s) => !s)}
                  title={showKey ? "隐藏" : "显示"}
                >
                  {showKey ? "🙈" : "👁"}
                </button>
              </div>
              <div className="settings-help">
                你的 Key 仅保存在本地 data/provider.json（已加入 .gitignore），不会上传到任何地方。
              </div>
            </div>
          )}

          {isDeepseek && (
            <div className="settings-section">
              <label className="settings-label">
                自定义 Base URL（可选）
              </label>
              <input
                type="text"
                className="settings-input"
                placeholder="https://api.deepseek.com/v1"
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
              />
            </div>
          )}

          {testResult.kind !== "idle" && (
            <div
              className={`settings-test-result ${
                testResult.kind === "ok"
                  ? "ok"
                  : testResult.kind === "fail"
                    ? "fail"
                    : ""
              }`}
            >
              {testResult.kind === "running" && "测试中…"}
              {testResult.kind === "ok" &&
                `✓ ${testResult.msg}${
                  testResult.latencyMs ? ` · ${testResult.latencyMs}ms` : ""
                }`}
              {testResult.kind === "fail" && `✗ ${testResult.msg}`}
            </div>
          )}
        </div>

        <div className="settings-foot">
          <button
            className="settings-btn secondary"
            onClick={test}
            disabled={
              testResult.kind === "running" ||
              status.kind === "saving" ||
              (provider !== "mock" && !info?.hasKey && !apiKey)
            }
          >
            🔌 测试连接
          </button>
          <button
            className="settings-btn primary"
            onClick={save}
            disabled={status.kind === "saving" || !model}
          >
            {status.kind === "saving" ? "保存中…" : "保存"}
          </button>
          <a
            className="settings-btn secondary"
            href="/api/data/export"
            download
            style={{ textDecoration: "none" }}
            title="下载完整数据备份（profile + 所有会话 + 提示词 + 设置；API Key 脱敏）"
          >
            📦 数据导出
          </a>
          {status.kind === "saved" && (
            <span className="settings-status ok">已保存</span>
          )}
          {status.kind === "error" && (
            <span className="settings-status fail">{status.msg}</span>
          )}
        </div>
      </div>
    </div>
  );
}
