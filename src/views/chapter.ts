import type { DataAnalysisResult, Preparation } from "../types/dataAnalysis";
import { contentsOf, isObject, readPreparation, sameContents, type Contents } from "./analysisChoices";
import { PERSON_TABLES } from "./furtherReport";
import { findingsFor, findingsOf, findingsNamed, fitting, ownLines, severalFactors, type Finding } from "./findings";
import type { AnalysisItem, OutputItem } from "./outputs";
import { readNamed, type Named } from "./plannedMethods";
import { hasImpossibleSolution } from "./semReport";
import { isWithheld, type Withheld } from "./studyDesign";
import { inSpssOrder } from "./spssOrder";
import { statesDirection } from "./statedDirection";

/** A saved result that stands in the chapter. */
export interface LinkedResult {
  itemId: string;
  /** The findings that the decision rests on; null: those that the text of the hypothesis points at. */
  findings: string[] | null;
  /**
   * The direction that the hypothesis states, chosen by the person: 0 says that it states none, and null that nobody
   * has said. For a test without a direction of its own, 1 and -1 say whether the numbers go as the hypothesis says.
   */
  expected: 1 | -1 | 0 | null;
  /** Of three groups or more: the key of the one expected to be higher, and of the one it is compared with (null: all the others). */
  order?: { higher: string; lower: string | null } | null;
  /** Set for a translated chapter only: the text in its own language names a direction that nobody has pointed out. */
  asked?: true;
  /** Tables that stay out of the chapter. */
  skip: string[];
}

/** "null": the hypothesis says that there is nothing. A question gets no decision. */
export type HypothesisKind = "research" | "null" | "question";

export interface Hypothesis {
  id: string;
  text: string;
  kind: HypothesisKind;
  results: LinkedResult[];
  /** The person's own words after the numbers. */
  comment: string;
  /** When the person last wrote these words, or said that they still fit the numbers. */
  seen?: string;
  /** Where the research plan has it. Missing for one that was typed here. */
  source?: { file: string; section: string };
  /** What it speaks of and the data file does not have, as the map found. */
  lacks?: string;
  /** The linked results that the person keeps, although they seem to answer another question. */
  kept?: string[];
}

export interface Chapter {
  title: string;
  /** "4" gives tables (4-1), (4-2)...; empty gives (1), (2)... */
  number: string;
  /** Arabic theses say either الفرضية or الفرض. */
  feminine: boolean;
  /** Results that stand before the hypotheses, such as the description of the sample. */
  before: LinkedResult[];
  hypotheses: Hypothesis[];
  /** The supporting tables stand at the end. Missing for a chapter of an earlier version, whose tables keep their places and numbers. */
  appendix?: boolean;
  /** In the order they were made. */
  changes?: ChapterChange[];
  /** The methods that the research plan names, to see whether the chapter keeps its word. */
  named?: Named[];
}

/** What was changed after the first results were seen: for the sentences of the chapter, and for the way back. */
export interface ChapterChange {
  id: string;
  at: string;
  /** The working copy of the data that it changed, by its place in the list of files. */
  data: string | null;
  /** The words of the person or of the supervisor. */
  request: string;
  /** The reason, for the chapter. */
  why: string;
  /** Whether results of these data had been seen before it. */
  seen: boolean;
  people: { before: number; after: number };
  out: { column: string; text: string; side?: "below" | "above"; count: number }[];
  /** Columns whose people came back. */
  back: string[];
  scales: { name: string; added: string[]; removed: string[] }[];
  /** Answers of a column that count as one since. */
  joined: { column: string; texts: string[]; to: string }[];
  /** Hypotheses that came with it. */
  added: string[];
  /** Hypotheses that got another analysis, with the results they had. */
  replaced: { hypothesis: string; results: LinkedResult[] }[];
  /** Results that describe the data and came with it. */
  described: string[];
  /** Results before the hypotheses that gave way to one of these, with the place where each stood. */
  gone?: { link: LinkedResult; at: number }[];
  /** Results that were made again. */
  again: string[];
  /** How the data were prepared before and after. */
  before: Preparation;
  after: Preparation;
}

/** Whether the chapter tells of a change in the data. A new analysis is told beside its hypothesis. */
export const isTold = (c: ChapterChange) => c.seen && c.out.length + c.back.length + c.scales.length + c.joined.length > 0;

export const NEW_CHAPTER: Chapter = { title: "", number: "4", feminine: false, before: [], hypotheses: [], appendix: true };

const isText = (x: unknown): x is string => typeof x === "string";
const texts = (x: unknown): string[] => (Array.isArray(x) ? x.filter(isText) : []);

function readLinks(raw: unknown): LinkedResult[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  return raw.flatMap((x) => {
    if (!isObject(x) || !isText(x.itemId) || seen.has(x.itemId)) return [];
    seen.add(x.itemId);
    const order = isObject(x.order) && isText(x.order.higher) ? { higher: x.order.higher, lower: isText(x.order.lower) ? x.order.lower : null } : null;
    return [{ itemId: x.itemId, findings: Array.isArray(x.findings) ? texts(x.findings) : null, expected: ([1, -1, 0] as const).find((v) => v === x.expected) ?? null, ...(order && { order }), skip: texts(x.skip) }];
  });
}

/** A saved chapter. What cannot be read is left out: it must never keep the results of the list from opening. */
const isTexts = (x: unknown): x is string[] => Array.isArray(x) && x.every(isText);
const isCount = (x: unknown): x is number => Number.isInteger(x) && Number(x) >= 0;
/** A change that cannot be read is left out: the results stand without it. */
function readChange(raw: unknown): ChapterChange[] {
  if (!isObject(raw) || !isText(raw.id) || !isText(raw.at) || !isObject(raw.people) || !isCount(raw.people.before) || !isCount(raw.people.after)) return [];
  const list = (x: unknown) => (Array.isArray(x) ? x.filter(isObject) : []);
  const texts = (x: unknown) => (isTexts(x) ? x : []);
  return [
    {
      id: raw.id,
      at: raw.at,
      data: isText(raw.data) ? raw.data : null,
      request: isText(raw.request) ? raw.request : "",
      why: isText(raw.why) ? raw.why : "",
      seen: raw.seen !== false,
      people: { before: raw.people.before, after: raw.people.after },
      out: list(raw.out).flatMap(({ column, text, side, count }) => (isText(column) && isText(text) && isCount(count) ? [{ column, text, count, ...((side === "below" || side === "above") && { side }) }] : [])),
      back: texts(raw.back),
      scales: list(raw.scales).flatMap((s) => (isText(s.name) ? [{ name: s.name, added: texts(s.added), removed: texts(s.removed) }] : [])),
      joined: list(raw.joined).flatMap((j) => (isText(j.column) && isText(j.to) && isTexts(j.texts) ? [{ column: j.column, texts: j.texts, to: j.to }] : [])),
      added: texts(raw.added),
      replaced: list(raw.replaced).flatMap((r) => (isText(r.hypothesis) ? [{ hypothesis: r.hypothesis, results: readLinks(r.results) }] : [])),
      described: texts(raw.described),
      ...(Array.isArray(raw.gone) && { gone: list(raw.gone).flatMap((g) => readLinks([g.link]).flatMap((link) => (isCount(g.at) ? [{ link, at: g.at }] : []))) }),
      again: texts(raw.again),
      before: readPreparation(raw.before),
      after: readPreparation(raw.after),
    },
  ];
}

export function readChapter(raw: unknown): Chapter | null {
  if (!isObject(raw) || !Array.isArray(raw.hypotheses)) return null;
  const kinds: HypothesisKind[] = ["research", "null", "question"];
  const ids = new Set<string>();
  const changes = (Array.isArray(raw.changes) ? raw.changes : []).flatMap(readChange);
  const named = readNamed(raw.named);
  return {
    ...(changes.length > 0 && { changes }),
    ...(named.length > 0 && { named }),
    title: isText(raw.title) ? raw.title : "",
    number: isText(raw.number) ? raw.number : NEW_CHAPTER.number,
    feminine: raw.feminine === true,
    before: readLinks(raw.before),
    ...(typeof raw.appendix === "boolean" && { appendix: raw.appendix }),
    hypotheses: raw.hypotheses.flatMap((h) => {
      if (!isObject(h) || !isText(h.id) || !isText(h.text) || ids.has(h.id)) return [];
      ids.add(h.id);
      return [{ id: h.id, text: h.text, kind: kinds.find((k) => k === h.kind) ?? "research", results: readLinks(h.results), comment: isText(h.comment) ? h.comment : "", ...(isObject(h.source) && isText(h.source.file) && isText(h.source.section) && { source: { file: h.source.file, section: h.source.section } }), ...(isText(h.lacks) && h.lacks && { lacks: h.lacks }), ...(isText(h.seen) && h.seen && { seen: h.seen }), ...(Array.isArray(h.kept) && { kept: h.kept.filter(isText) }) }];
    }),
  };
}

const linksOf = (chapter: Chapter) => [...chapter.before, ...chapter.hypotheses.flatMap((h) => h.results)];
export const isLinked = (chapter: Chapter | null, itemId: string) => chapter !== null && linksOf(chapter).some((l) => l.itemId === itemId);

const NOTHING_AR = /(^|\s)(لا|ليس|ليست|لن)\s+(يوجد|توجد|هناك|تختلف|يختلف|تؤثر|يؤثر|ترتبط|يرتبط|فروق|فرق)|عدم وجود|الصفري/;
const NOTHING_EN = /\b(there (is|are) no|no (statistically )?(significant )?(differences?|relationships?|effects?|correlations?|associations?)|(do|does|is|are) not (significantly )?(differ|affect|influence|predict|relate|related|correlated?|associated)|null hypothesis)\b/i;
const QUESTION = /[؟?]\s*$|^\s*(هل|ما|ماذا|كيف|إلى أي مدى|what|how|is there|are there|does|do|to what extent)\s/i;
/** "H1:", "H1a.", "2)", "الفرض الأول:" and "Research question 3:" before the text itself. "H2 blockers" is no number of a hypothesis. */
const NUMBERING = /^[\s•*–-]*(?:\(?[\d\u0660-\u0669]+\)?\s*(?:[-–.):،]|ـ)\s*)?/;
const NAMED = new RegExp(
  [
    String.raw`(?:ال)?(?:فرض|فرضي[ةه]|سؤال)(?:\s[^:：؟?]{0,40})?\s*[:：]`,
    String.raw`(?:null |research |main |alternative )?(?:hypothesis|question)(?:\s[^:?]{0,20})?\s*[:：]`,
    String.raw`(?:H|RQ|Q|ف|س)\s*[\d٠-٩]+(?:[.-][\d٠-٩]+)?[a-z]?(?:\s*[:：]|\s*[.)–-](?=\s))`,
    String.raw`(?:H|ف)\s*[\d٠-٩]+(?:[.-][\d٠-٩]+)?[a-z]?(?=\s+(?:[ء-ي]|There\s|The\s))`,
  ]
    .map((form) => `^${form}\\s*`)
    .join("|"),
  "i",
);

export function kindOf(text: string): HypothesisKind {
  if (QUESTION.test(text)) return "question";
  return NOTHING_AR.test(text) || NOTHING_EN.test(text) || /^\s*H0\d*\b/i.test(text) ? "null" : "research";
}

/** One hypothesis or question to a line, with or without a number before it. */
export function parseHypotheses(text: string): { text: string; kind: HypothesisKind }[] {
  return text.split("\n").flatMap((line) => {
    const plain = line.replace(NUMBERING, "").trim();
    const own = plain.replace(NAMED, "").trim();
    if (!own) return [];
    const kind = kindOf(own);
    return [{ text: own, kind: kind === "research" && /^H0\d*\b|الصفري|^null /i.test(plain) ? "null" : kind }];
  });
}

export const newLink = (itemId: string): LinkedResult => ({ itemId, findings: null, expected: null, skip: [] });
/** The link of a hypothesis with a result that tests it. `own`: the columns of the result that it is known to be about. `asks`: where its factor cannot be told, none is chosen and the person is asked. Only an analysis that was made for this hypothesis alone answers it as a whole. */
export function linkTo(itemId: string, items: OutputItem[], text: string, own?: string[], asks = true): LinkedResult {
  const item = items.find((i) => i.id === itemId);
  const all = item?.kind === "analysis" ? findingsOf(item.result, "en") : [];
  const lines = ownLines(all, text, own);
  // The whole of its own analysis answers it, unless a part of a name makes one of the factors likely.
  const isWhole = lines?.length === 0 && !asks && !own?.length && findingsNamed(all, text).length === 0;
  return { ...newLink(itemId), findings: isWhole ? (all.some((f) => f.key === "model" && f.main) ? ["model"] : null) : lines };
}
/** Results that describe the data and test nothing. */
export const DESCRIBING = ["descriptives", "item_table", "reliability"];

/** Where a description stands among the others. */
const PLACES = ["descriptives", "item_table", "shape", "reliability", "steadiness", "find_factors", "correlation"];

/** The chapter with one more description before the hypotheses: who took part, then the axes, then how far their items agree. */
export function withDescription(chapter: Chapter, itemId: string, items: OutputItem[]): Chapter {
  if (chapter.before.some((l) => l.itemId === itemId)) return chapter;
  const rank = (id: string) => {
    const item = items.find((i) => i.id === id);
    const at = item?.kind === "analysis" ? PLACES.indexOf(item.result.details?.shape ? "shape" : item.result.analysis) : -1;
    return at < 0 ? PLACES.length : at;
  };
  const at = chapter.before.findIndex((l) => rank(l.itemId) > rank(itemId));
  const place = at < 0 ? chapter.before.length : at;
  return { ...chapter, before: [...chapter.before.slice(0, place), newLink(itemId), ...chapter.before.slice(place)] };
}

/** The chapter with these hypotheses after its own. The first ones bring the description of the sample, which belongs in every such chapter. */
export function withHypotheses(chapter: Chapter, found: Pick<Hypothesis, "text" | "kind" | "source" | "lacks">[], items: OutputItem[]): Chapter {
  const first = chapter.hypotheses.length === 0 && chapter.before.length === 0;
  const before = first ? items.filter((i) => i.kind === "analysis" && DESCRIBING.includes(i.result.analysis)).map((i) => newLink(i.id)) : chapter.before;
  return { ...chapter, before, hypotheses: [...chapter.hypotheses, ...found.map((h) => ({ id: crypto.randomUUID(), ...h, results: [], comment: "" }))] };
}

export interface Linked {
  link: LinkedResult;
  item: AnalysisItem;
  all: Finding[];
  /** The findings that count for this hypothesis. */
  chosen: Finding[];
}

/** The linked results that are still in the list. `kind`: a question gets no decision, so the likely tests of a pair may stand beside it. */
export function resolve(links: LinkedResult[], items: OutputItem[], text: string, locale: "ar" | "en", kind: HypothesisKind): Linked[] {
  return links.flatMap((link) => {
    const item = items.find((i): i is AnalysisItem => i.id === link.itemId && i.kind === "analysis");
    if (!item) return [];
    const all = findingsOf(item.result, locale);
    return [{ link, item, all, chosen: link.findings ? all.filter((f) => link.findings!.includes(f.key)) : ofPair(all) && kind !== "question" ? [] : findingsFor(all, text) }];
  });
}

/** How many of the results that count speak for a hypothesis, or against a null hypothesis. */
export interface Decision {
  kind: "supported" | "partly" | "unsupported" | "opposite" | "undecided" | "rejected" | "partly_rejected" | "not_rejected" | "untested" | "question" | "withheld" | "unsettled";
  good: number;
  total: number;
  /** Of several results: how many are significant in the direction opposite to the hypothesis. */
  against?: number;
  /** Of "untested": a result of a pair stands beside it, and nobody has said which of its tests decides. */
  open?: true;
  /** Of "undecided": what is missing is for whom of the two people of a pair the relationship should be stronger. */
  stronger?: true;
  /** Of "withheld": why the results behind it are no evidence. "both": each for both reasons. "mixed": not all for the same. */
  why?: Withheld | "mixed";
  /** Beside a decision by other results: how many results behind it are not settled. They do not count in it. */
  unsettled?: number;
  /** Of a result by older rules, which keeps its verdict: the decision that the rules of today would give, when it is another one. */
  today?: Decision;
}

/** What one test says about a hypothesis; "asked": its direction must be known first. */
type Way = "with" | "against" | "unclear" | "asked";

/** The groups of a finding that an expected order is about. */
export const orderIn = (f: Finding, order: LinkedResult["order"]) =>
  order && f.groups?.all.some((g) => g.key === order.higher) && (order.lower === null || f.groups.all.some((g) => g.key === order.lower)) ? order : null;

/**
 * Whether a result with several answers stands beside a hypothesis, and the person has not said which of its tests decides: those of a pair, or a model whose factors belong to several hypotheses. A link that is
 * clear for one person is no proof that it is stronger there, and words tell the one from the other too seldom to go by them.
 */
export const isOpen = ({ link, all, chosen }: Linked) => (ofPair(all) && (link.findings === null || chosen.length === 0)) || (link.findings?.length === 0 && severalFactors(all));
/** The link with other tests ticked. A direction that was said of one test of a pair means something else for another: "stronger for the father" is no "they move in opposite directions". */
export const withTests = (link: LinkedResult, all: Finding[], findings: string[]): LinkedResult => ({ ...link, findings, ...(ofPair(all) && { expected: null, order: null }) });
const ofPair = (all: Finding[]) => all.some((f) => f.between);
/** Whether a difference between the two people of a pair decides: the person then says for whom the hypothesis expects the stronger relationship, if it does. */
const isBetween = (chosen: Finding[]) => chosen.some((f) => f.between);

/** Whether the words of a hypothesis name a direction that nobody has pointed out beside this result yet. */
export const needsDirection = ({ link, chosen }: Linked, text: string) => (link.asked || isBetween(chosen) || statesDirection(text)) && link.expected === null && !chosen.some((f) => orderIn(f, link.order));

function waysOf(linked: Linked, text: string): Way[] {
  const { link, chosen } = linked;
  const asked = needsDirection(linked, text);
  // A test without a direction follows what the person says of it only when it stands alone.
  const judged = chosen.every((f) => !f.directions && !f.groups);
  return chosen.flatMap((f): Way[] => {
    if (!f.clear) return ["unclear"];
    if (asked) return ["asked"];
    const order = orderIn(f, link.order);
    if (order) {
      const pairs = f.groups!.pairs.filter(({ higher, lower }) => [higher.key, lower.key].includes(order.higher) && (order.lower === null || [higher.key, lower.key].includes(order.lower)));
      return pairs.map((x) => (!x.clear ? "unclear" : x.higher.key === order.higher ? "with" : "against"));
    }
    if (!link.expected || f.groups) return ["with"];
    // With a difference beside it, the direction says for whom the relationship is stronger, and nothing about the sign of a link.
    if (isBetween(chosen) && !f.between) return ["with"];
    // It goes one way for one person of a pair and the other way for the other: that speaks for neither as the stronger one.
    if (f.between && f.sign === 0) return ["unclear"];
    if (f.directions) return [f.sign === -link.expected ? "against" : "with"];
    return [judged && link.expected === -1 ? "against" : "with"];
  });
}

/** Kinds that say something of the hypothesis. The others wait for the person or for another result. */
export const DECIDED: Decision["kind"][] = ["supported", "partly", "unsupported", "opposite", "rejected", "partly_rejected", "not_rejected"];

/** What the results behind a hypothesis decide. One by older rules keeps its verdict, and `today` says when the newer ones would give another. */
export function decide(kind: HypothesisKind, all: Linked[], text: string): Decision {
  const own = decideBy(kind, all, text);
  if (!DECIDED.includes(own.kind) || !all.some((l) => l.chosen.some((f) => f.openToday))) return own;
  const today = decideBy(kind, all.map((l) => ({ ...l, chosen: l.chosen.map((f) => (f.openToday ? { ...f, withheld: "unsettled" as const } : f)) })), text);
  return { ...own, today };
}

/**
 * "unsettled": the results that count name themselves a reason why they leave the question open, so it is neither supported nor not
 * supported. "withheld": there are results, and none of them is evidence, because their tests take rows that go together for apart or their model came to an impossible solution. One that is
 * evidence decides alone, and `unsettled` then says how many others are not settled.
 */
function decideBy(kind: HypothesisKind, all: Linked[], text: string): Decision {
  if (kind !== "question" && all.some(isOpen)) return { kind: "untested", good: 0, total: 0, open: true };
  const linked = all.map((l) => ({ ...l, chosen: l.chosen.filter((f) => !f.withheld) }));
  const [had, left] = [all, linked].map((some) => some.reduce((n, l) => n + l.chosen.length, 0));
  if (had > 0 && left === 0) {
    const reasons = new Set(all.flatMap((l) => l.chosen.flatMap((f) => f.withheld ?? [])));
    if (reasons.has("unsettled")) return { kind: "unsettled", good: 0, total: had };
    return { kind: "withheld", good: 0, total: had, why: reasons.size > 1 ? "mixed" : [...reasons][0] };
  }
  const open = all.reduce((n, l) => n + l.chosen.filter((f) => f.withheld === "unsettled").length, 0);
  const beside = open > 0 ? { unsettled: open } : {};
  // From an impossible solution there may be no averages to test at all: the steps then stop before them.
  const empty = kind !== "question" && had === 0 ? all.filter((l) => l.all.length === 0 && hasImpossibleSolution(l.item.result)) : [];
  if (empty.length > 0) return { kind: "withheld", good: 0, total: 0, why: empty.every((l) => isWithheld(l.item.result)) ? "both" : "impossible" };
  if (kind !== "research") {
    const all = linked.flatMap((l) => l.chosen);
    const [good, total] = [all.filter((f) => f.clear).length, all.length];
    if (kind === "question") return { kind, good: 0, total };
    return { kind: total === 0 ? "untested" : good === 0 ? "not_rejected" : good === total ? "rejected" : "partly_rejected", good: total === 0 ? 0 : good, total, ...(total > 0 && beside) };
  }
  const ways = linked.flatMap((l) => waysOf(l, text));
  const total = ways.length;
  if (total === 0) return { kind: "untested", good: 0, total };
  if (ways.includes("asked")) return { kind: "undecided", good: 0, total, ...(linked.some((l) => isBetween(l.chosen)) && { stronger: true as const }) };
  const [good, against] = [ways.filter((w) => w === "with").length, ways.filter((w) => w === "against").length];
  return { kind: good === total ? "supported" : good > 0 ? "partly" : against > 0 ? "opposite" : "unsupported", good, total, ...(against > 0 && total > 1 && { against }), ...beside };
}

/** A hypothesis whose results were calculated again: its number among its kind, and the decision before and now. */
export interface Reconsidered {
  hypothesis: Hypothesis;
  n: number;
  before: Decision;
  now: Decision;
}

/** The hypotheses that rest on results that were calculated again in their place. `before`: the numbers that these had, by id. */
export function reconsidered(chapter: Chapter, items: OutputItem[], before: Map<string, DataAnalysisResult>, locale: "ar" | "en"): Reconsidered[] {
  const old = items.map((i) => (i.kind === "analysis" && before.has(i.id) ? { ...i, result: before.get(i.id)! } : i));
  const count = { hypothesis: 0, question: 0 };
  return chapter.hypotheses.flatMap((h) => {
    const n = ++count[h.kind === "question" ? "question" : "hypothesis"];
    if (!h.results.some((l) => before.has(l.itemId))) return [];
    const decisionOn = (all: OutputItem[]) => decide(h.kind, resolve(h.results, all, h.text, locale, h.kind), h.text);
    return [{ hypothesis: h, n, before: decisionOn(old), now: decisionOn(items) }];
  });
}

/** Saved results that fit the text and are not linked yet, best first. `only`: leaves out those that are known to answer another question. */
export function suggest(text: string, linked: LinkedResult[], items: OutputItem[], count = 3, only: (items: AnalysisItem[]) => AnalysisItem[] = (all) => all): AnalysisItem[] {
  return fitting(only(items.filter((i): i is AnalysisItem => i.kind === "analysis" && !linked.some((l) => l.itemId === i.id))), text, count);
}

/** Other saved results of the same file that answer a chosen question the other way. */
export function disagreements(linked: Linked[], items: OutputItem[], locale: "ar" | "en"): AnalysisItem[] {
  return items.filter((i): i is AnalysisItem => {
    if (i.kind !== "analysis" || linked.some((l) => l.item.id === i.id)) return false;
    return linked.some(({ item, chosen }) => i.result.fileSha256 === item.result.fileSha256 && findingsOf(i.result, locale).some((f) => !f.withheld && chosen.some((c) => c.about === f.about && !c.withheld && c.clear !== f.clear)));
  });
}

/** A table with a row for each person stays on the result page: a thesis does not point at people. */
export const isPrivate = (result: DataAnalysisResult, i: number) => PERSON_TABLES.includes(inSpssOrder(result)[i]?.id);
/** The tables of a result by a name that stays the same when its numbers change. */
export const tableKeys = (result: DataAnalysisResult) => inSpssOrder(result).map((t) => `${t.id}|${t.subject?.names.join("|") ?? t.subject?.key ?? ""}`);

/** Whether results from different versions of one data file stand in the chapter. */
export function mixesVersions(chapter: Chapter, items: OutputItem[]): boolean {
  const versions = new Map<string, Contents>();
  return linksOf(chapter).some(({ itemId }) => {
    const item = items.find((i) => i.id === itemId);
    if (item?.kind !== "analysis") return false;
    const file = `${item.result.fileName}|${item.result.sheet ?? ""}`;
    const known = versions.get(file);
    versions.set(file, contentsOf(item));
    return known !== undefined && !sameContents(known, contentsOf(item));
  });
}
