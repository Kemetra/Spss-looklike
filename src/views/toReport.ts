import type { DataAnalysisResult, DatasetSummary, DesignRecord, ResultTable } from "../types/dataAnalysis";
import { isObject } from "./analysisChoices";
import type { Chapter } from "./chapter";
import { yoursIn } from "./chapterNeeds";
import { hasGaps, testName } from "./findings";
import { isDoubted } from "./modelChecks";
import { titleOf } from "./outputExport";
import type { AnalysisItem, OutputItem } from "./outputs";
import { overTime } from "./papers";
import { isTest, readPlan } from "./planRecord";
import type { PlansNow } from "./plansNow";
import type { PriorBoard } from "./priorStudies";
import { scaleOf } from "./scaleName";
import { sayChance, sayDesign } from "./studyDesign";
import { itemsIn, sayIn, sayWithin, translated, type ThesisWords } from "./thesisWords";
import { vivaItems } from "./viva";
import { sayWriter } from "../i18n/planRecord";
import { toReportText } from "../i18n/toReport";

/** What a thesis still has to say. The points come from published standards; the app fills in what its saved results show, and only the person says what stands in the thesis. */

type Locale = "ar" | "en";
export type ReportPart = "method" | "results" | "discussion" | "ends";
export const REPORT_PARTS: readonly ReportPart[] = ["method", "results", "discussion", "ends"];
/** Where the app holds what a point needs. */
export type ReportPlace = "prepare" | "papers" | "chapter" | "prior" | "analyse";

/** Every point, in the order of a thesis, with the items of the standards that ask for it. docs/plans/2026-12-28-templates-and-what-to-report.md says when they were read. */
export const POINTS = {
  design: { part: "method", from: "STROBE 4 · CROSS 4 · JARS: Conditions and Design" },
  when: { part: "method", from: "STROBE 5 · CROSS 7b · JARS: Recruitment" },
  who: { part: "method", from: "STROBE 6a · CROSS 6a · JARS: Inclusion and Exclusion" },
  reached: { part: "method", from: "STROBE 6a · CROSS 6b, 6d · JARS: Sampling Procedures" },
  size: { part: "method", from: "STROBE 10 · CROSS 6c · JARS: Sample Size, Power, and Precision" },
  ethics: { part: "method", from: "CROSS 9a, 9c · JARS: Sampling Procedures" },
  chance: { part: "method", from: "CONSORT 17a, 17b, 18, 19, 20a" },
  pairs: { part: "method", from: "Kenny" },
  places: { part: "method", from: "STROBE 12d · CROSS 6b" },
  times: { part: "method", from: "STROBE 12d · CROSS 10e" },
  questionnaire: { part: "method", from: "STROBE 8 · CROSS 5a–5d · JARS: Measures and Covariates" },
  given: { part: "method", from: "CROSS 7a, 7c · JARS: Data Collection" },
  raters: { part: "method", from: "GRRAS · JARS: Psychometrics" },
  scoring: { part: "method", from: "STROBE 11 · CROSS 5b, 10b" },
  missing: { part: "method", from: "STROBE 12c, 14b · CROSS 10c · JARS: Data Diagnostics" },
  tests: { part: "method", from: "STROBE 12a · CROSS 10a · JARS: Analytic Strategy" },
  planned: { part: "method", from: "STROBE 17 · JARS: Analytic Strategy" },
  software: { part: "method", from: "CROSS 10a · JARS: Statistics and Data Analysis" },
  flow: { part: "results", from: "STROBE 13a, 13b · CROSS 11a–11c · JARS: Participant Flow" },
  people: { part: "results", from: "STROBE 14a · CROSS 12 · JARS: Participant Characteristics" },
  level: { part: "results", from: "STROBE 15 · JARS: Statistics and Data Analysis" },
  reliability: { part: "results", from: "CROSS 5b · JARS: Psychometrics" },
  questions: { part: "results", from: "JARS: Statistics and Data Analysis, Support of Original Hypotheses" },
  numbers: { part: "results", from: "STROBE 16a · CROSS 13a · JARS: Statistics and Data Analysis" },
  assumptions: { part: "results", from: "CROSS 13b · JARS: Statistics and Data Analysis" },
  answers: { part: "discussion", from: "STROBE 18, 20 · CROSS 15 · JARS: Support of Original Hypotheses" },
  others: { part: "discussion", from: "STROBE 20 · JARS: Similarity of Results" },
  limits: { part: "discussion", from: "STROBE 19 · CROSS 14 · JARS: Interpretation" },
  apply: { part: "discussion", from: "STROBE 21 · CROSS 16 · JARS: Generalizability" },
  money: { part: "ends", from: "STROBE 22 · CROSS 17, 18 · JARS: Author Note" },
  ai: { part: "ends", from: "APA 2025" },
} as const satisfies Record<string, { part: ReportPart; from: string }>;
export type PointId = keyof typeof POINTS;
/** The standards behind the points, looked up on the web on 2026-12-28. The part between two asterisks is in italics. */
export const STANDARDS: { short: string; full: string }[] = [
  { short: "STROBE", full: "von Elm, E., Altman, D. G., Egger, M., Pocock, S. J., Gøtzsche, P. C., & Vandenbroucke, J. P. (2007). The Strengthening the Reporting of Observational Studies in Epidemiology (STROBE) statement: Guidelines for reporting observational studies. *PLoS Medicine, 4*(10), Article e296. https://doi.org/10.1371/journal.pmed.0040296" },
  { short: "CROSS", full: "Sharma, A., Duc, N. T. M., Thang, T. L. L., Nam, N. H., Ng, S. J., Abbas, K. S., Huy, N. T., Marušić, A., et al. (2021). A consensus-based checklist for reporting of survey studies (CROSS). *Journal of General Internal Medicine, 36*(10), 3179–3187. https://doi.org/10.1007/s11606-021-06737-1" },
  { short: "JARS", full: "Appelbaum, M., Cooper, H., Kline, R. B., Mayo-Wilson, E., Nezu, A. M., & Rao, S. M. (2018). Journal article reporting standards for quantitative research in psychology: The APA Publications and Communications Board task force report. *American Psychologist, 73*(1), 3–25. https://doi.org/10.1037/amp0000191" },
  { short: "CONSORT", full: "Hopewell, S., Chan, A.-W., Collins, G. S., Hróbjartsson, A., et al. (2025). CONSORT 2025 statement: Updated guideline for reporting randomised trials. *BMJ, 389*, Article e081123. https://doi.org/10.1136/bmj-2024-081123" },
  { short: "GRRAS", full: "Kottner, J., Audigé, L., Brorson, S., Donner, A., Gajewski, B. J., Hróbjartsson, A., Roberts, C., Shoukri, M., & Streiner, D. L. (2011). Guidelines for Reporting Reliability and Agreement Studies (GRRAS) were proposed. *Journal of Clinical Epidemiology, 64*(1), 96–106." },
  { short: "Kenny", full: "Kenny, D. A. (2015). *Dyadic analysis*. https://davidakenny.net/dyad.htm" },
  { short: "APA 2025", full: "American Psychological Association. (2025). *APA Journals policy on generative AI: Additional guidance*. https://www.apa.org/pubs/journals/resources/publishing-tips/policy-generative-ai" },
];
const ALL = Object.keys(POINTS) as PointId[];
/** Points that only some studies have. The app shows them where the person said that theirs is one. */
const ONLY_SOME = ["chance", "pairs", "places", "times", "raters"] as const satisfies PointId[];

export interface ReportPoint {
  id: PointId;
  part: ReportPart;
  from: string;
  /** What the saved results already say about it, to write down. */
  found: string[];
  /** What the app looked for among its own analyses and did not find. */
  lacks: string[];
  /** Null: nothing in the app helps with it. */
  go: ReportPlace | null;
  /** When the person said that it is in the thesis; null while nobody has. */
  ticked: string | null;
  /** Results that it rests on were calculated after that. */
  again: boolean;
}

/** When the person said of each point that it stands in the thesis, or that the study does not need it. */
export type Reported = Record<string, string>;

/** Points of a later version stay in the file. A time that cannot be read is no answer. */
export const readReported = (raw: unknown): Reported =>
  isObject(raw) ? Object.fromEntries(Object.entries(raw).flatMap(([id, at]) => (typeof at === "string" && !Number.isNaN(Date.parse(at)) ? [[id, at]] : []))) : {};

/** The rest of what a file says about points, such as an answer in the form of a later version. It stays in the file. */
export function unreadReported(raw: unknown): Record<string, unknown> {
  const read = readReported(raw);
  return isObject(raw) ? Object.fromEntries(Object.entries(raw).filter(([id]) => !Object.hasOwn(read, id))) : {};
}

const unique = <T,>(all: T[]) => [...new Set(all)];
/** Tables whose rows are scales with a coefficient of reliability of their own, or the same measure at two times. */
const RELIABLE = ["pls_quality", "sem_quality", "twice"];
const namesOfRows = (t: ResultTable) => t.rows.flatMap((r) => r.label.names);

/** The scales whose reliability a result shows, and whether it shows one that has no name. */
function reliableIn(r: DataAnalysisResult): { names: string[]; nameless: boolean } {
  const scale = scaleOf(r);
  // The items of a test give one coefficient for the whole test, which has no name there.
  return { names: [...(scale?.name ? [scale.name] : []), ...r.tables.filter((t) => RELIABLE.includes(t.id)).flatMap(namesOfRows)], nameless: r.analysis === "test_items" || (scale !== null && !scale.name) };
}

/** An average of answers. One of ranks, of a gap or of drawn samples is none. */
const AVERAGE = /^(plain_|weighted_)?(mean|median)(_(here|gone|seen|filled))?(\||$)/;
/** Everything in a result that stands beside an average. A comparison of groups names it as its outcome. */
function averagedIn(r: DataAnalysisResult): string[] {
  // The table of places has the average number of people in a place.
  const shown = r.tables.filter((t) => t.id !== "places" && t.columns.some((c) => AVERAGE.test(c.key)));
  return shown.length === 0 ? [] : [...(r.outcome ? [r.outcome] : []), ...shown.flatMap((t) => [...(t.subject?.names ?? []), ...namesOfRows(t)])];
}

/** Tables whose rows are a column and one of its answers, with the people who gave it. */
const COUNTED_ROWS = ["asked_groups", "gone_shares", "weight_shares"];
/** The columns by which a result describes people. A test also shows how large its groups are, but only of those whom it could use. */
const describedIn = (r: DataAnalysisResult): string[] =>
  r.tables.flatMap((t) => {
    if (t.id === "frequencies") return t.subject?.names ?? [];
    if (t.id === "descriptives") return namesOfRows(t);
    if (t.id === "crosstab") return [r.outcome, r.group].filter((n): n is string => Boolean(n));
    return COUNTED_ROWS.includes(t.id) ? t.rows.flatMap((row) => row.label.names.slice(0, 1)) : [];
  });

/** Whether this is about how closely the two people of a pair agree. It is calculated as for raters, and neither of them rates anything. */
function isOfPair({ result, made }: AnalysisItem): boolean {
  if (!result.preparation.joined || !made) return Boolean(result.preparation.joined);
  // The same column of the first and of the second person ends with "a" and "b".
  const asked = made.request.variables.map((key) => /^(.+)[ab]$/.exec(key)?.[1]);
  return asked.length === 2 && asked[0] !== undefined && asked[0] === asked[1];
}

export interface Study {
  items: OutputItem[];
  chapter: Chapter | null;
  prior: PriorBoard;
  /** The names in both languages. What is there and what is missing is settled in the words that were written. */
  words: ThesisWords;
  /** The open data, for a study that has no result yet. */
  data: Pick<DatasetSummary, "design" | "joined"> | null;
  plans: Pick<PlansNow, "plans" | "old" | "standing" | "broken">;
}

/** The points for this study. Nothing here is ever ticked by the app. */
export function reportPoints({ items, words, chapter, prior, data, plans }: Study, reported: Reported, locale: Locale): ReportPoint[] {
  const t = toReportText[locale].facts;
  const at = locale === "ar" ? 1 : 0;
  const inScores = unique(items.flatMap((i) => (i.kind === "analysis" ? i.result.preparation.scores.map((s) => s.name) : [])));
  // Two names that would read the same stay as they were written.
  const say = sayWithin(inScores, sayIn(words, locale));
  const said = (names: string[]) => names.map(say);
  const titles = (some: AnalysisItem[]) => itemsIn(some, words, locale, items).map((i) => titleOf(i, locale));
  // Numbers of published studies have no people of this one behind them.
  const own = vivaItems(items, chapter).filter((i) => i.result.analysis !== "published");
  const all = items.filter((i): i is AnalysisItem => i.kind === "analysis" && i.result.analysis !== "published");
  const results = own.map((i) => i.result);
  const tests = own.filter((i) => isTest(i.result));
  const ofPeople = own.filter((i) => !overTime(i)).map((i) => i.result);

  const designs: { design: DesignRecord; joined: boolean }[] = results.flatMap(({ preparation: { design, joined } }) => (design ? [{ design, joined: Boolean(joined) }] : []));
  if (designs.length === 0 && data?.design) designs.push({ design: data.design, joined: Boolean(data.joined) });
  const joins = results.flatMap((r) => r.preparation.joined ?? []);
  const chances = results.flatMap((r) => r.preparation.chance ?? []);
  const rows = new Set(designs.map((d) => d.design.rows));
  const some: Record<(typeof ONLY_SOME)[number], boolean> = {
    chance: chances.some((c) => c.decided),
    pairs: rows.has("pairs"),
    places: rows.has("places"),
    times: rows.has("times"),
    raters: own.some((i) => i.result.analysis === "raters" && !isOfPair(i)) || results.some((r) => (r.preparation.themes ?? []).some((q) => q.second)),
  };

  const scores = results.flatMap((r) => r.preparation.scores);
  const scales = unique(scores.filter((s) => !s.total && s.items > 1).map((s) => s.name));
  // A check of a scale stands in the output also where the chapter does not link it.
  const checks = all.map((i) => reliableIn(i.result));
  const reliable = new Set(checks.flatMap((c) => c.names));
  const nameless = checks.filter((c) => c.nameless).length;
  const averaged = new Set(all.flatMap((i) => averagedIn(i.result)));
  // The level of a scale says nothing about who the people are, and neither does its mean or its difference in a pair.
  const measured = new Set([...inScores, ...joins.flatMap((j) => j.roles.flatMap((role) => inScores.map((n) => n.replace(` (${role})`, "")))), ...all.flatMap((i) => (i.result.preparation.differences ?? []).map((d) => d.name))]);
  const described = unique(all.flatMap((i) => describedIn(i.result))).filter((n) => !measured.has(n));
  const without = (have: Set<string>) => scales.filter((n) => !have.has(n));

  const standings = tests.map((i) => plans.standing(i)?.state ?? null);
  // A plan of an older version, and one that was changed outside the app, show nothing about a result.
  const told = standings.filter((s) => s !== null && s !== "unknown" && s !== "broken");
  const planned = standings.every((s) => s === null)
    ? [plans.plans.length > 0 || plans.old ? t.planSilent : t.noPlan]
    : [told.length > 0 && t.planned(told.filter((s) => s === "planned").length, tests.length), told.length < tests.length && t.plannedUnknown(tests.length - told.length)];
  // What was changed outside the app says nothing about who proposed it.
  const proposers = unique(plans.plans.flatMap((p) => (plans.broken.has(p.id) ? [] : (readPlan(p)?.by ?? []))).map((by) => sayWriter(by, locale)));
  const drafts = all.filter((i) => i.aiDraft);
  const writers = unique(drafts.flatMap((i) => (i.draftBy ? [sayWriter(i.draftBy, locale)] : [])));
  const yours = chapter && chapter.hypotheses.length > 0 ? yoursIn(chapter, items, locale) : null;
  const doubted = tests.filter((i) => isDoubted(i.result));
  const gaps = ofPeople.filter((r) => r.rowsUsed > 0 && hasGaps(r)).length;
  const excluded = unique(ofPeople.map((r) => r.preparation.excluded?.total ?? 0).filter((n) => n > 0));
  const names = unique(tests.flatMap((i) => testName(i.result, locale) ?? []));
  const versions = unique(results.map((r) => r.rVersion).filter(Boolean));

  type Facts = { found?: (string | false | null)[]; lacks?: (string | false | null)[]; go?: ReportPlace; rests?: AnalysisItem[] };
  const facts: Partial<Record<PointId, Facts>> = {
    design: {
      found: [...unique(designs.map((d) => sayDesign(translated(d.design, say), d.joined)?.[at] ?? "")), ...unique(chances.map((c) => sayChance(translated(c, say))[at]))],
      lacks: [designs.length === 0 && (results.length > 0 || data !== null) && t.designUnsaid],
      go: "prepare",
    },
    chance: { go: "prepare" },
    pairs: { found: unique(joins.map((j) => t.pairs(say(j.unit), said(j.roles), j.units))), go: "prepare" },
    raters: { rests: own.filter((i) => i.result.analysis === "raters") },
    scoring: { found: [scales.length > 0 && t.scores(said(scales))], go: "papers", rests: own.filter((i) => i.result.preparation.scores.length > 0) },
    missing: { found: [gaps > 0 && t.gaps(gaps, ofPeople.length)], go: "papers", rests: own },
    tests: { found: [names.length > 0 && t.tests(names)], go: "papers", rests: tests },
    planned: { found: tests.length > 0 ? planned : [], go: "chapter", rests: tests },
    software: { found: [versions.length > 0 && t.software(versions)], go: "papers" },
    flow: { found: [...excluded.map(t.excluded), ...unique(joins.flatMap((j) => (j.leftOut > 0 ? [t.unpaired(say(j.unit), said(j.roles), j.leftOut)] : [])))], rests: own },
    people: {
      found: [described.length > 0 && t.described(said(described))],
      lacks: [described.length === 0 && tests.length > 0 && t.notDescribed],
      go: "analyse",
      rests: all.filter((i) => describedIn(i.result).length > 0),
    },
    level: { lacks: [without(averaged).length > 0 && t.noAverage(said(without(averaged)))], go: "analyse", rests: all.filter((i) => averagedIn(i.result).some((n) => scales.includes(n))) },
    reliability: {
      found: [nameless > 0 && t.nameless(nameless)],
      lacks: [without(reliable).length > 0 && t.noReliability(said(without(reliable)))],
      go: "analyse",
      rests: all.filter((i) => reliableIn(i.result).names.length > 0),
    },
    questions: {
      lacks: yours ? [yours.untested.length > 0 && t.untested(said(yours.untested.map((h) => h.text))), yours.unfit.length > 0 && t.unfit(said(yours.unfit.map((h) => h.text))), yours.impossible.length > 0 && t.impossible(said(yours.impossible.map((h) => h.text))), yours.unsettled.length > 0 && t.unsettled(said(yours.unsettled.map((h) => h.text))), yours.direction.length > 0 && t.undecided(said(yours.direction.map((h) => h.text))), yours.open.length > 0 && t.open(said(yours.open.map((h) => h.text)))] : [],
      go: "chapter",
      rests: tests,
    },
    numbers: { go: "chapter", rests: tests },
    assumptions: { found: [doubted.length > 0 && t.doubted(titles(doubted))], go: "chapter", rests: tests },
    answers: { go: "chapter", rests: tests },
    others: { found: [prior.studies.length > 0 && t.studies(prior.studies.length)], go: "prior" },
    ai: { found: [proposers.length > 0 && t.aiPlans(proposers), drafts.length > 0 && t.aiDrafts(drafts.length, writers)] },
  };

  return ALL.filter((id) => !(ONLY_SOME as readonly PointId[]).includes(id) || some[id as (typeof ONLY_SOME)[number]]).map((id) => {
    const { found = [], lacks = [], go = null, rests = [] } = facts[id] ?? {};
    const ticked = Object.hasOwn(reported, id) ? reported[id] : null;
    const newest = Math.max(...rests.map((i) => Date.parse(i.result.ranAt)).filter((x) => !Number.isNaN(x)));
    const only = (texts: (string | false | null)[]) => texts.filter((x): x is string => Boolean(x));
    return { id, part: POINTS[id].part, from: POINTS[id].from + (id === "flow" && some.chance ? " · CONSORT 22a, 22b" : ""), found: only(found), lacks: only(lacks), go, ticked, again: ticked !== null && newest > Date.parse(ticked) };
  });
}

/** Points that the person has not answered, or has to look at again. */
export const openPoints = (points: ReportPoint[]) => points.filter((p) => p.ticked === null || p.again);
export const lackingPoints = (points: ReportPoint[]) => points.filter((p) => p.lacks.length > 0);
