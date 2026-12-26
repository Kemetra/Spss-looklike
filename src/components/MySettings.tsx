import React, { useState } from "react";
import { FolderOpen, RotateCcw, Save } from "lucide-react";
import { api, pickOpenFileDialog, pickSaveFileDialog } from "../api/client";
import { useI18n } from "../i18n";
import { explainOutputError } from "../i18n/outputs";
import { settingsText } from "../i18n/settings";
import { DEFAULT_LOOK } from "../look";
import { SETTINGS_EXTENSION, applySettings, changesBetween, readSettings, settingsFile, settingsNow, type Settings } from "../settingsFile";
import { ConfirmDialog } from "./ConfirmDialog";
import { Mixed } from "./Mixed";
import { SavedFiles } from "./SavedFiles";

/** The settings as a file for another computer, and the way back to how the app came. */
export const MySettings: React.FC<{ onChanged: () => void }> = ({ onChanged }) => {
  const { locale, setLocale } = useI18n();
  const t = settingsText[locale];
  /** A file that was opened and waits for the person's word. */
  const [found, setFound] = useState<Settings | null>(null);
  const [inThesis, setInThesis] = useState(true);
  const [asking, setAsking] = useState(false);
  const [before, setBefore] = useState<Settings | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [wrong, setWrong] = useState<string | null>(null);

  const start = () => {
    setFound(null);
    setBefore(null);
    setSaid(null);
    setSaved(null);
    setWrong(null);
  };
  const attempt = async (work: () => Promise<void>) => {
    start();
    try {
      await work();
    } catch (e) {
      const text = String(e instanceof Error ? e.message : e);
      setWrong(text.includes("output_unreadable") ? t.notSettings : explainOutputError(e, locale));
    }
  };
  const save = () =>
    attempt(async () => {
      const dest = await pickSaveFileDialog(t.save, `${t.fileName}.${SETTINGS_EXTENSION}`, SETTINGS_EXTENSION, t.fileKind);
      if (!dest) return;
      await api.saveSettingsFile(dest, settingsFile(settingsNow(locale)));
      setSaved(dest);
    });
  const open = () =>
    attempt(async () => {
      const path = await pickOpenFileDialog(t.open, SETTINGS_EXTENSION, t.fileKind);
      if (!path) return;
      const settings = readSettings(await api.openOutputFile(path), settingsNow(locale));
      if (settings) setFound(settings);
      else setWrong(t.notSettings);
    });
  const use = (settings: Settings, thesisToo: boolean) => {
    applySettings(settings, setLocale, thesisToo);
    onChanged();
  };

  const changes = found ? changesBetween(settingsNow(locale), found, locale) : [];
  return (
    <section className="sheet stack" aria-label={t.mine}>
      <div>
        <h2 className="sheet-title">{t.mine}</h2>
        <p className="sheet-meta">{t.mineHint}</p>
      </div>
      <div className="row-wrap">
        {api.isTauri() && (
          <>
            <button type="button" className="btn" onClick={save}>
              <Save size={15} aria-hidden="true" />
              {t.save}
            </button>
            <button type="button" className="btn" onClick={open}>
              <FolderOpen size={15} aria-hidden="true" />
              {t.open}
            </button>
          </>
        )}
        <button type="button" className="btn" onClick={() => setAsking(true)}>
          <RotateCcw size={15} aria-hidden="true" />
          {t.original}
        </button>
      </div>
      {found && (
        <div className="callout settings-found">
          {changes.length === 0 ? <p>{t.noChange}</p> : <strong>{t.changes}</strong>}
          <ul>
            {changes.map((c) => (
              <li key={c.what}>
                {t.names[c.what]}: <Mixed>{c.from}</Mixed> {t.to} <strong><Mixed>{c.to}</Mixed></strong>
              </li>
            ))}
          </ul>
          <label className="da-check">
            <input type="checkbox" checked={inThesis} onChange={(e) => setInThesis(e.target.checked)} />
            {t.andThesis}
          </label>
          <div className="row-wrap">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                use(found, inThesis);
                setFound(null);
                setSaid(settingsText[found.language].applied);
              }}
            >
              {t.apply}
            </button>
            <button type="button" className="btn" onClick={start}>
              {t.cancel}
            </button>
          </div>
        </div>
      )}
      {saved && <SavedFiles files={[saved]} />}
      {said && (
        <div className="callout callout-ok row-wrap" role="status">
          <Mixed>{said}</Mixed>
          {before && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                use(before, false);
                start();
              }}
            >
              {t.undo}
            </button>
          )}
        </div>
      )}
      {wrong && (
        <p className="callout callout-err" role="alert">
          {wrong}
        </p>
      )}
      <ConfirmDialog
        open={asking}
        title={t.originalAsk}
        description={t.originalHint}
        confirmLabel={t.original}
        cancelLabel={t.cancel}
        onCancel={() => setAsking(false)}
        onConfirm={() => {
          const now = settingsNow(locale);
          start();
          setAsking(false);
          use({ language: locale, textSize: 100, theme: "light", look: DEFAULT_LOOK }, false);
          setBefore(now);
          setSaid(t.originalDone);
        }}
      />
    </section>
  );
};
