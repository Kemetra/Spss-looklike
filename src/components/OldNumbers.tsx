import React, { useMemo } from "react";
import { RotateCcw } from "lucide-react";
import { useI18n } from "../i18n";
import { fileNowText, sayChanged } from "../i18n/fileNow";
import type { DatasetSummary } from "../types/dataAnalysis";
import { calledIn } from "../views/analysisChoices";
import type { Beside } from "../views/chapterPlan";
import { changedSince, isOwnOnly, type Changed } from "../views/decisions";
import { ENGINE, canDiffer, olderRules } from "../views/engineRules";
import { useDataToday } from "../views/filesNow";
import { isItemOutOfDate, type AnalysisItem, type OutputItem } from "../views/outputs";
import { usePlansNow } from "../views/plansNow";
import { isStep } from "../views/repeat";

/** What was decided in another way since a result was calculated. */
function useChanged(item: OutputItem): Changed[] {
  const { preparedNow } = useDataToday();
  const now = isStep(item) ? preparedNow(item.made) : null;
  return useMemo(() => (now && isStep(item) ? changedSince(item.made, now, item.result.notes) : []), [now, item]);
}

/** Whether an older version of the app calculated a result by rules that can give other numbers. */
const byOther = (item: OutputItem) => item.kind === "analysis" && canDiffer(item.result);

/** The entries whose numbers are from before their file, what was decided about it, or the rules of the app changed. Every page and file that calls a number old goes by this. `data`: the open file, for results that do not know what they were made of. */
export function useOldOnes(items: OutputItem[], data: DatasetSummary | null = null): OutputItem[] {
  const { files, old, preparedNow } = useDataToday();
  return useMemo(
    () =>
      items.filter((i) => {
        if (old.some((o) => o.id === i.id) || byOther(i) || (i.kind === "analysis" && isItemOutOfDate(i, data, files))) return true;
        const now = isStep(i) ? preparedNow(i.made) : null;
        return now !== null && isStep(i) && changedSince(i.made, now, i.result.notes).length > 0;
      }),
    [items, data, files, old, preparedNow],
  );
}

/** The same by their places in the output, for the checks of a thesis. */
export function useStale(items: OutputItem[], data: DatasetSummary | null = null): ReadonlySet<string> {
  const old = useOldOnes(items, data);
  return useMemo(() => new Set(old.map((i) => i.id)), [old]);
}

/** What a text says of these results beside their numbers. */
export function useBeside(items: OutputItem[], data: DatasetSummary | null = null): Pick<Beside, "standing" | "stale"> {
  const { standing } = usePlansNow();
  const stale = useStale(items, data);
  return useMemo(() => ({ standing, stale }), [standing, stale]);
}

/** Marks a result with old numbers in the list, so that nobody has to open them all to find it. */
export const OldMark: React.FC<{ item: OutputItem }> = ({ item }) => {
  const { locale } = useI18n();
  const { old } = useDataToday();
  const changed = useChanged(item);
  if (changed.length === 0 && !old.some((o) => o.id === item.id) && !byOther(item)) return null;
  return (
    <span className="old-mark" role="img" aria-label={fileNowText[locale].mark} title={fileNowText[locale].mark}>
      <RotateCcw size={14} aria-hidden="true" />
    </span>
  );
};

/** Says when a result is from before the answers, what the person decided about them, or the rules of the app changed; and calculates it again. */
export const OldNumbers: React.FC<{ item: AnalysisItem; data: DatasetSummary | null }> = ({ item, data }) => {
  const { locale } = useI18n();
  const t = fileNowText[locale];
  const { files, again } = useDataToday();
  const old = isItemOutOfDate(item, data, files);
  const changed = useChanged(item);
  const rules = olderRules(item.result);
  const differs = byOther(item);
  if (!old && changed.length === 0 && !differs) return rules === null ? null : <p className="sheet-meta">{t.sameRules(rules, ENGINE)}</p>;
  const isOwn = !old && !differs && isOwnOnly(changed);
  return (
    <div className="callout callout-warn old-numbers">
      <div className="callout-lines">
        {(old || changed.length > 0) && <p>{old ? t.old : `${t.since(sayChanged(changed, locale, calledIn(data)))} ${isOwn ? t.touched.own(null) : t.sinceHint}`}</p>}
        {differs && <p>{t.otherRules(rules!, ENGINE)}</p>}
      </div>
      {isStep(item) && again && !isOwn && (
        <button type="button" className="btn btn-sm" onClick={() => again([item])}>
          <RotateCcw size={15} aria-hidden="true" />
          {t.again}
        </button>
      )}
    </div>
  );
};
