import React, { useState } from "react";
import { Copy, FilePlus2, FolderOpen, LayoutTemplate, NotebookText, Save, X } from "lucide-react";
import { useI18n } from "../i18n";
import { templateText } from "../i18n/template";
import { thesesText } from "../i18n/theses";
import { forgetThesis, samePlace, thesisName, useRecentTheses } from "../recentTheses";
import type { useTheses } from "../views/useTheses";
import "../styles/ease.css";
import { ActionMenu, type Entry } from "./ActionMenu";
import { Mixed } from "./Mixed";

/** More of them are one click further, so that the steps of the work stay in sight. */
const SHOWN = 5;

/** The person's theses, each a file with work of its own, and the way from one to another. */
export const ThesisList: React.FC<{ theses: ReturnType<typeof useTheses>; onTemplate: () => void }> = ({ theses, onTemplate }) => {
  const { locale } = useI18n();
  const t = thesesText[locale];
  const recent = useRecentTheses();
  const [all, setAll] = useState(false);
  const { path, hasWork, unsaved, busy, saving } = theses;
  if (!theses.can) return null;
  // The open one stands first, also after it was taken out of the list.
  const paths = [...(path ? [path] : []), ...recent.map((r) => r.path).filter((p) => !samePlace(p, path))];
  const shown = all ? paths : paths.slice(0, SHOWN);
  const wait = busy && t.wait;
  const fresh = !path && hasWork;
  const lastUse = (p: string) => {
    const at = recent.find((r) => samePlace(r.path, p))?.at;
    return at ? t.last(new Date(at).toLocaleDateString(locale === "ar" ? "ar-EG-u-nu-latn" : "en-GB", { dateStyle: "medium" })) : "";
  };
  const entries = (p: string): Entry[] => [
    { id: "open", label: t.openIt, icon: FolderOpen, off: p === path ? t.openNow : wait, run: () => theses.open(p) },
    // The copy is made of the file, so what is not in it yet would be missing from the copy.
    { id: "copy", label: t.copyIt, icon: Copy, off: p === path && unsaved && t.changed, run: () => theses.duplicate(p) },
    "line",
    { id: "forget", label: t.forget, hint: t.forgetHint, icon: X, off: p === path && t.openNow, run: () => forgetThesis(p) },
  ];
  return (
    <section className="theses" aria-labelledby="theses-title">
      <div className="theses-head">
        <div>
          <h2 className="sheet-title" id="theses-title">{t.title}</h2>
          <p className="sheet-meta">{paths.length > 0 || fresh ? t.what : `${t.what} ${t.none}`}</p>
        </div>
        <div className="row-wrap">
          {(path || hasWork) && (
            <button type="button" className="btn" onClick={theses.start} disabled={busy}>
              <FilePlus2 size={16} aria-hidden="true" />
              {t.start}
            </button>
          )}
          <button type="button" className="btn" onClick={onTemplate} disabled={busy} title={templateText[locale].startHint}>
            <LayoutTemplate size={16} aria-hidden="true" />
            {templateText[locale].startAct}
          </button>
        </div>
      </div>
      {(paths.length > 0 || fresh) && (
        <ul className="recent">
          {fresh && (
            <li aria-current="true">
              <NotebookText size={18} aria-hidden="true" />
              <strong>{t.current}</strong>
              <span className="sheet-meta">{t.hereOnly}</span>
              <button type="button" className="btn btn-sm" onClick={theses.save} disabled={saving}>
                <Save size={15} aria-hidden="true" />
                {t.save}
              </button>
            </li>
          )}
          {shown.map((p) => (
            <li key={p} aria-current={p === path ? "true" : undefined}>
              <NotebookText size={18} aria-hidden="true" />
              {p === path ? (
                <strong title={p}><Mixed>{thesisName(p)}</Mixed></strong>
              ) : (
                <button type="button" className="recent-open" title={p} onClick={() => theses.open(p)} disabled={busy}>
                  <Mixed>{thesisName(p)}</Mixed>
                </button>
              )}
              <span className="sheet-meta">{p === path ? (unsaved ? t.changed : t.openNow) : lastUse(p)}</span>
              <ActionMenu label={t.actsOf(thesisName(p))} entries={entries(p)} dots end className="btn btn-sm" />
            </li>
          ))}
        </ul>
      )}
      {paths.length > shown.length && (
        <button type="button" className="link" onClick={() => setAll(true)}>
          {t.all(paths.length)}
        </button>
      )}
    </section>
  );
};
