import { planRecordText, sayDay, sayDifference } from "../i18n/planRecord";
import { documentText } from "../i18n/chapter";
import type { Chapter } from "./chapter";
import { titleOf } from "./outputExport";
import type { AnalysisItem, OutputItem } from "./outputs";
import { firstRun, isOfStudy, readPlan, type Difference, type PlanRecord, type Standing } from "./planRecord";
import type { PlansNow } from "./plansNow";

type Locale = "ar" | "en";
type StandingOf = PlansNow["standing"];

/** The numbers stay by the rules of today, and only the check of the model or the rule for a decision is newer. */
export type OldOnly = "check" | "rule";

/** What the thesis knows of a result beside its numbers: its place in the locked plans, whether the numbers are from before a change, and what a name in the file is called in the language of the text. */
export interface Beside {
  standing: StandingOf;
  stale: ReadonlySet<string>;
  /** Those of `stale` whose numbers stay: what a new calculation says better, or null where the numbers can be others. */
  oldOnly?: (item: AnalysisItem) => OldOnly | null;
  called: (name: string) => string;
}
export const NOT_BESIDE: Beside = { standing: () => null, stale: new Set(), called: (name) => name };

/** The entries behind a table from several results, as far as they are still in the list. `changed`: the entry holds other numbers now than the table. */
export const behind = ({ result }: AnalysisItem, items: OutputItem[]) =>
  (result.joined?.sources ?? []).flatMap(({ id, name }) => {
    const own = items.find((i): i is AnalysisItem => i.id === id && i.kind === "analysis");
    return own ? [{ own, name, changed: result.joined?.changed?.includes(id) === true }] : [];
  });

/** The same where every one of them is known as it stands in the table. With one that is gone, nobody can say that what the table holds was planned. */
export const wholeBehind = (item: AnalysisItem, items: OutputItem[]): AnalysisItem[] => {
  const known = behind(item, items).filter(({ changed }) => !changed);
  return known.length === item.result.joined?.sources.length ? known.map(({ own }) => own) : [];
};

const dayOf = (plan: PlanRecord | undefined, locale: Locale) => sayDay((plan && readPlan(plan)?.at) ?? "", locale);
/** What the methods say of the plans of the hypotheses that were approved before any test of the data, and that these results come from. */
export function lockedOn(items: AnalysisItem[], standing: StandingOf, locale: Locale): string[] {
  const said = items.flatMap((item) => {
    const is = standing(item);
    const plan = is?.plan && readPlan(is.plan);
    return plan && ["planned", "changed"].includes(is.state) && plan.seen === 0 && isOfStudy(plan) ? [planRecordText[locale].chapter.locked(dayOf(is.plan, locale), plan.near)] : [];
  });
  return [...new Set(said)];
}

/** What was changed in the data after the first numbers has a part of its own in the chapter, so only what was so at the first run counts here. */
function untold(item: AnalysisItem, { differences }: Standing, standing: StandingOf, changes: Chapter["changes"] = []): Difference[] {
  const ran = (x: Pick<AnalysisItem, "result">) => Date.parse(x.result.ranAt) || 0;
  const [first] = [item, ...(item.earlier ?? [])].sort((a, b) => ran(a) - ran(b));
  if (!first.made) return differences;
  // A change that leaves the numbers as they were leaves no earlier ones, but it says how the data were until then.
  const change = changes.find((c) => c.again.includes(item.id) && Date.parse(c.at) <= ran(first));
  if (first === item && !change) return differences;
  const made = change ? { ...first.made, work: { ...first.made.work, preparation: change.before } } : first.made;
  const aboutData = (d: Difference) => d.what === "prepared" || d.what === "answers";
  const then = standing({ ...item, made, result: first.result, earlier: undefined })?.differences ?? [];
  return [...differences.filter((d) => !aboutData(d)), ...then.filter(aboutData)];
}

/** What the chapter says of one result beside the locked plan; nothing when it is as planned. `isLater`: the chapter says already that the hypothesis, or its analysis, came after the first results. */
export function besidePlan(item: AnalysisItem, standing: StandingOf, isLater: { hypothesis: boolean; analysis: boolean }, locale: Locale, called: (name: string) => string, changes?: Chapter["changes"]): string {
  const is = standing(item);
  const t = planRecordText[locale];
  if (!is || isLater.hypothesis) return "";
  // What such a plan was before somebody changed it, nobody can tell.
  if (is.state === "broken") return t.file.broken;
  // Whoever asked the assistant for one analysis has made no plan of the thesis.
  if (!is.study) return "";
  switch (is.state) {
    case "changed": {
      const list = untold(item, is, standing, changes);
      return list.length > 0 ? t.chapter.changed(dayOf(is.plan, locale), list.map((d) => sayDifference(d, locale, called)).join(t.and)) : "";
    }
    case "late": return isLater.analysis ? "" : t.chapter.late(dayOf(is.plan, locale));
    case "exploratory": return t.chapter.exploratory(dayOf(is.study, locale));
    case "outside": return t.chapter.outside(dayOf(is.study, locale));
    case "before": return t.chapter.before(dayOf(is.study, locale));
    // The older plan is only a note. What the locked one says of this analysis is known.
    case "unknown": return t.chapter[firstRun(item) < Date.parse(readPlan(is.study)?.at ?? "") ? "before" : "outside"](dayOf(is.study, locale));
    default: return "";
  }
}

/**
 * What a file of single results says of one of them beside the locked plan; nothing in a study without a plan. Such a file
 * has no part about later changes of the data, so every difference is named here.
 */
export function planLine(item: OutputItem, standing: StandingOf, locale: Locale, called: (name: string) => string = (name) => name, items: OutputItem[] = []): string {
  if (item.kind !== "analysis") return "";
  // A table from several results is no analysis of its own.
  const lines = behind(item, items).flatMap(({ own, name, changed }) => {
    const line = changed ? "" : planLine(own, standing, locale, called);
    return line ? [`${name ?? titleOf(own, locale)}: ${line}`] : [];
  });
  if (lines.length > 0) return lines.join(" ");
  const is = standing(item);
  if (!is) return "";
  const { chapter: t, file, and } = planRecordText[locale];
  const day = (plan: PlanRecord | undefined) => dayOf(plan, locale);
  switch (is.state) {
    case "planned": return file.planned(day(is.plan), is.plan && readPlan(is.plan)?.near);
    case "late": return t.late(day(is.plan));
    case "changed": return [t.changed(day(is.plan), is.differences.map((d) => sayDifference(d, locale, called)).join(and)), ...(is.approved ? [file.approved(day(is.approved))] : [])].join(" ");
    case "exploratory": return is.study ? t.exploratory(day(is.study)) : file.exploratory;
    case "outside": return is.study ? t.outside(day(is.study)) : file.exploratory;
    case "before": return is.study ? t.before(day(is.study)) : file.before;
    case "unknown": return is.study ? besidePlan(item, standing, { hypothesis: false, analysis: false }, locale, called) : file.unknown;
    case "broken": return file.broken;
  }
}

/** What a file says under a single result: that its numbers are old, and what it is beside the locked plan. */
export const besideLine = (item: OutputItem, { standing, stale, called }: Beside, locale: Locale, items: OutputItem[]): string =>
  [stale.has(item.id) ? documentText(locale, false).oldNumbers : "", planLine(item, standing, locale, called, items)].filter(Boolean).join(" ");
