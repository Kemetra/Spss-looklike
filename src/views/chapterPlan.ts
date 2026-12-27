import { planRecordText, sayDay, sayDifference } from "../i18n/planRecord";
import type { AnalysisItem } from "./outputs";
import { readPlan, type Difference, type Standing } from "./planRecord";
import type { PlansNow } from "./plansNow";

type Locale = "ar" | "en";
type StandingOf = PlansNow["standing"];

const dayOf = ({ plan }: Standing, locale: Locale) => sayDay((plan && readPlan(plan)?.at) ?? "", locale);
/** The days of the plans that were approved before any test of the data, and that these results come from. */
export function lockedOn(items: AnalysisItem[], standing: StandingOf, locale: Locale): string[] {
  const days = items.flatMap((item) => {
    const is = standing(item);
    return is?.plan && ["planned", "changed"].includes(is.state) && readPlan(is.plan)?.seen === 0 ? [dayOf(is, locale)] : [];
  });
  return [...new Set(days)].map((day) => planRecordText[locale].chapter.locked(day));
}

/** What was changed in the data after the first numbers has a part of its own in the chapter, so only what was so at the first run counts here. */
function untold(item: AnalysisItem, { differences }: Standing, standing: StandingOf): Difference[] {
  const ran = (x: Pick<AnalysisItem, "result">) => Date.parse(x.result.ranAt) || 0;
  const [first] = [item, ...(item.earlier ?? [])].sort((a, b) => ran(a) - ran(b));
  if (first === item || !first.made) return differences;
  const aboutData = (d: Difference) => d.what === "prepared" || d.what === "answers";
  const then = standing({ ...item, made: first.made, result: first.result, earlier: undefined })?.differences ?? [];
  return [...differences.filter((d) => !aboutData(d)), ...then.filter(aboutData)];
}

/** What the chapter says of one result beside the locked plan; nothing when it is as planned. `isLater`: the chapter says already that the hypothesis, or its analysis, came after the first results. */
export function besidePlan(item: AnalysisItem, standing: StandingOf, isLater: { hypothesis: boolean; analysis: boolean }, locale: Locale, called: (name: string) => string): string {
  const is = standing(item);
  const t = planRecordText[locale];
  if (!is || isLater.hypothesis) return "";
  switch (is.state) {
    case "changed": {
      const list = untold(item, is, standing);
      return list.length > 0 ? t.chapter.changed(dayOf(is, locale), list.map((d) => sayDifference(d, locale, called)).join(t.and)) : "";
    }
    case "late": return isLater.analysis ? "" : t.chapter.late(dayOf(is, locale));
    case "exploratory": return t.chapter.exploratory;
    case "before": return t.chapter.before;
    default: return "";
  }
}
