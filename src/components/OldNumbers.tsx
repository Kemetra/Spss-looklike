import React, { useMemo } from "react";
import { RotateCcw } from "lucide-react";
import { useI18n } from "../i18n";
import { fileNowText, sayChanged } from "../i18n/fileNow";
import type { DatasetSummary } from "../types/dataAnalysis";
import { calledIn } from "../views/analysisChoices";
import { changedSince, isOwnOnly, type Changed } from "../views/decisions";
import { useDataToday } from "../views/filesNow";
import { isItemOutOfDate, type AnalysisItem, type OutputItem } from "../views/outputs";
import { isStep } from "../views/repeat";

/** What was decided in another way since a result was calculated. */
function useChanged(item: OutputItem): Changed[] {
  const { preparedNow } = useDataToday();
  const now = isStep(item) ? preparedNow(item.made) : null;
  return useMemo(() => (now && isStep(item) ? changedSince(item.made, now, item.result.notes) : []), [now, item]);
}

/** The entries whose numbers are from before their file, or what was decided about it, changed. */
export function useOldOnes(items: OutputItem[]): OutputItem[] {
  const { old, preparedNow } = useDataToday();
  return useMemo(
    () =>
      items.filter((i) => {
        if (old.some((o) => o.id === i.id)) return true;
        const now = isStep(i) ? preparedNow(i.made) : null;
        return now !== null && isStep(i) && changedSince(i.made, now, i.result.notes).length > 0;
      }),
    [items, old, preparedNow],
  );
}

/** Marks a result with old numbers in the list, so that nobody has to open them all to find it. */
export const OldMark: React.FC<{ item: OutputItem }> = ({ item }) => {
  const { locale } = useI18n();
  const { old } = useDataToday();
  const changed = useChanged(item);
  if (changed.length === 0 && !old.some((o) => o.id === item.id)) return null;
  return (
    <span className="old-mark" role="img" aria-label={fileNowText[locale].mark} title={fileNowText[locale].mark}>
      <RotateCcw size={14} aria-hidden="true" />
    </span>
  );
};

/** Says when a result is from before the answers, or what the person decided about them, changed; and calculates it again. */
export const OldNumbers: React.FC<{ item: AnalysisItem; data: DatasetSummary | null }> = ({ item, data }) => {
  const { locale } = useI18n();
  const t = fileNowText[locale];
  const { files, again } = useDataToday();
  const old = isItemOutOfDate(item, data, files);
  const changed = useChanged(item);
  if (!old && changed.length === 0) return null;
  const isOwn = !old && isOwnOnly(changed);
  return (
    <div className="callout callout-warn old-numbers">
      <p>{old ? t.old : `${t.since(sayChanged(changed, locale, calledIn(data)))} ${isOwn ? t.touched.own(null) : t.sinceHint}`}</p>
      {isStep(item) && again && !isOwn && (
        <button type="button" className="btn btn-sm" onClick={() => again([item])}>
          <RotateCcw size={15} aria-hidden="true" />
          {t.again}
        </button>
      )}
    </div>
  );
};
