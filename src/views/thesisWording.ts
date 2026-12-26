import type { DataAnalysisResult, PlanLine } from "../types/dataAnalysis";
import { decide, resolve, type Chapter, type Decision } from "./chapter";
import { entriesOf, type ChapterEntry } from "./chapterEntries";
import { findingsOf, mentioned, pairCounts, type Finding } from "./findings";
import type { AnalysisItem, OutputItem } from "./outputs";
import { compareMethods, keysOfResult, methodsIn, type MethodId } from "./plannedMethods";
import { cutAround, sectionsOf } from "./planText";
import { isCited, readSentences, spelled, type PartKind, type Said } from "./thesisSentences";
import { claimsOf, numberingOf, type Claim, type Doubt, type Verdict } from "./thesisVerdicts";

/**
 * Compares what the sentences of a thesis say with the saved results: the decisions on its hypotheses, the size of its
 * sample, the tests it names, words of cause, and the numbers in its sentences. The file is only read. A sentence that
 * can be read in two ways is listed as one that could not be checked.
 */

export type RemarkState = "differs" | "old" | "missing" | "unknown";
export type About =
  | { kind: "decision"; names: string[]; all: boolean; said: Verdict; now: Decision[] }
  | { kind: "people"; said: number; now: number[] }
  | { kind: "test"; method: MethodId; instead: string[] }
  | { kind: "cause"; names: string[] }
  /** The same number as it is calculated today; null when its analysis must be run again. */
  | { kind: "number"; said: string; now: string | null }
  | { kind: "unread"; why: Doubt };
export interface Remark {
  id: string;
  state: RemarkState;
  about: About;
  /** The heading above the sentence, and the sentence. */
  heading: string;
  text: string;
  /** The result that the remark rests on. */
  itemId: string | null;
}
export interface Wording {
  remarks: Remark[];
  /** Statements that fit a saved result. */
  fits: number;
  /** The parts that were found and read. */
  parts: PartKind[];
}

const PARTS: PartKind[] = ["abstract", "method", "results", "discussion", "conclusion"];
const LONGEST = 220;
const isAnalysis = (i: OutputItem): i is AnalysisItem => i.kind === "analysis";
type Found = Omit<Remark, "id">;
interface Part {
  remarks: Found[];
  fits: number;
}
const none = (): Part => ({ remarks: [], fits: 0 });
const at = (said: Said) => ({ heading: said.heading, text: cutAround(said.text, 0, LONGEST) });

/* Decisions */

const verdictNow = ({ kind }: Decision): Verdict | null =>
  kind === "supported" || kind === "rejected" ? "yes" : kind === "partly" || kind === "partly_rejected" ? "partly" : kind === "unsupported" || kind === "opposite" || kind === "not_rejected" ? "no" : null;

/** The decisions that the results of an earlier time gave, the latest first. */
function decisionsBefore(entry: ChapterEntry, items: OutputItem[], locale: "ar" | "en"): Decision[] {
  const most = Math.max(0, ...entry.linked.map((l) => l.item.earlier?.length ?? 0));
  return Array.from({ length: most }, (_, back) => {
    const then = items.map((i): OutputItem => {
      const kept = isAnalysis(i) ? i.earlier : undefined;
      return isAnalysis(i) && kept?.length ? { ...i, result: kept[Math.max(0, kept.length - 1 - back)].result } : i;
    });
    return decide(entry.h.kind, resolve(entry.h.results, then, entry.h.text, locale), entry.h.text);
  });
}

function decisionRemark(claim: Claim, entries: ChapterEntry[], items: OutputItem[], locale: "ar" | "en"): Found | null {
  // Seen through the null hypothesis, a clear result in the other direction is a result too.
  const fits = (d: Decision) => verdictNow(d) === claim.verdict || (claim.throughNull && claim.verdict === "yes" && d.kind === "opposite");
  const wrong = claim.about.map((i) => entries[i]).filter((e) => !fits(e.decision));
  if (wrong.length === 0) return null;
  const known = wrong.filter((e) => verdictNow(e.decision) !== null);
  const told = known.length > 0 ? known : wrong;
  const old = known.length > 0 && known.every((e) => decisionsBefore(e, items, locale).some(fits));
  return {
    ...at(claim.said),
    state: known.length === 0 ? "missing" : old ? "old" : "differs",
    about: { kind: "decision", names: told.map((e) => e.name), all: claim.all, said: claim.verdict, now: told.map((e) => e.decision) },
    itemId: told[0].linked[0]?.item.id ?? null,
  };
}

function checkDecisions(sentences: Said[], lines: PlanLine[], chapter: Chapter | null, items: OutputItem[], names: string[], locale: "ar" | "en"): Part {
  const entries = chapter ? entriesOf(chapter, items, locale).filter((e) => e.h.kind !== "question") : [];
  if (entries.length === 0) return none();
  const { claims, unread } = claimsOf(sentences, entries, numberingOf(lines, entries.map((e) => e.h.text)), names);
  const remarks = claims.flatMap((c) => decisionRemark(c, entries, items, locale) ?? []);
  return { remarks: [...remarks, ...unread.map(({ said, why }): Found => ({ ...at(said), state: "unknown", about: { kind: "unread", why }, itemId: null }))], fits: claims.length - remarks.length };
}

/* People */

const N = "\\(?\\s*(?<n>\\d{1,3}(?:,\\d{3})+|\\d+)(?![\\d.]*\\d)\\s*\\)?";
/** What is counted beside a sample and is not its people. */
const THINGS = "(?!\\s*(?:%|في الم[ائ]ه|بالم[ائ]ه|percent|مدرس[هت]|مدارس|جامع[هات]|شرك[هات]|بنك|بنوك|مستشفي|كلي[هات]|قسم|اقسام|محافظ|مدين|مدن|سنه|سنوات|عام|فقر|عبار|بند|بنود|محور|محاور|مجموع|فئ|طبق|مرحل|schools?|universit|compan|banks?|hospitals?|departments?|faculties|colleges?|cities|years?|items?|groups?|classes|strata|regions?))";
const KINDS_AR = "(?:\\s(?:الدراسه|البحث|النهائيه|الاساسيه|الكليه|الرئيسه|الرئيسيه|عشوائيه|العشوائيه|طبقيه|الطبقيه|بسيطه|البسيطه|قصديه|القصديه|ميسره|الميسره|عنقوديه|فعليه|الفعليه|الحاليه|ممثله|التي|والتي|قد|هذه))*";
const SAMPLES = [
  `(?<!\\p{L})[وفلب]?(?:ال)?عينه${KINDS_AR}\\s(?:مكونه من|تتكون من|تكونت من|من|قوامها|حجمها|عددها|بلغت|بلغ عددها|بلغ حجمها|بلغ|شملت|ضمت|بحجم|بواقع)(?:\\sعدد)?\\s${N}${THINGS}`,
  `(?<!\\p{L})(?:حجم|عدد)\\s(?:افراد\\s)?(?:ال)?عينه${KINDS_AR}\\s(?:هو\\s|بلغ\\s|يساوي\\s|=\\s)?${N}${THINGS}`,
  `(?<!\\p{L})(?:تكونت|تكون|بلغت|بلغ|شملت|ضمت)\\s(?:حجم\\s|عدد افراد\\s)?(?:ال)?عينه${KINDS_AR}\\s(?:من\\s|علي\\s)?${N}${THINGS}`,
  `(?<!\\p{L})شاركت?\\sفي\\s(?:هذه\\s)?(?:ال)?(?:دراسه|بحث)\\s${N}${THINGS}`,
  `(?<!\\p{L})ن\\s?=\\s?${N}`,
  `(?<!(?:male|female|sub|pilot|control|experimental|normative)[\\s-])\\bsample(?:\\ssize)?\\s(?:(?:finally|now|here)\\s)?(?:of|was|is|comprised|comprises|included|consisted of|consists of|totall?ed|had)\\s(?:a total of\\s)?${N}${THINGS}`,
  `\\b${N}\\s(?:[\\p{L}-]+\\s){0,3}(?:took part|participated|responded|completed the (?:questionnaire|survey))\\b`,
].map((form) => new RegExp(form, "gu"));
/** "N = 186"; a small n often stands for a group. */
const CAPITAL_N = /(?<!\p{L})N\s?=\s?(\d{1,3}(?:,\d{3})+|\d+)(?![\d.]*\d)/gu;
const PILOT = /استطلاع|\bpilot\b|\btrial\b|مجتمع (?:الدراسه|البحث) (?:من|بلغ)|\bpopulation of\b/;

const toCount = (text: string) => Number(text.replace(/,/g, ""));
const samplesIn = (said: Said): number[] => [
  ...new Set([...SAMPLES.flatMap((form) => [...said.read.matchAll(form)].map((m) => toCount(m.groups!.n))), ...[...said.text.normalize("NFKC").matchAll(CAPITAL_N)].map((m) => toCount(m[1]))]),
];
const integersIn = (read: string) => new Set([...read.matchAll(/(?<![\d.,])(\d{1,3}(?:,\d{3})+|\d+)(?![\d.]*\d)/g)].map((m) => toCount(m[1])));

const GROUPS = new Set(["n", "count"]);
/** The counts of the groups in the tables of a result. */
const groupCounts = (r: DataAnalysisResult) => r.tables.flatMap((t) => t.columns.flatMap((c, i) => (GROUPS.has(c.key) ? t.rows.flatMap((row) => row.cells[i] ?? []) : [])));

function checkPeople(sentences: Said[], items: AnalysisItem[]): Part {
  if (items.length === 0) return none();
  const results = items.map((i) => i.result);
  const now = new Set(results.flatMap((r) => [r.rowsUsed, r.rowsTotal, ...(pairCounts(r) ?? [])]));
  const groups = new Set(results.flatMap(groupCounts));
  const before = new Set(items.flatMap((i) => i.earlier?.flatMap((e) => [e.result.rowsUsed, e.result.rowsTotal]) ?? []));
  const largest = items.reduce((a, b) => (b.result.rowsUsed > a.result.rowsUsed ? b : a));
  const shown = [...new Set(results.map((r) => r.rowsUsed))].sort((a, b) => a - b);
  const out = none();
  const seen = new Set<string>();
  for (const said of sentences) {
    if (said.role === "elsewhere" || PILOT.test(said.read) || isCited(said.read)) continue;
    for (const n of samplesIn(said)) {
      if (now.has(n)) out.fits++;
      else if (!groups.has(n) && !seen.has(`${said.under}|${n}`)) {
        seen.add(`${said.under}|${n}`);
        // "200 people answered, and 186 stayed": the number of today stands beside it or in the next two paragraphs.
        const told = sentences.some((s) => s.under === said.under && s.line >= said.line && s.line <= said.line + 2 && [...integersIn(s.read)].some((x) => now.has(x)));
        if (!told) out.remarks.push({ ...at(said), state: before.has(n) ? "old" : "differs", about: { kind: "people", said: n, now: shown }, itemId: largest.id });
      }
    }
  }
  return out;
}

/* Tests */

function checkTests(lines: PlanLine[], items: AnalysisItem[]): Part {
  if (items.length === 0) return none();
  const compared = compareMethods(methodsIn(sectionsOf(lines)), new Set(items.flatMap((i) => keysOfResult(i.result))));
  const wrong = compared.filter((m) => m.state !== "there");
  return {
    fits: compared.length - wrong.length,
    remarks: wrong.map((m) => ({
      heading: m.section,
      text: m.text,
      state: m.state === "other" ? "differs" : "missing",
      about: { kind: "test", method: m.id, instead: m.instead },
      itemId: items.find((i) => keysOfResult(i.result).some((k) => m.instead.includes(k)))?.id ?? null,
    })),
  };
}

/* Words of cause */

const CAUSE = /(?<!\p{L})[وف]?(?:(?:[يت]ؤدي|ادي|ادت)(?!\p{L})[^.؛;]{0,60}?(?<!\p{L})الي|[يت]سبب|سببت|[يت]ؤثر|اثرت?|(?:ال)?(?:اثر|تاثير))(?!\p{L})|\b(?:causes?|caused|leads? to|led to|results? in (?:an? |higher|lower|more|less|better|greater|increas|improv|reduc)|brings? about|affects?|affected|influences?|influenced|(?:effect|impact|influence) (?:of|on))\b/u;
/** Not said of this result as a fact: aims, questions, doubts and denials. */
const NOT_CLAIMED = /(?<!\p{L})[وف]?(?:لا|لم|ليس|ليست|لن|قد|ربما|يحتمل|يمكن|هدفت|هدف|يهدف|تهدف|التعرف|معرفه|سؤال|اختبار|فرضيه|الفرضيه|الفرض|اذا|هل)(?!\p{L})|\b(?:not|no|cannot|may|might|could|can|whether|aim(?:s|ed)?|purpose|investigat\w*|examin\w*|explor\w*|question|hypothes[ei]s|if|suggests?)\b|[؟?]\s*$/u;
const RELATIONS = new Set(["correlation", "partial"]);

function checkCauses(sentences: Said[], items: AnalysisItem[], texts: string[]): Part {
  const known = items.map((item) => ({ item, findings: findingsOf(item.result, "en") }));
  const relations = known.flatMap(({ item, findings }) => (RELATIONS.has(item.result.analysis) ? findings.filter((f) => f.names.length === 2).map((f) => ({ item, names: f.names })) : []));
  const covered = (names: string[]) => known.some(({ item, findings }) => !RELATIONS.has(item.result.analysis) && findings.some((f) => names.every((n) => f.names.includes(n))));
  const only = relations.filter((r, i) => !covered(r.names) && relations.findIndex((o) => o.names.every((n) => r.names.includes(n))) === i);
  if (only.length === 0) return none();
  const all = [...new Set(known.flatMap(({ findings }) => findings.flatMap((f) => f.names)))];
  const stated = texts.map((t) => spelled(t).replace(/[.،]+$/, ""));
  return {
    fits: 0,
    remarks: sentences.flatMap((said) => {
      if (said.role === "elsewhere" || said.role === "method" || !CAUSE.test(said.read) || NOT_CLAIMED.test(said.read) || isCited(said.read) || stated.some((t) => said.read.includes(t))) return [];
      const share = mentioned(said.text, all);
      const about = only.find((r) => r.names.every((n) => share(n) === 1));
      return about ? [{ ...at(said), state: "differs", about: { kind: "cause", names: about.names }, itemId: about.item.id }] : [];
    }),
  };
}

/* Numbers in sentences */

interface Equation {
  symbol: string;
  df: string[];
  value: number;
  decimals: number;
  text: string;
}
const LETTERS: Record<string, string> = { ر: "r", ت: "t", ف: "f", ب: "b", "β": "beta", "η2": "eta", "ηp2": "eta", "η²": "eta", "ηp²": "eta" };
const VALUE = "[-+]?\\s?\\d*\\.\\d{2,}(?!\\.?\\d)";
const EQUATION = new RegExp(`(?<![\\p{L}\\d_])(?<symbol>r|t|f|b|d|β|ηp?[2²]|ر|ت|ف|ب)\\s?(?:\\(\\s?(?<one>\\d+(?:\\.\\d+)?)\\s?(?:[,،]\\s?(?<two>\\d+(?:\\.\\d+)?)\\s?)?\\))?\\s?=\\s?(?<value>${VALUE})`, "gu");
/** "بلغ معامل الارتباط 0.37", "قيمة (ت) المحسوبة 2.31" */
const NAMED = new RegExp(`(?:(?<r>معامل (?:ال)?ارتباط(?: بيرسون| سبيرمان)?|\\bcorrelation(?: coefficient)?\\b)|قيمه \\(?(?<tf>ت|ف)\\)?(?: المحسوبه)?)(?:(?!عند|مستوي|دلال|level|signific)[^\\d.=،,؛;]){0,120}\\(?\\s?(?<value>${VALUE})`, "gu");

const toEquation = (symbol: string, value: string, df: (string | undefined)[], text: string): Equation => {
  const clean = value.replace(/\s/g, "");
  return { symbol: LETTERS[symbol] ?? symbol, df: df.filter((x): x is string => x !== undefined), value: Number(clean), decimals: clean.split(".")[1].length, text: text.trim().replace(/^[fb](?=[\s(=])/, (letter) => letter.toUpperCase()) };
};
function equationsIn(read: string): Equation[] {
  const written = [...read.matchAll(EQUATION)].map((m) => toEquation(m.groups!.symbol, m.groups!.value, [m.groups!.one, m.groups!.two], m[0]));
  const named = [...read.matchAll(NAMED)].map((m) => toEquation(m.groups!.r ? "r" : m.groups!.tf, m.groups!.value, [], m[0]));
  return [...written, ...named];
}

/** Which group is taken from which decides the sign of these. */
const EITHER_SIGN = new Set(["t", "d"]);
/** Whether a rounded number of the text is this saved one, which has three decimals. */
function agrees(a: Equation, saved: Equation): boolean {
  const [x, y] = EITHER_SIGN.has(a.symbol) ? [Math.abs(a.value), Math.abs(saved.value)] : [a.value, saved.value];
  return Math.abs(x - y) <= 0.5 * 10 ** -Math.min(a.decimals, saved.decimals) + 0.0005 * Number(a.decimals < saved.decimals) + 1e-9;
}
const sameDf = (a: Equation, b: Equation) => a.df.length > 0 && a.df.length === b.df.length && a.df.every((x, i) => Math.abs(Number(x) - Number(b.df[i])) <= 0.5 * 10 ** -(x.split(".")[1]?.length ?? 0) + 1e-9);

interface Told {
  item: AnalysisItem;
  finding: Finding;
  /** Its columns; for a comparison the outcome with the column of the groups, or with the names of all groups. */
  about: string[][];
  equation: Equation;
}
function columnsOf({ names }: Finding, { outcome, group }: DataAnalysisResult): string[][] {
  if (!outcome || !group || !names.includes(outcome) || !names.includes(group)) return names.length > 0 ? [names] : [];
  const groups = names.filter((n) => n !== outcome && n !== group);
  return [[outcome, group], ...(groups.length > 1 ? [[outcome, ...groups]] : [])];
}
const toldBy = (item: AnalysisItem, result: DataAnalysisResult): Told[] =>
  findingsOf(result, "en").flatMap((finding) =>
    equationsIn(spelled([finding.stat, finding.size].filter(Boolean).join(", "))).map((equation) => ({ item, finding, about: columnsOf(finding, result), equation })),
  );

function checkNumbers(sentences: Said[], items: AnalysisItem[], stale: ReadonlySet<string>): Part {
  if (items.length === 0) return none();
  const now = items.filter((i) => !stale.has(i.id)).flatMap((i) => toldBy(i, i.result));
  const before = items.flatMap((i) => [...(i.earlier ?? []).map((e) => e.result), ...(stale.has(i.id) ? [i.result] : [])].flatMap((r) => toldBy(i, r)));
  const all = [...new Set([...now, ...before].flatMap((t) => t.finding.names))];
  const out = none();
  for (const said of sentences) {
    if (said.role === "elsewhere" || isCited(said.read)) continue;
    const equations = equationsIn(said.read);
    if (equations.length === 0) continue;
    const share = mentioned(said.text, all);
    const isNamed = (t: Told) => t.about.some((names) => names.every((n) => share(n) === 1));
    for (const e of equations) {
      const own = now.filter((t) => t.equation.symbol === e.symbol);
      const same = own.filter((t) => agrees(e, t.equation));
      const meant = own.filter(isNamed);
      if (same.some((t) => meant.length === 0 || meant.includes(t))) {
        out.fits++;
        continue;
      }
      const past = before.find((t) => t.equation.symbol === e.symbol && agrees(e, t.equation) && (isNamed(t) || sameDf(e, t.equation)));
      // The same columns and degrees of freedom: the same test, with another number. Broken ones, such as 76.77, belong to one test.
      const other = meant.find((t) => sameDf(e, t.equation)) ?? own.find((t) => sameDf(e, t.equation) && e.df.some((d) => d.includes(".")));
      const today = past && now.find((t) => t.item.id === past.item.id && t.finding.key === past.finding.key && t.equation.symbol === e.symbol);
      const place = { ...at(said), text: cutAround(said.text, Math.max(0, said.read.indexOf(e.text)), LONGEST) };
      if (past) out.remarks.push({ ...place, state: "old", about: { kind: "number", said: e.text, now: today?.finding.stat ?? null }, itemId: past.item.id });
      else if (other) out.remarks.push({ ...place, state: "differs", about: { kind: "number", said: e.text, now: other.finding.stat }, itemId: other.item.id });
      else out.remarks.push({ ...place, state: "unknown", about: { kind: "number", said: e.text, now: null }, itemId: null });
    }
  }
  return out;
}

const ORDER: RemarkState[] = ["differs", "old", "missing", "unknown"];

/** `stale`: results whose data have changed since. */
export function checkWording(lines: PlanLine[], chapter: Chapter | null, items: OutputItem[], stale: ReadonlySet<string>, locale: "ar" | "en"): Wording {
  const sentences = readSentences(lines);
  const analyses = items.filter(isAnalysis).filter((i) => !i.result.joined);
  const names = [...new Set(analyses.flatMap((i) => findingsOf(i.result, locale).flatMap((f) => f.names)))];
  const texts = chapter?.hypotheses.map((h) => h.text) ?? [];
  const checked = [
    checkDecisions(sentences, lines, chapter, items, names, locale),
    checkPeople(sentences, analyses),
    checkTests(lines, analyses),
    checkCauses(sentences, analyses, texts),
    checkNumbers(sentences, analyses, stale),
  ];
  const found = checked.flatMap((c) => c.remarks).sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state));
  return {
    remarks: found.map((r, i) => ({ id: `w${i}`, ...r })),
    fits: checked.reduce((n, c) => n + c.fits, 0),
    parts: PARTS.filter((p) => sentences.some((s) => s.role === p)),
  };
}
