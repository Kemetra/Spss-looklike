import React, { useEffect, useRef } from "react";
import { FilePlus2, FolderOpen, Save, X } from "lucide-react";
import { useI18n } from "../i18n";
import { useNotKept } from "../keep";
import { explainOutputError } from "../i18n/outputs";
import { thesesText } from "../i18n/theses";
import { forgetThesis, thesisName, useRecentTheses } from "../recentTheses";
import type { useTheses } from "../views/useTheses";
import "../styles/ease.css";
import { ConfirmDialog } from "./ConfirmDialog";

type Theses = ReturnType<typeof useTheses>;

/** The thesis that is open, and the way to another one. */
export const ThesisBar: React.FC<{ theses: Theses }> = ({ theses }) => {
  const { locale } = useI18n();
  const t = thesesText[locale];
  const recent = useRecentTheses();
  const { name, path, hasWork, unsaved, busy } = theses;
  if (!theses.can) return null;
  const others = recent.filter((r) => r.path !== path);
  return (
    <section className="thesis-bar" aria-label={t.title}>
      <div>
        <h2 className="sheet-title"><bdi>{name ?? t.title}</bdi></h2>
        <p className="sheet-meta">{name ? (unsaved ? t.changed : t.saved) : hasWork ? t.unnamed : ""} {t.what}</p>
      </div>
      <div className="row-wrap">
        {(hasWork || path) && (
          <>
            <button type="button" className="btn" onClick={theses.save} disabled={theses.saving}>
              <Save size={15} aria-hidden="true" />
              {path ? t.saveChanges : t.save}
            </button>
            <button type="button" className="btn" onClick={theses.start} disabled={busy}>
              <FilePlus2 size={15} aria-hidden="true" />
              {t.start}
            </button>
          </>
        )}
        <button type="button" className="btn" onClick={theses.pick} disabled={busy}>
          <FolderOpen size={15} aria-hidden="true" />
          {t.open}
        </button>
      </div>
      {others.length > 0 && (
        <div>
          <h3 className="field-label">{t.recent}</h3>
          <ul className="recent">
            {others.map((r) => (
              <li key={r.path}>
                <button type="button" className="link" title={r.path} onClick={() => theses.open(r.path)} disabled={busy}>
                  <bdi>{thesisName(r.path)}</bdi>
                </button>
                <span className="sheet-meta">{t.last(new Date(r.at).toLocaleDateString(locale === "ar" ? "ar-EG-u-nu-latn" : "en-GB", { dateStyle: "medium" }))}</span>
                <button type="button" className="btn btn-sm" aria-label={t.forget(thesisName(r.path))} title={t.forget(thesisName(r.path))} onClick={() => forgetThesis(r.path)}>
                  <X size={15} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
};

/** What came of the last move between theses, and the question before one. They stand on every page, because a file can be dropped on any. */
export const ThesisNotices: React.FC<{ theses: Theses; error: unknown; onFindData: () => void }> = ({ theses, error, onFindData }) => {
  const { locale } = useI18n();
  const t = thesesText[locale];
  const { notice, setNotice, answer } = theses;
  const notKept = useNotKept();
  // A file can be dropped while the page is scrolled down.
  const box = useRef<HTMLDivElement | null>(null);
  // Braces: a new Chromium answers scrollIntoView with a promise, which is no clean-up for an effect.
  useEffect(() => {
    box.current?.scrollIntoView?.({ block: "nearest" });
  }, [notice]);
  return (
    <>
      {notKept && theses.can && (
        <div className="callout callout-err thesis-notice" role="alert">
          <p>{t.notKept}</p>
          <button type="button" className="btn btn-sm" onClick={theses.save} disabled={theses.saving}>
            {t.save}
          </button>
        </div>
      )}
      {notice && !(notice.failed && error === null) && (
        <div ref={box} className={`callout ${notice.failed ? "callout-err" : notice.dataMissing || notice.warn ? "callout-warn" : "callout-ok"} thesis-notice`} role={notice.failed ? "alert" : "status"}>
          <div>
            {notice.lines.map((line, i) => <p key={i}>{line(t)}</p>)}
            {notice.failed && <p>{explainOutputError(error, locale)}</p>}
            {notice.dataMissing && <p>{t.dataMissing}</p>}
          </div>
          {notice.dataMissing && (
            <button type="button" className="btn btn-sm" onClick={() => { setNotice(null); onFindData(); }}>
              {t.findData}
            </button>
          )}
          {notice.failed === "save" && (
            <button type="button" className="btn btn-sm" onClick={theses.saveElsewhere} disabled={theses.saving}>
              {t.saveElsewhere}
            </button>
          )}
          <button type="button" className="btn btn-sm" onClick={() => setNotice(null)}>
            {t.close}
          </button>
        </div>
      )}
      <ConfirmDialog
        open={theses.asking}
        title={theses.elsewhere ? t.goneTitle : t.askTitle}
        description={theses.elsewhere ? t.goneText : t.askText}
        confirmLabel={theses.elsewhere ? t.goneSave : t.askSave}
        other={{ label: t.askLeave, onChoose: () => answer("leave") }}
        onCancel={() => answer("stay")}
        onConfirm={() => answer("save")}
      />
    </>
  );
};
