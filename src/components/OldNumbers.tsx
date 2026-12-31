import React, { useCallback, useMemo } from "react";
import { CircleHelp, RotateCcw } from "lucide-react";
import { useI18n } from "../i18n";
import { fileNowText, sayChanged } from "../i18n/fileNow";
import { quoted } from "../i18n/mends";
import type { DatasetSummary } from "../types/dataAnalysis";
import { calledIn } from "../views/analysisChoices";
import type { Beside, OldOnly } from "../views/chapterPlan";
import { changedSince, isOwnOnly, unsureAxes, type AxisUnsure, type Changed } from "../views/decisions";
import { ENGINE, canDiffer, canLeaveOpen, canProveImpossible, numbersCanDiffer, olderRules } from "../views/engineRules";
import { useDataToday, type DataToday } from "../views/filesNow";
import { isItemOutOfDate, type AnalysisItem, type OutputItem } from "../views/outputs";
import { usePlansNow } from "../views/plansNow";
import { isStep } from "../views/repeat";

/** What was decided in another way since a result was calculated. */
function useChanged(item: OutputItem): Changed[] {
  const { preparedNow } = useDataToday();
  const now = isStep(item) ? preparedNow(item.made) : null;
  return useMemo(() => (now && isStep(item) ? changedSince(item.made, now, item.result.notes) : []), [now, item]);
}

/** Changed axes that nobody can tell whether they belong in a result. */
function useUnsure(item: OutputItem): AxisUnsure[] {
  const { preparedNow } = useDataToday();
  const now = isStep(item) ? preparedNow(item.made) : null;
  return useMemo(() => (now && isStep(item) ? unsureAxes(item.made, now) : []), [now, item]);
}

/** The same question for several results at once. Data that left the thesis have no preparation of today to compare with. */
export function useIsUnsure(): (item: AnalysisItem) => boolean {
  const { preparedNow } = useDataToday();
  return useCallback(
    (item) => {
      if (!isStep(item)) return false;
      const now = preparedNow(item.made);
      return now === null || unsureAxes(item.made, now).length > 0;
    },
    [preparedNow],
  );
}

/** Whether an older version of the app calculated a result by rules that can give other numbers, or another decision. */
function useByOther(): (item: OutputItem) => boolean {
  const { unsaid } = useDataToday();
  return (item) => item.kind === "analysis" && (canDiffer(item.result) || unsaid?.(item) === true);
}

/** The entries whose numbers are from before their file, what was decided about it, or the rules of the app changed. Every page and file that calls a number old goes by this. `data`: the open file, for results that do not know what they were made of. */
export function useOldOnes(items: OutputItem[], data: DatasetSummary | null = null): OutputItem[] {
  const { files, old, preparedNow, unsaid } = useDataToday();
  return useMemo(
    () =>
      items.filter((i) => {
        if (old.some((o) => o.id === i.id) || (i.kind === "analysis" && canDiffer(i.result)) || unsaid?.(i) || (i.kind === "analysis" && isItemOutOfDate(i, data, files))) return true;
        const now = isStep(i) ? preparedNow(i.made) : null;
        return now !== null && isStep(i) && changedSince(i.made, now, i.result.notes).length > 0;
      }),
    [items, data, files, old, preparedNow, unsaid],
  );
}

/** The same by their places in the output, for the checks of a thesis. */
export function useStale(items: OutputItem[], data: DatasetSummary | null = null): ReadonlySet<string> {
  const old = useOldOnes(items, data);
  return useMemo(() => new Set(old.map((i) => i.id)), [old]);
}

/** Of a result that is old: whether only the check of its model or the rule for a decision is, and its numbers stay. */
export const oldOnlyIn = ({ files, old, preparedNow }: DataToday, data: DatasetSummary | null) => (item: AnalysisItem): OldOnly | null => {
  if (old.some((o) => o.id === item.id) || numbersCanDiffer(item.result) || isItemOutOfDate(item, data, files)) return null;
  const now = isStep(item) ? preparedNow(item.made) : null;
  if (now && isStep(item) && changedSince(item.made, now, item.result.notes).length > 0) return null;
  return canProveImpossible(item.result) ? "check" : "rule";
};

/** What a text says of these results beside their numbers. */
export function useBeside(items: OutputItem[], data: DatasetSummary | null = null): Pick<Beside, "standing" | "stale" | "oldOnly"> {
  const { standing } = usePlansNow();
  const today = useDataToday();
  const stale = useStale(items, data);
  return useMemo(() => ({ standing, stale, oldOnly: oldOnlyIn(today, data) }), [standing, stale, today, data]);
}

/** Marks a result with old numbers in the list, and one where the app does not know whether a changed axis belongs in it, so that nobody has to open them all to find it. `data`: the open file, for results that do not know what they were made of. */
export const OldMark: React.FC<{ item: OutputItem; data?: DatasetSummary | null }> = ({ item, data = null }) => {
  const { locale } = useI18n();
  const today = useDataToday();
  const { old } = today;
  const byOther = useByOther();
  const changed = useChanged(item);
  const unsure = useUnsure(item);
  const isOlder = old.some((o) => o.id === item.id);
  const { mark, markCheck, markRule, unsure: u } = fileNowText[locale];
  const isNumbers = isOlder || changed.length > 0 || (item.kind === "analysis" && numbersCanDiffer(item.result));
  const only = item.kind === "analysis" ? oldOnlyIn(today, data)(item) : null;
  const said = only === null ? mark : only === "check" ? markCheck : markRule;
  return (
    <>
      {(isNumbers || byOther(item)) && (
        <span className="old-mark" role="img" aria-label={said} title={said}>
          <RotateCcw size={14} aria-hidden="true" />
        </span>
      )}
      {!isOlder && unsure.length > 0 && (
        <span className="unsure-mark" role="img" aria-label={u.mark} title={u.mark}>
          <CircleHelp size={14} aria-hidden="true" />
        </span>
      )}
    </>
  );
};

/** Says when a result is from before the answers, what the person decided about them, or the rules of the app changed; and calculates it again. */
export const OldNumbers: React.FC<{ item: AnalysisItem; data: DatasetSummary | null }> = ({ item, data }) => {
  const { locale } = useI18n();
  const t = fileNowText[locale];
  const { files, again, unsaid } = useDataToday();
  const byOther = useByOther();
  const old = isItemOutOfDate(item, data, files);
  const changed = useChanged(item);
  const open = useUnsure(item);
  const unsure = old ? [] : open;
  const rules = olderRules(item.result);
  const differs = byOther(item);
  const isOld = old || changed.length > 0 || differs;
  if (!isOld && unsure.length === 0) return rules === null ? null : <p className="sheet-meta">{t.sameRules(rules, ENGINE)}</p>;
  const isOwn = !old && !differs && isOwnOnly(changed);
  return (
    <div className="callout callout-warn old-numbers">
      <div className="callout-lines">
        {(old || changed.length > 0) && <p>{old ? t.old : `${t.since(sayChanged(changed, locale, calledIn(data)))} ${isOwn ? t.touched.own(null) : t.sinceHint}`}</p>}
        {differs && <p>{[numbersCanDiffer(item.result) ? t.otherRules(rules!, ENGINE) : t.sameNumbers(rules!, ENGINE), canProveImpossible(item.result) && t.halfChecked, unsaid?.(item) ? t.sharedUnsaid : canLeaveOpen(item.result) && t.canBeOpen].filter(Boolean).join(" ")}</p>}
        {unsure.map(({ name, as }) => (
          <p key={JSON.stringify([name, as])}>{t.unsure.one(quoted(name, locale), as === null ? null : quoted(as, locale))}</p>
        ))}
        {unsure.length > 0 && !isOwn && <p>{t.unsure.hint}</p>}
      </div>
      {isStep(item) && again && !isOwn && (
        <button type="button" className="btn btn-sm" onClick={() => (isOld ? again([item]) : again([item], true))}>
          <RotateCcw size={15} aria-hidden="true" />
          {isOld ? t.again : t.unsure.again}
        </button>
      )}
    </div>
  );
};
