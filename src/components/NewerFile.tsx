import React from "react";
import { useI18n } from "../i18n";
import { dataAnalysisText } from "../i18n/dataAnalysis";
import { fileNowText } from "../i18n/fileNow";
import { measurementsText } from "../i18n/measurements";
import { sameContents } from "../views/analysisChoices";
import { nameOf } from "../views/dataShelf";
import { seemsNewer } from "../views/newer";
import type { useDataAnalysis } from "../views/useDataAnalysis";
import { isolated } from "../i18n/direction";
import { quoted, shortList } from "../i18n/mends";

/**
 * New answers often come as a download under another name. The columns alone cannot tell them from a second
 * measurement or another group, so the person says which it is, with what the two files have in common before them.
 */
export const NewerFile: React.FC<{ session: ReturnType<typeof useDataAnalysis> }> = ({ session: { look, busy, openLooked, openAsNewer, measureLooked, cancelLook } }) => {
  const { locale } = useI18n();
  const t = fileNowText[locale];
  const m = measurementsText[locale];
  if (!look?.older) return null;
  const { entry, changes, again, missing } = look.older;
  const cells = changes?.changed.reduce((n, c) => n + c.cells, 0) ?? 0;
  const isFound = Boolean(missing) && sameContents(entry.work, look.summary);
  const isSame = changes !== null && cells === 0 && changes.matched === changes.old.rows && changes.matched === changes.new.rows;
  const isNewer = seemsNewer(look.older);
  const off = busy !== null;
  return (
    <div className="callout callout-warn stack newer-file" role="group" aria-label={t.isNewer(nameOf(entry))}>
      <strong>{t.isNewer(isolated(nameOf(entry), locale))}</strong>
      <p>
        {isFound ? t.sameAnswers : missing ? t.shownInstead(missing.length, entry.work.columns.length, shortList(missing.map((n) => quoted(n, locale)), locale)) : isSame ? t.sameAnswers : t.sameColumns} {again ? t.sameAgain(again.people, isolated(again.by, locale)) : changes && !isSame && `${t.found(changes.old.rows, changes.matched, changes.rowsAddedTotal, cells)} ${t.likely(isNewer)}`}
      </p>
      <p className="sheet-meta">{missing ? t.whatInstead : t.whatNewer}</p>
      <div className="row-wrap">
        <button type="button" className={`btn${isNewer ? " btn-primary" : ""}`} onClick={openAsNewer} disabled={off}>
          {t.yesNewer}
        </button>
        {/* The very same answers are no second measurement, and a file that is gone cannot be put together with another. */}
        {!isSame && !missing && (
          <button type="button" className={`btn${again ? " btn-primary" : ""}`} onClick={() => measureLooked(m.names)} disabled={off}>
            {m.same}
          </button>
        )}
        <button type="button" className={`btn${changes && !isNewer && !again ? " btn-primary" : ""}`} onClick={openLooked} disabled={off}>
          {t.noOther}
        </button>
        <button type="button" className="btn" onClick={cancelLook} disabled={off}>
          {dataAnalysisText[locale].look.cancel}
        </button>
      </div>
    </div>
  );
};
