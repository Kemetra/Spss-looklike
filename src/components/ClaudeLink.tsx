import React, { useEffect, useState } from "react";
import { Mixed } from "./Mixed";
import { api, pickSaveFileDialog } from "../api/client";
import { useI18n } from "../i18n";
import { assistantText } from "../i18n/assistant";
import type { ClaudeLinkSession } from "../views/useClaudeLink";
import { CopyButton } from "./CopyButton";
import { SavedFiles } from "./SavedFiles";

const FILE = "thesis-studio";

/** The settings of the way between an assistant app on this computer, such as Claude or ChatGPT, and this one. */
export const ClaudeLink: React.FC<{ link: ClaudeLinkSession }> = ({ link }) => {
  const { locale, tb } = useI18n();
  const t = assistantText[locale].claude;
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);

  const [start, setStart] = useState<{ command: string; args: string[] } | null>(null);
  // Also puts the server of this version in the place of an older one.
  useEffect(() => {
    if (link.open && api.isTauri()) void api.linkServer().then(setStart, setError);
  }, [link.open]);

  const save = async () => {
    setSaved(null);
    setError(null);
    const dest = await pickSaveFileDialog(t.save, `${FILE}.mcpb`, "mcpb");
    if (!dest) return;
    setSaving(true);
    try {
      await api.linkExtension(dest);
      setSaved(dest);
    } catch (e) {
      setError(e);
    } finally {
      setSaving(false);
    }
  };

  const wrong = error ?? link.error;
  return (
    <section className="sheet stack" aria-label={t.title}>
      <h2 className="sheet-title">{t.title}</h2>
      <p>{t.intro}</p>
      <p className="sheet-meta">{t.sends}</p>
      <label className="da-check">
        <input type="checkbox" checked={link.on} onChange={(e) => link.turn(e.target.checked)} />
        <span>{t.turnOn}</span>
      </label>
      {wrong !== null && (
        <p className="callout callout-err" role="alert">
          {t.failed} <bdi dir="auto">{tb(String(wrong).split("|").pop() ?? "")}</bdi>
        </p>
      )}
      {link.on && (
        <>
          {link.open && <p role="status">{t.on}</p>}
          <p className="sheet-meta">{t.untried}</p>
          <h3 className="sheet-meta">{t.claudeApp}</h3>
          <ol className="claude-steps">
            {t.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          {api.isTauri() ? (
            <div className="row-wrap">
              <button type="button" className="btn" disabled={saving} onClick={() => void save()}>
                {saving ? t.saving : t.save}
              </button>
              {saved && <SavedFiles files={[saved]} />}
            </div>
          ) : (
            <p className="sheet-meta">{t.desktopOnly}</p>
          )}
          {start && (
            <details>
              <summary>{t.otherApp}</summary>
              <div className="stack">
                <ol className="claude-steps">
                  {t.otherSteps.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ol>
                <dl className="claude-start">
                  {[start.command, ...start.args].map((value, i) => (
                    <div key={i}>
                      <dt>{i === 0 ? t.command : t.argument(i)}</dt>
                      <dd>
                        <code dir="ltr">{value}</code> <CopyButton text={value} />
                      </dd>
                    </div>
                  ))}
                </dl>
                <p className="sheet-meta">{t.otherLimit}</p>
              </div>
            </details>
          )}
          <div>
            <h3 className="sheet-meta">{t.calls}</h3>
            {link.calls.length === 0 ? (
              <p>{t.noCalls}</p>
            ) : (
              <ul className="claude-calls">
                {link.calls.map((c, i) => (
                  <li key={i}>
                    {t.tools[c.tool] ?? c.tool} <Mixed className="sheet-meta">{c.at.toLocaleTimeString(locale === "ar" ? "ar-EG-u-nu-latn" : "en-GB", { hour: "2-digit", minute: "2-digit" })}</Mixed>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </section>
  );
};
