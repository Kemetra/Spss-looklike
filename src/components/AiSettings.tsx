import React, { useEffect, useState } from "react";
import "../styles/data-analysis.css";
import { Mixed } from "./Mixed";
import { connectionOf, loadAiSettings, saveAiSettings, type AiSettingsValue } from "../ai";
import { api } from "../api/client";
import { useI18n } from "../i18n";
import { aiText, explainAiError } from "../i18n/ai";
import type { AiProvider } from "../types/ai";

const PROVIDERS: AiProvider[] = ["gemini", "openai", "claude", "local"];
const KEY_PAGES: Partial<Record<AiProvider, string>> = {
  gemini: "aistudio.google.com/apikey",
  openai: "platform.openai.com/api-keys",
  claude: "platform.claude.com/settings/keys",
};

export const AiSettings: React.FC = () => {
  const { locale } = useI18n();
  const t = aiText[locale];
  const [settings, setSettings] = useState(loadAiSettings);
  const [hasKey, setHasKey] = useState(false);
  const [key, setKey] = useState("");
  const [models, setModels] = useState<string[]>([]);
  const [works, setWorks] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const { on, provider } = settings;
  const model = settings.models[provider] ?? "";

  const update = (change: Partial<AiSettingsValue>) => {
    const next = { ...settings, ...change };
    setSettings(next);
    saveAiSettings(next);
    setWorks(false);
    setError(null);
  };

  useEffect(() => {
    setKey("");
    setModels([]);
    setHasKey(false);
    if (!on || provider === "local") return;
    let current = true;
    api.aiHasKey(provider).then(
      (found) => current && setHasKey(found),
      (e) => current && setError(e),
    );
    return () => {
      current = false;
    };
  }, [on, provider]);

  const attempt = async (work: () => Promise<void>) => {
    setBusy(true);
    setWorks(false);
    setError(null);
    try {
      await work();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  const saveKey = () =>
    attempt(async () => {
      await api.aiSaveKey(provider, key);
      setKey("");
      setHasKey(true);
    });

  const deleteKey = () =>
    attempt(async () => {
      await api.aiDeleteKey(provider);
      setHasKey(false);
      setModels([]);
    });

  const test = () =>
    attempt(async () => {
      const found = await api.aiModels(connectionOf(settings));
      setModels(found);
      // A model on this computer has no default name.
      if (provider === "local" && !model && found[0]) {
        update({ models: { ...settings.models, local: found[0] } });
      }
      setWorks(true);
    });

  return (
    <section className="sheet stack">
      <h2 className="sheet-title">{t.title}</h2>
      <p className="ai-text">{t.intro}</p>
      <label className="da-check">
        <input type="checkbox" checked={on} onChange={(e) => update({ on: e.target.checked })} />
        <span>{t.turnOn}</span>
      </label>

      {on && (
        <>
          <div>
            <label className="field-label" htmlFor="ai-provider">
              {t.service}
            </label>
            <select id="ai-provider" className="select" value={provider} disabled={busy} onChange={(e) => update({ provider: e.target.value as AiProvider })}>
              {PROVIDERS.map((p) => (
                <option key={p} value={p}>
                  {t.services[p]}
                </option>
              ))}
            </select>
          </div>

          {provider === "local" ? (
            <div>
              <p className="sheet-meta">{t.localHint}</p>
              <label className="field-label" htmlFor="ai-port">
                {t.port}
              </label>
              <input
                id="ai-port"
                className="input"
                type="number"
                min={1}
                max={65535}
                value={settings.localPort}
                onChange={(e) => update({ localPort: Math.min(65535, Math.max(1, Math.trunc(Number(e.target.value)) || 1)) })}
              />
            </div>
          ) : (
            <div className="stack">
              <p className="sheet-meta">
                {t.getKey} <Mixed className="mono">{KEY_PAGES[provider]}</Mixed>
                <br />
                {t.cost} {provider === "gemini" && t.geminiFree}
              </p>
              {hasKey ? (
                <div className="row-wrap">
                  <span>
                    {t.keySaved} {t.keyPlace}
                  </span>
                  <button type="button" className="btn btn-sm" onClick={deleteKey} disabled={busy}>
                    {t.deleteKey}
                  </button>
                </div>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    saveKey();
                  }}
                >
                  <label className="field-label" htmlFor="ai-key">
                    {t.key}
                  </label>
                  <div className="row-wrap">
                    <input
                      id="ai-key"
                      className="input mono grow"
                      type="password"
                      dir="ltr"
                      autoComplete="off"
                      value={key}
                      onChange={(e) => setKey(e.target.value)}
                    />
                    <button type="submit" className="btn btn-primary" disabled={busy || !key.trim()}>
                      {t.saveKey}
                    </button>
                  </div>
                  <p className="sheet-meta">{t.keyPlace}</p>
                </form>
              )}
            </div>
          )}

          {(hasKey || provider === "local") && (
            <div className="row-wrap">
              <button type="button" className="btn" onClick={test} disabled={busy}>
                {busy ? t.testing : t.test}
              </button>
              {works && <span role="status">{t.works}</span>}
            </div>
          )}

          {models.length > 0 && (
            <div>
              <label className="field-label" htmlFor="ai-model">
                {t.model}
              </label>
              <select
                id="ai-model"
                className="select"
                value={model}
                onChange={(e) => update({ models: { ...settings.models, [provider]: e.target.value } })}
              >
                {provider !== "local" && <option value="">{t.defaultModel}</option>}
                {[...new Set([...(model ? [model] : []), ...models])].map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </div>
          )}

          {error !== null && (
            <p className="callout callout-err" role="alert">
              {explainAiError(error, locale, provider)}
            </p>
          )}
        </>
      )}
    </section>
  );
};
