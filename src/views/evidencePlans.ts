import { evidencePackText } from "../i18n/evidencePack";
import { kindName, planRecordText, sayDifference, sayProposer, sayWhen } from "../i18n/planRecord";
import type { Preparation } from "../types/dataAnalysis";
import type { AnalysisItem } from "./outputs";
import { isBesideStudy, namesIn, readPlan, resultsOf, type Difference, type LockedPlan, type PlanRecord } from "./planRecord";
import type { PlansNow } from "./plansNow";
import { numberOf } from "./repeat";

type Locale = "ar" | "en";

/** The plans as the page knows them. `same`: the ids of those whose text still has its fingerprint. */
export interface PackPlans extends Pick<PlansNow, "plans" | "old" | "standing"> {
  same: ReadonlySet<string>;
}

export interface PackedPlan {
  /** The file with its exact text; null when that would tell answers of people, or what somebody wrote. */
  file: string | null;
  fingerprint: string;
  isSame: boolean;
  at: string;
  when: string;
  who: string;
  seen: string;
  analyses: { hypotheses: string; what: string; found: { n: string; state: string }[] }[];
}
/** What a result is beside the plans, in words and for a program. */
export interface PackedStanding {
  state: string;
  code: string;
  plan: number | null;
  differences: string[];
}

/** The columns whose answers each part of a preparation names; null for something that no list of columns can cover. A new part has to be judged here. */
const TELLS: { [K in keyof Required<Preparation>]: (part: NonNullable<Preparation[K]>) => string[] | null } = {
  // It names columns and nobody's answer. A part that comes to it later has to be judged first.
  design: (d) => (Object.keys(d).every((part) => ["rows", "unit", "chance"].includes(part)) ? [] : null),
  // What a column means says nothing about anybody's answer.
  meanings: () => [],
  mends: (all) => all.map((m) => m.column),
  orders: (all) => all.map((o) => o.column),
  excluded: (all) => all.flatMap((e) => (e.type === "answer" ? [e.column] : [])),
  missing: () => [],
  codings: (all) => all.flatMap((c) => c.columns),
  // The topics of written answers, by which one can tell who wrote what.
  themes: (all) => (all.length > 0 ? null : []),
  axes: () => [],
  joined: (join) => [join.role],
  words: () => [],
};

/** Whether the exact text of a plan names no answer of a column that is not known to be clear. */
function isClear(plan: LockedPlan, clear: ReadonlySet<string>): boolean {
  const prepared = Object.entries(plan.preparation).flatMap(([part, value]) => (value === null || value === undefined ? [] : ((TELLS as Record<string, ((x: never) => string[] | null) | undefined>)[part]?.(value as never) ?? [null])));
  const asked = plan.analyses.flatMap(({ request: { only, rating, more } }) => [...(only ? [only.column] : []), ...(rating?.accepted.length || more?.accepted.length ? [null] : [])]);
  return [...prepared, ...asked].every((key) => key !== null && clear.has(plan.columns[Number(numberOf(key)) - 1]));
}

/** `folderOf`: where a result is in the pack. */
export function packedPlans({ plans, same, standing }: PackPlans, analyses: AnalysisItem[], folderOf: (item: AnalysisItem) => string, clear: ReadonlySet<string> | null, locale: Locale): { packed: PackedPlan[]; files: { name: string; text: string }[]; unread: number; lost: number } {
  const [t, p] = [planRecordText[locale], evidencePackText[locale].page];
  const comma = locale === "ar" ? "، " : ", ";
  const files: { name: string; text: string }[] = [];
  let [unread, lost, place] = [0, 0, 0];
  const packed = plans.flatMap((record: PlanRecord): PackedPlan[] => {
    const plan = readPlan(record);
    if (!plan) {
      if (same.has(record.id)) unread++;
      else lost++;
      return [];
    }
    // The number of a file is the number of its plan on the page, also where the text of another plan is left out.
    const n = String(++place).padStart(2, "0");
    // A request, or a comment of the supervisor, can say anything about anyone. So no pack has these words.
    const file = !plan.request && (clear === null || isClear(plan, clear)) ? `plans/${n}.json` : null;
    if (file) files.push({ name: file, text: record.text });
    const results = resultsOf(record, analyses, standing, !same.has(record.id));
    return [
      {
        file,
        fingerprint: record.fingerprint,
        isSame: same.has(record.id),
        at: plan.at,
        when: sayWhen(plan.at, locale),
        who: `${sayProposer(plan, locale)}${isBesideStudy(plan, plans) ? ` ${t.question}` : ""}`,
        seen: plan.data.sample ? t.sample : t.seen(plan.seen, plan.near),
        analyses: plan.analyses.map(({ hypotheses, request, again }, place) => {
          const names = namesIn(plan, request);
          return {
            hypotheses: hypotheses.map((h) => plan.hypotheses[h]?.text).filter(Boolean).join("; "),
            what: `${kindName(request.analysis, locale)}: ${[...new Set(Object.values(names).flat())].join(comma)}${again ? `. ${t.again}` : ""}`,
            found: results[place].map(({ item, state }) => ({ n: folderOf(item), state: state ? p.planState[state] : "" })),
          };
        }),
      },
    ];
  });
  return { packed, files, unread, lost };
}

/** `clear`: null when the pack holds the answers anyway. */
export function packedStanding({ plans, same, standing }: PackPlans, item: AnalysisItem, clear: ReadonlySet<string> | null, hidden: string, locale: Locale): PackedStanding | null {
  const is = standing(item);
  if (!is) return null;
  const open = (d: Difference): Difference => (d.what === "group" && clear && !clear.has(d.name) ? { ...d, text: hidden } : d);
  const said = (d: Difference) => (d.what === "setting" && clear && ["rating.accepted", "more.accepted"].includes(d.setting) ? sayDifference({ ...d, planned: null, done: null }, locale) : sayDifference(open(d), locale));
  // Beside "changed outside the app", the number of a plan that is as it was locked would say that of the wrong one.
  const place = is.plan && !(is.state === "broken" && same.has(is.plan.id)) ? plans.filter((x) => readPlan(x)).indexOf(is.plan) : -1;
  return { state: evidencePackText[locale].page.planState[is.state], code: is.state, plan: place < 0 ? null : place + 1, differences: is.differences.map(said) };
}
