import type { Chance, DataAnalysisResult, PlanLine } from "../types/dataAnalysis";
import { decide, resolve, type Chapter, type Decision } from "./chapter";
import { entriesOf, type ChapterEntry } from "./chapterEntries";
import { findingsOf, columnCounts, pairCounts } from "./findings";
import { checkNumbers, type NumberFit, type NumberRemark } from "./numbersInText";
import type { AnalysisItem, OutputItem } from "./outputs";
import { compareMethods, keysOfResult, methodsIn, type MethodId } from "./plannedMethods";
import { cutAround, sectionsOf } from "./planText";
import { isCited, readSentences, type PartKind, type Said } from "./thesisSentences";
import type { Reason } from "./studyDesign";
import { saysSo, withheldIn } from "./textEvidence";
import { claimsOf, hypothesisOf, numberingOf, type Claim, type Doubt, type Verdict } from "./thesisVerdicts";
import { wideClaims, type Link } from "./wideClaims";

/**
 * Compares what the sentences of a thesis say with the saved results: the decisions on its hypotheses, the size of its
 * sample, the tests it names, what it claims beyond the study, and the numbers in its sentences. The file is only read.
 * A sentence that can be read in two ways is listed as one that could not be checked.
 */

/** "wide": the result is there, and the sentence says more than a study like this can show. "withheld": the number is right, and its result is no evidence. */
export type RemarkState = "differs" | "old" | "wide" | "withheld" | "missing" | "unknown";
export type About =
  | { kind: "decision"; names: string[]; all: boolean; said: Verdict; now: Decision[] }
  | { kind: "people"; said: number; now: number[] }
  | { kind: "test"; method: MethodId; instead: string[] }
  /** `clear`: whether the test found enough evidence that they go together; null without a test of these two alone. */
  | { kind: "cause"; names: string[]; link: Link; clear: boolean | null; chance?: Chance; /** The result kept how it was made, so what is said of its data reaches it. */ reached: boolean }
  /** `people`: how many the result comes from; null when its rows are not people. */
  | { kind: "everyone"; people: number | null }
  | NumberRemark["about"]
  | { kind: "withheld"; said: string; why: Reason[] }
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
export interface Admitted {
  text: string;
  itemId: string;
  why: Reason[];
}
export interface Wording {
  remarks: Remark[];
  /** Statements that fit a saved result. */
  fits: number;
  /** Those of them that are numbers in a sentence, with the places of the results that have them. */
  numbers: NumberFit[];
  /** Sentences that seem to say that a result is no evidence. Whether they speak of this result, and not of an earlier model, only a reader can tell. */
  admitted: Admitted[];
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
    return decide(entry.h.kind, resolve(entry.h.results, then, entry.h.text, locale, entry.h.kind), entry.h.text);
  });
}

function decisionRemark(claim: Claim, entries: ChapterEntry[], items: OutputItem[], locale: "ar" | "en"): Found | null {
  // Seen through the null hypothesis, a clear result in the other direction is a result too.
  const fits = (d: Decision) => verdictNow(d) === claim.verdict || (claim.throughNull && claim.verdict === "yes" && d.kind === "opposite");
  const wrong = claim.about.map((i) => entries[i]).filter((e) => !fits(e.decision));
  if (wrong.length === 0) return null;
  // A result that is no evidence speaks against every claim of a decision.
  const known = wrong.filter((e) => verdictNow(e.decision) !== null || ["withheld", "unsettled"].includes(e.decision.kind));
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
  const now = new Set(results.flatMap((r) => [r.rowsUsed, r.rowsTotal, ...(pairCounts(r) ?? columnCounts(r) ?? [])]));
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

/* Claims wider than the study */

const checkWide = (sentences: Said[], lines: PlanLine[], chapter: Chapter | null, items: AnalysisItem[]): Part => ({
  fits: 0,
  remarks: wideClaims(sentences, lines, chapter, items).map((c) => ({
    ...at(c.said),
    state: c.kind === "cause" && c.unclear ? "unknown" : "wide",
    about: c.kind === "cause" ? { kind: "cause", names: c.names, link: c.link, clear: c.clear, ...(c.chance && { chance: c.chance }), reached: c.item.made !== null } : { kind: "everyone", people: c.people },
    itemId: c.item.id,
  })),
});

/* Numbers in sentences */

function numbersOf(sentences: Said[], lines: PlanLine[], items: AnalysisItem[], stale: ReadonlySet<string>, texts: string[]): Part & Pick<Wording, "numbers" | "admitted"> {
  const numbering = numberingOf(lines, texts);
  const { remarks, fits } = checkNumbers(sentences, items, stale, (heading) => texts[hypothesisOf(heading, numbering) ?? -1] ?? null);
  const sound: NumberFit[] = [];
  const admitted: Admitted[] = [];
  const withheld = new Map<Said, { why: Reason[]; texts: string[]; itemId: string }[]>();
  for (const fit of fits) {
    const { said } = fit;
    // Whole and all of them: the words about the fault can stand at the end, and the second sentence can be about another model than the first.
    const admitting = (why: Reason) => sentences.filter((s) => s.under === said.under && saysSo(why, s.read));
    const against = withheldIn(fit, (why) => admitting(why).length > 0);
    for (const { item, why: whys } of against)
      for (const why of whys)
        for (const { text } of admitting(why)) {
          const known = admitted.find((a) => a.itemId === item.id && a.text === text);
          if (!known) admitted.push({ text, itemId: item.id, why: [why] });
          else if (!known.why.includes(why)) known.why.push(why);
        }
    const unsaid = against.filter((n) => n.left.length > 0);
    if (unsaid.length === 0) sound.push(fit);
    // Several numbers of one sentence are one remark, where the same speaks against them.
    const found = withheld.get(said) ?? [];
    for (const { text, item, left } of unsaid) {
      const same = found.find((f) => f.why.join() === left.join());
      if (same) same.texts.push(text);
      else found.push({ why: left, texts: [text], itemId: item.id });
    }
    withheld.set(said, found);
  }
  const unsaid = [...withheld].flatMap(([said, found]) => found.map(({ why, texts: told, itemId }): Found => ({ ...at(said), state: "withheld", about: { kind: "withheld", said: told.join(", "), why }, itemId })));
  return { remarks: [...remarks.map(({ said, ...r }) => ({ heading: said.heading, ...r })), ...unsaid], fits: sound.length, numbers: sound, admitted };
}

const ORDER: RemarkState[] = ["differs", "old", "wide", "withheld", "missing", "unknown"];

/** `stale`: results whose data have changed since. */
export function checkWording(lines: PlanLine[], chapter: Chapter | null, items: OutputItem[], stale: ReadonlySet<string>, locale: "ar" | "en"): Wording {
  const sentences = readSentences(lines);
  const analyses = items.filter(isAnalysis).filter((i) => !i.result.joined);
  const names = [...new Set(analyses.flatMap((i) => findingsOf(i.result, locale).flatMap((f) => f.names)))];
  const texts = chapter?.hypotheses.map((h) => h.text) ?? [];
  const inText = numbersOf(sentences, lines, analyses, stale, texts);
  const checked = [
    checkDecisions(sentences, lines, chapter, items, names, locale),
    checkPeople(sentences, analyses),
    checkTests(lines, analyses),
    checkWide(sentences, lines, chapter, analyses),
    inText,
  ];
  const found = checked.flatMap((c) => c.remarks).sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state));
  return {
    remarks: found.map((r, i) => ({ id: `w${i}`, ...r })),
    fits: checked.reduce((n, c) => n + c.fits, 0),
    numbers: inText.numbers,
    admitted: inText.admitted,
    parts: PARTS.filter((p) => sentences.some((s) => s.role === p)),
  };
}
