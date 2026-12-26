import React, { useState } from "react";
import { FileClock, RotateCcw } from "lucide-react";
import { useI18n } from "../i18n";
import { fileNowText } from "../i18n/fileNow";
import { measurementsText } from "../i18n/measurements";
import type { CombinedFrom } from "../types/measurements";
import { sameContents } from "../views/analysisChoices";
import { useDataToday } from "../views/filesNow";
import { changedSources } from "../views/measurements";
import type { useDataAnalysis } from "../views/useDataAnalysis";

/**
 * New answers often come after the results are written. This says so on every page, first about the open file and
 * then about the results from before, because nobody looks for numbers that are old.
 */
export const DataNotice: React.FC<{
  analysis: ReturnType<typeof useDataAnalysis>;
  /** The page of the data is open, where new answers are looked through. */
  onCheck: boolean;
  onOpenNew: () => void;
  /** Set when the open file was made from several measurements. */
  combined?: CombinedFrom;
  onCombine: () => void;
}> = ({ analysis, onCheck, onOpenNew, combined, onCombine }) => {
  const { locale } = useI18n();
  const t = fileNowText[locale];
  const m = measurementsText[locale];
  const { files, old, again } = useDataToday();
  const [later, setLater] = useState("");
  const { data, source, offer, busy } = analysis;
  const open = data && source ? { ...data, source } : offer;
  const now = open && files(open);
  const newer = open && now && !sameContents(open, now) ? now : null;
  /** New answers in one of the measurements come first: the file that was made from them has to be made again. */
  const sources = combined ? changedSources(combined, files) : [];
  /** "Not now" holds until something else changes. */
  const about = JSON.stringify([newer?.sha256 ?? null, old.map((i) => [i.id, i.result.fileSha256]), sources]);
  if ((!newer && old.length === 0 && sources.length === 0) || about === later) return null;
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
