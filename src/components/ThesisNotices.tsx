import React, { useEffect, useRef } from "react";
import { useI18n } from "../i18n";
import { explainOutputError } from "../i18n/outputs";
import { moveText } from "../i18n/moveStudy";
import { thesesText } from "../i18n/theses";
import { useNotKept } from "../keep";
import type { useTheses } from "../views/useTheses";
import "../styles/ease.css";
import { ConfirmDialog } from "./ConfirmDialog";
import { MoveStudy } from "./MoveStudy";
import { usePassing } from "./usePassing";
import { SavedFiles } from "./SavedFiles";

type Theses = ReturnType<typeof useTheses>;

const PASSES = 12000;
/** With something to press, there is time to reach it. */
const PASSES_WITH_FILES = 30000;

/** What came of the last move between theses, and the question before one. They stand on every page, because a file can be dropped on any. */
export const ThesisNotices: React.FC<{ theses: Theses; error: unknown; /** The data file that the open thesis waits for; null when it waits for none any more. */ missingFile: string | null; busy: boolean; /** Closes the notice itself, once the person has chosen a file. */ onFindData: () => void; /** Calculates these results again, to compare them. */ onCheck: (ids: string[]) => void }> = ({ theses, error, missingFile, busy, onFindData, onCheck }) => {
  const { locale } = useI18n();
  const t = thesesText[locale];
  const { notice, setNotice, answer } = theses;
  const notKept = useNotKept();
  const others = notice?.missing?.filter((f) => f.other).map((f) => f.name) ?? [];
  /** Asked only as long as no other data were opened. */
  const asksFor = notice?.dataMissing ? missingFile : null;
  const wrong = notice?.failed !== undefined || notice?.wrong === true;
  // A file can be dropped while the page is scrolled down.
  const box = useRef<HTMLDivElement | null>(null);
  // Braces: a new Chromium answers scrollIntoView with a promise, which is no clean-up for an effect.
  useEffect(() => {
    box.current?.scrollIntoView?.({ block: "nearest" });
  }, [notice]);
  // Good news needs no answer, and would stand over the page. Everything else waits for the person.
  const passing = notice !== null && !wrong && !notice.warn && asksFor === null && !notice.missing && !notice.check && !notice.stays;
  usePassing(box, passing && notice, notice?.files ? PASSES_WITH_FILES : PASSES, () => setNotice(null));
  return (
    <>
      {notKept && theses.can && (
        <div className="callout callout-err thesis-notice" role="alert">
          <p>{notKept === "full" ? t.notKeptFull : t.notKept}</p>
          <button type="button" className="btn btn-sm" onClick={notKept === "full" ? theses.saveElsewhere : theses.save} disabled={theses.saving}>
            {notKept === "full" ? t.saveElsewhere : t.save}
          </button>
        </div>
      )}
      {notice && !(notice.failed && error === null) && (
        <div ref={box} className={`callout ${wrong ? "callout-err" : asksFor !== null || notice.missing || notice.warn ? "callout-warn" : "callout-ok"} thesis-notice`} role={wrong ? "alert" : "status"}>
          <div>
            {notice.files ? <SavedFiles files={notice.files} announced>{notice.lines.length > 0 ? notice.lines.map((line) => line(t, locale)).join(" ") : undefined}</SavedFiles> : notice.lines.map((line, i) => <p key={i}>{line(t, locale)}</p>)}
            {notice.failed && <p>{explainOutputError(error, locale)}</p>}
            {asksFor !== null && !notice.missing && <p>{t.dataMissing(asksFor)}</p>}
            {notice.missing && <p>{moveText[locale].missing(notice.missing)}</p>}
            {others.length > 0 && <p>{moveText[locale].other(others)}</p>}
          </div>
          {asksFor !== null && (
            <button type="button" className="btn btn-sm" onClick={onFindData} disabled={busy}>
              {t.findData}
            </button>
          )}
          {notice.check && (
            <button type="button" className="btn btn-sm btn-primary" onClick={() => { setNotice(null); onCheck(notice.check ?? []); }}>
              {moveText[locale].check}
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
      {theses.moving && <MoveStudy {...theses.moving} onClose={theses.stopMoving} onDone={theses.packed} />}
      <ConfirmDialog open={theses.arriving} title={moveText[locale].opening} description={moveText[locale].openingWait} onCancel={() => {}} onConfirm={() => {}} />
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
