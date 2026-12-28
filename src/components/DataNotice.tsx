import React, { useState } from "react";
import { FileClock, RotateCcw } from "lucide-react";
import { useI18n } from "../i18n";
import { fileNowText, sayChanged } from "../i18n/fileNow";
import { measurementsText } from "../i18n/measurements";
import type { CombinedFrom } from "../types/measurements";
import { calledIn, sameContents } from "../views/analysisChoices";
import { isOwnOnly } from "../views/decisions";
import { useDataToday } from "../views/filesNow";
import { changedSources } from "../views/measurements";
import { whatChanged } from "../views/touched";
import type { useDataAnalysis } from "../views/useDataAnalysis";
import { byFile } from "../views/useRepeat";

/**
 * New answers often come after the results are written. This says so on every page, first about the open file and
 * then about the results from before, because nobody looks for numbers that are old.
 */
export const DataNotice: React.FC<{
  analysis: ReturnType<typeof useDataAnalysis>;
  /** The page of the data is open, where new answers are looked through. */
  onCheck: boolean;
  /** The list of the results is open. */
  onResults?: boolean;
  onOpenNew: () => void;
  /** Set when the open file was made from several measurements. */
  combined?: CombinedFrom;
  onCombine: () => void;
}> = ({ analysis, onCheck, onResults = false, onOpenNew, combined, onCombine }) => {
  const { locale } = useI18n();
  const t = fileNowText[locale];
  const m = measurementsText[locale];
  const { files, old, again, touched = [], unsure = [], hypothesesOf, results = 0 } = useDataToday();
  const [later, setLater] = useState("");
  const { data, source, offer, busy } = analysis;
  const open = data && source ? { ...data, source } : offer;
  const now = open && files(open);
  const newer = open && now && !sameContents(open, now) ? now : null;
  /** New answers in one of the measurements come first: the file that was made from them has to be made again. */
  const sources = combined ? changedSources(combined, files) : [];
  const isAboutFile = newer !== null || old.length > 0 || sources.length > 0;
  /** Decisions are told where they are made and where the results stand. A file that changed comes first. */
  const isAboutDecisions = !isAboutFile && (onCheck || onResults);
  const decided = isAboutDecisions ? touched : [];
  const left = isAboutDecisions ? unsure : [];
  /** "Not now" holds until something else changes. */
  const about = JSON.stringify([newer?.sha256 ?? null, old.map((i) => [i.id, i.result.fileSha256]), sources, decided.map((d) => [d.step.id, d.changed]), left.map((u) => [u.step.id, u.axes])]);
  if ((!isAboutFile && decided.length + left.length === 0) || about === later) return null;
  if (decided.length + left.length > 0) {
    const hypotheses = hypothesesOf?.(decided) ?? [];
    const own = decided.filter((d) => isOwnOnly(d.changed));
    // One file is read at a time. The results of another one are offered when these are finished.
    const [first] = byFile(decided.filter((d) => !own.includes(d)).map((d) => d.step));
    return (
      <div className={`callout callout-warn data-notice ${onCheck ? "data-notice-stays" : ""}`} role="status">
        <RotateCcw size={18} aria-hidden="true" />
        <div className="callout-lines">
          {decided.length > 0 && (
            <p>
              {t.touched.what(sayChanged(whatChanged(decided), locale, calledIn(data)))} {t.touched.count(decided.length, results)}
            </p>
          )}
          {hypotheses.length > 0 && <p className="sheet-meta">{t.touched.hypotheses(hypotheses.join(locale === "ar" ? "، " : ", "))}</p>}
          {own.length > 0 && <p className="sheet-meta">{t.touched.own(own.length)}</p>}
          {left.length > 0 && <p className={decided.length > 0 ? "sheet-meta" : undefined}>{t.unsure.some(left.length)}</p>}
        </div>
        <div className="row-wrap">
          {again && first && (
            <button type="button" className={`btn btn-sm ${onCheck ? "" : "btn-primary"}`} onClick={() => again(first, true)}>
              {t.touched.again(first.length)}
            </button>
          )}
          <button type="button" className="btn btn-sm" onClick={() => setLater(about)}>
            {t.later}
          </button>
        </div>
      </div>
    );
  }
  /** People who were left out are in the file all the same. */
  const had = data && !data.joined ? data.rows + (data.excluded?.total ?? 0) : null;
  return (
    <div className="callout callout-warn data-notice" role="status">
      <FileClock size={18} aria-hidden="true" />
      <div className="callout-lines">
        {sources.length > 0 && <p>{m.changed(sources.join(locale === "ar" ? "، " : ", "))}</p>}
        {newer && open && (
          <p>
            {t.newer(open.fileName)} {newer.rows !== null && t.rows(newer.rows, had)}
          </p>
        )}
        {old.length > 0 && <p>{t.oldOnes(old.length)}</p>}
        {(sources.length > 0 || newer || onCheck) && <p className="sheet-meta">{sources.length > 0 || newer ? t.keeps : t.lookFirst}</p>}
      </div>
      <div className="row-wrap">
        {sources.length > 0 && (
          <button type="button" className="btn btn-sm btn-primary" onClick={onCombine} disabled={busy !== null}>
            {m.again}
          </button>
        )}
        {sources.length > 0 ? null : newer ? (
          <button type="button" className="btn btn-sm btn-primary" onClick={onOpenNew} disabled={busy !== null}>
            {t.open}
          </button>
        ) : (
          again && (
            <button type="button" className={`btn btn-sm ${onCheck ? "" : "btn-primary"}`} onClick={() => again(old)}>
              <RotateCcw size={15} aria-hidden="true" />
              {t.again}
            </button>
          )
        )}
        <button type="button" className="btn btn-sm" onClick={() => setLater(about)}>
          {t.later}
        </button>
      </div>
    </div>
  );
};
