import React, { useMemo } from "react";
import { RotateCcw } from "lucide-react";
import { useI18n } from "../i18n";
import { fileNowText, sayChanged } from "../i18n/fileNow";
import type { DatasetSummary } from "../types/dataAnalysis";
import { calledIn } from "../views/analysisChoices";
import { changedSince } from "../views/decisions";
import { useDataToday } from "../views/filesNow";
import { isItemOutOfDate, type AnalysisItem } from "../views/outputs";
import { isStep } from "../views/repeat";

/** Says when a result is from before the answers, or what the person decided about them, changed; and calculates it again. */
export const OldNumbers: React.FC<{ item: AnalysisItem; data: DatasetSummary | null }> = ({ item, data }) => {
  const { locale } = useI18n();
  const t = fileNowText[locale];
  const { files, preparedNow, again } = useDataToday();
  const old = isItemOutOfDate(item, data, files);
  const now = old || !isStep(item) ? null : preparedNow(item.made);
  const changed = useMemo(() => (now && isStep(item) ? changedSince(item.made, now) : []), [now, item]);
  if (!old && changed.length === 0) return null;
  return (
    <div className="callout callout-warn old-numbers">
      <p>{old ? t.old : `${t.since(sayChanged(changed, locale, calledIn(data)))} ${t.sinceHint}`}</p>
      {isStep(item) && again && (
        <button type="button" className="btn btn-sm" onClick={() => again([item])}>
          <RotateCcw size={15} aria-hidden="true" />
          {t.again}
        </button>
      )}
    </div>
  );
};
