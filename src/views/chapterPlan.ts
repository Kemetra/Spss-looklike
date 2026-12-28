import { planRecordText, sayDay, sayDifference } from "../i18n/planRecord";
import type { Chapter } from "./chapter";
import type { AnalysisItem, OutputItem } from "./outputs";
import { firstRun, isOfStudy, readPlan, type Difference, type PlanRecord, type Standing } from "./planRecord";
import type { PlansNow } from "./plansNow";

type Locale = "ar" | "en";
type StandingOf = PlansNow["standing"];

const dayOf = (plan: PlanRecord | undefined, locale: Locale) => sayDay((plan && readPlan(plan)?.at) ?? "", locale);
/** The days of the plans of the hypotheses that were approved before any test of the data, and that these results come from. */
export function lockedOn(items: AnalysisItem[], standing: StandingOf, locale: Locale): string[] {
  const days = items.flatMap((item) => {
    const is = standing(item);
    const plan = is?.plan && readPlan(is.plan);
    return plan && ["planned", "changed"].includes(is.state) && plan.seen === 0 && isOfStudy(plan) ? [dayOf(is.plan, locale)] : [];
  });
  return [...new Set(days)].map((day) => planRecordText[locale].chapter.locked(day));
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
  // Whoever asked the assistant for one analysis has made no plan of the thesis.
  if (!is?.study || isLater.hypothesis) return "";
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
export function planLine(item: OutputItem, { standing, broken }: Pick<PlansNow, "standing" | "broken">, locale: Locale, called: (name: string) => string = (name) => name): string {
  const is = standing(item);
  if (!is || item.kind !== "analysis") return "";
  const { chapter: t, file, and } = planRecordText[locale];
  const base = is.plan ?? is.study;
  // Where no single plan is named, the sentence rests on all of them.
  if (base ? broken.has(base.id) : is.state !== "unknown" && broken.size > 0) return file.broken;
  const day = (plan: PlanRecord | undefined) => dayOf(plan, locale);
  switch (is.state) {
    case "planned": return file.planned(day(is.plan));
    case "late": return t.late(day(is.plan));
    case "changed": return [t.changed(day(is.plan), is.differences.map((d) => sayDifference(d, locale, called)).join(and)), ...(is.approved && !broken.has(is.approved.id) ? [file.approved(day(is.approved))] : [])].join(" ");
    case "exploratory": return is.study ? t.exploratory(day(is.study)) : file.exploratory;
    case "outside": return is.study ? t.outside(day(is.study)) : file.exploratory;
    case "before": return is.study ? t.before(day(is.study)) : file.before;
    case "unknown": return is.study ? besidePlan(item, standing, { hypothesis: false, analysis: false }, locale, called) : file.unknown;
  }
}
