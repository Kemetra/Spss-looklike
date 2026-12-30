import type { PlanLine } from "../types/dataAnalysis";
import type { ChapterEntry } from "./chapterEntries";
import { spelled, type Said } from "./thesisSentences";
import { words } from "./thesisNumbers";

/** What the sentences of a thesis say about its hypotheses. Where a sentence can be read in two ways, nothing is decided. */

/** yes: the data show what the hypothesis speaks of. */
export type Verdict = "yes" | "partly" | "no";
export interface Claim {
  said: Said;
  /** The hypotheses it speaks of, by their place in the chapter. */
  about: number[];
  /** "All hypotheses were supported." */
  all: boolean;
  verdict: Verdict;
  /** Told through the null hypothesis, which has no direction. */
  throughNull: boolean;
}
/** Why a sentence with a decision could not be compared. */
export type Doubt = "number" | "part" | "words";
export interface Unread {
  said: Said;
  why: Doubt;
}

const ORDINALS_AR = ["اول(?:ي)?", "ثاني(?:ه)?", "ثالث(?:ه)?", "رابع(?:ه)?", "خامس(?:ه)?", "سادس(?:ه)?", "سابع(?:ه)?", "ثامن(?:ه)?", "تاسع(?:ه)?", "عاشر(?:ه)?"];
const ORDINALS_EN = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"];
const ONE_AR = `(?:ال)?(?:${ORDINALS_AR.join("|")})(?!\\p{L})(?! عشر)|\\(?\\d{1,2}(?:[-.]\\d{1,2})?\\)?(?![\\d.]*\\d)`;
const AND_AR = "\\s*(?:[،,]\\s*(?:و\\s*)?|\\s+و\\s*)(?:رقم\\s*)?";
const NOUN_AR = "(?<!\\p{L})[وفبل]?(?:ال|لل)?(?:فرضيه|فرضيات|فرضيتان|فرضيتين|فرض|فرضان|فرضين|فروض)(?!\\p{L})";
const ONE_EN = `(?:${ORDINALS_EN.join("|")})`;
const NUMBER_EN = "h?\\s?\\d{1,2}(?:\\.\\d{1,2})?[a-z]?(?![\\d.]*\\d|\\p{L})";
const AND_EN = "\\s*(?:,\\s*(?:and\\s+)?|\\s+and\\s+|\\s*&\\s*)";

/** The ways in which a thesis names its hypotheses by number, the longest first. */
const NAMED = new RegExp(
  [
    `(?<ar>${NOUN_AR}\\s+(?<sub>(?:ال)?فرعي(?:ه|ات)\\s+)?(?:(?:ال)?(?:رئيس|رئيسي)(?:ه|ات)?\\s+)?(?:رقم\\s*)?(?<arlist>(?:${ONE_AR})(?:${AND_AR}(?:${ONE_AR}))*))`,
    // "قُبلت الفرضية الأولى ورُفضت الثانية"
    `(?<=(?:قبلت|رفضت|قبول|رفض|نقبل|نرفض|تقبل|ترفض)\\s)(?<bare>ال(?:${ORDINALS_AR.join("|")})(?!\\p{L})(?! عشر)(?:${AND_AR}ال(?:${ORDINALS_AR.join("|")})(?!\\p{L}))*)`,
    `(?<short>(?<!\\p{L})ف\\s?\\d{1,2}(?:[-.]\\d{1,2})?(?![\\d.]*\\d))`,
    `(?<enfirst>(?<![\\p{L}])${ONE_EN}(?:${AND_EN}${ONE_EN})*\\s+(?:(?:main|research|study)\\s+)?hypothes[ei]s(?!\\p{L}))`,
    `(?<en>(?<!\\p{L})(?:hypothes[ei]s\\s+(?:number\\s+|no\\.?\\s*)?${NUMBER_EN}|h\\s?\\d{1,2}(?:\\.\\d{1,2})?[a-z]?(?![\\d.]*\\d|\\p{L})(?! (?:blocker|receptor|antagonist)))(?:${AND_EN}${NUMBER_EN})*)`,
  ].join("|"),
  "gu",
);
const ALL = /(?<!\p{L})[وفب]?(?:جميع|كل|كافه)\s+(?:ال)?(?:فرضيات|فروض)(?!\p{L})(?!\s+(?:ال)?فرعي)|(?:ال)?(?:فرضيات|فروض)\s+(?:جميعها|جميعا|كلها|كافه)(?!\p{L})|\ball\s+(?:of\s+)?(?:the\s+|our\s+)?(?:\w+\s+)?hypotheses\b/gu;

/** The numbers in a list such as "الأولى والثالثة" or "H1, H2 and H4"; null for a part of a hypothesis, such as H1a. */
function numbersIn(list: string): number[] | null {
  const found = [...list.matchAll(new RegExp(`(\\d{1,2})([-.]\\d{1,2}|[a-z])?(?!\\p{L})|(?<!\\p{L})[و]?(?:ال)?(${ORDINALS_AR.join("|")})(?!\\p{L})|\\b(${ORDINALS_EN.join("|")})\\b`, "gu"))];
  if (found.some((m) => m[2])) return null;
  return found.map((m) => {
    if (m[1]) return Number(m[1]);
    if (m[4]) return ORDINALS_EN.indexOf(m[4]) + 1;
    return ORDINALS_AR.findIndex((o) => new RegExp(`^(?:${o})$`, "u").test(m[3])) + 1;
  });
}

/** The numbers of the hypotheses that a text names; null among them for a part of one. */
const namesIn = (read: string) =>
  [...read.matchAll(NAMED)].map((m) => ({ at: m.index, to: m.index + m[0].length, numbers: m.groups?.sub ? null : numbersIn(m.groups?.arlist ?? m[0]) }));

const SAME = 0.85;
/** The place of a text among the hypotheses, when nearly all its words are those of one of them. */
function finder(texts: string[]): (text: string) => number | null {
  const known = texts.map((t) => new Set(words(t)));
  const longest = 2 * Math.max(0, ...texts.map((t) => t.length));
  return (text) => {
    if (text.length > longest) return null;
    const own = new Set(words(text));
    const at = known.findIndex((k) => [...own].filter((w) => k.has(w)).length >= SAME * Math.max(own.size, k.size, 1));
    return at < 0 ? null : at;
  };
}

/**
 * Which number the thesis gives to each hypothesis of the chapter. It is read only where the thesis writes a number and
 * the text together, or lists all the texts in the order of the chapter. A number with two texts counts for none.
 */
export function numberingOf(lines: PlanLine[], texts: string[]): Map<number, number> {
  const hypothesisIn = finder(texts);
  const found = new Map<number, Set<number>>();
  const add = (number: number, at: number) => found.set(number, (found.get(number) ?? new Set()).add(at));
  const listed: number[] = [];
  lines.forEach((l, i) => {
    if (l.table) return;
    const read = spelled(l.text);
    const [first] = namesIn(read);
    const label = first && first.at <= 25 && first.numbers?.length === 1 ? first.numbers[0] : null;
    if (label !== null) {
      const after = read.slice(first.to).replace(/^[^\p{L}\p{N}]+/u, "");
      // "The first hypothesis" may be a heading with the text below it.
      const near = [after, ...lines.slice(i + 1, i + 3).map((x) => spelled(x.text))];
      for (const text of near) {
        const at = hypothesisIn(text) ?? hypothesisIn(text.replace(/^.{0,60}?(?:علي انه?\s*[:：]?|states? that\s*[:：]?|[:：])\s*/u, ""));
        if (at !== null) return add(label, at);
      }
      return;
    }
    const at = hypothesisIn(l.text.replace(/^\s*\(?[\d٠-٩]{1,2}\)?\s*[-–.):]\s*/, ""));
    if (at !== null && !listed.includes(at)) listed.push(at);
  });
  // Without numbers beside the texts, their order is their number when it is the order of the chapter.
  if (found.size === 0 && texts.length > 1 && listed.length === texts.length && listed.every((at, i) => at === i)) listed.forEach((at) => add(at + 1, at));
  const sure = [...found].flatMap(([number, places]): [number, number][] => (places.size === 1 ? [[number, [...places][0]]] : []));
  return new Map(sure);
}

/** The hypothesis of a heading such as "Results of the second hypothesis", by its place in the chapter. */
export function hypothesisOf(heading: string, numbering: ReadonlyMap<number, number>): number | null {
  const named = namesIn(spelled(heading));
  return named.length === 1 && named[0].numbers?.length === 1 ? (numbering.get(named[0].numbers[0]) ?? null) : null;
}

const word = (forms: string) => `(?<!\\p{L})[وف]?(?:${forms})(?!\\p{L})`;
const YES_AR = "ب?(?:ال)?قبول|قبلت|قبلنا|نقبل|تقبل|يقبل|مقبوله?|مدعومه?|مؤيده?|دعمت|تم دعم|تدعم|تتحقق(?! من)|تحققت|تحقق(?! من)|ايدت|تؤيد|تايدت|تاييد|ثبتت|ثبت|ثبوت|تاكدت|صحيحه|(?:يثبت|تثبت|اثبتت?|يؤكد|تؤكد|اكدت)(?: \\S+){0,2}? صحه|تتاكد|يدعم|يؤيد";
const NO_AR = "ب?(?:ال)?رفض|رفضت|رفضنا|نرفض|ترفض|يرفض|مرفوضه?";
/** "ثبت عدم صحة الفرضية" has a yes and a no, and means no. */
const UNTRUE = "عدم (?:صحه|ثبوت|تحقق|قبول|دعم|تاييد)|بطلان";
const YES = new RegExp(`${word(YES_AR)}|\\b(?:support(?:ed|s)?|accept(?:ed|s|ing|ance)?|confirm(?:ed|s)?|retain(?:ed)?|upheld|evidence (?:for|in favou?r of))\\b`, "u");
const NO = new RegExp(`${word(NO_AR)}|\\b(?:reject(?:ed|s|ing|ion)?|refuted|disconfirmed|unsupported)\\b`, "u");
const FALSE = new RegExp(word(UNTRUE), "u");
/** "لم", "غير" and "not" some words before the decision. */
const DENIED = `(?:${word("لم|لا|لن|عدم|غير|ليست|ليس|دون|بدون")}|\\b(?:not|no|never|neither|nor|without|cannot|fail(?:ed|s)? to|little|insufficient)\\b)(?:\\s+[^\\s.،,؛;]+){0,4}?\\s+`;
const NOT_YES = new RegExp(DENIED + `(?:${YES.source})`, "u");
const NOT_NO = new RegExp(DENIED + `(?:${NO.source})`, "u");
/** "whereas H3 was not", "but not H2" */
const LEFT_OUT = /\b(?:was|were|is|are|did) not\s*[.]?$|^\s*(?:but\s+)?not\s*§/;
const PARTLY = new RegExp(`${word("جزئيا|جزئي|جزئيه|بشكل جزئي")}|\\b(?:partial(?:ly)?|partly|in part)\\b`, "u");
const NULL = new RegExp(`${word("(?:ال)?صفريه?|(?:ال)?عدميه?")}|\\bnull\\b|\\bh0\\d*\\b`, "u");
const OTHER = new RegExp(`${word("(?:ال)?بديله?")}|\\balternative\\b|\\bha\\b`, "u");
/** Rules and plans: "the hypothesis is rejected if p < .05", "to test whether H1 is supported". */
const NOT_SAID = new RegExp(`${word("اذا|في حال|في حاله|قاعده|سوف|سيتم|كي|لاختبار")}|\\b(?:if|whether|would|will|should|rule|in order to)\\b|[؟?]\\s*$`, "u");
const TURN = /[،,؛;:]|\s(?=(?:بينما|في حين|لكن|ولكن|اما|while|whereas|but|however|although)\s)|\s(?=و(?:تم|لم|عدم|قبول|رفض|نقبل|نرفض|قبلت|رفضت)\s)|\s(?=and\s+(?:to\s+|we\s+|failed\s+to\s+)?(?:reject|accept|retain|support|confirm|§))/;
/** "Neither supported nor rejected", "no evidence for it and none against it": nothing is decided. In the spelling of `Said.read`.
 *  The second half needs its own "nor" or an "or": "not supported and rejected" is a decision. */
const YES_EN = "(?:support(?:ed|s)?|accept(?:ed)?|confirm(?:ed)?)";
const NO_EN = "(?:reject(?:ed)?|refute(?:d)?|unsupported)";
const NEITHER_AR = "(?<!\\p{L})[وف]?(?:لا|ليست?|لم) (?:يصح القول )?(?:انها? )?";
const NOR_AR = "و(?:لا|لم|ليست?) (?:انها? )?";
const NOTHING = new RegExp(
  [
    `\\b(?:neither|not) (?:be )?(?:${YES_EN} n?or (?:as )?${NO_EN}|${NO_EN} n?or (?:as )?${YES_EN}|${YES_EN} nor (?:as )?not ${YES_EN})(?!\\p{L})`,
    "\\b(?:no|not) evidence (?:for|in favou?r of)(?: or| nor|,? and none|,? and no evidence) against(?!\\p{L})",
    // With the hypothesis named between the two, what follows "against" is "it", not another hypothesis.
    "\\b(?:no|not) evidence (?:for|in favou?r of)\\b[^.;:،]{0,40}?(?:\\bn?or|\\band none|\\band no evidence) against(?!\\p{L})(?! (?:the )?(?:hypothesis )?§)",
    `(?:${NEITHER_AR}|(?<!\\p{L})[وف]?غير )(?:(?:${YES_AR}) (?:${NOR_AR}|او )(?:${NO_AR})|(?:${NO_AR}) (?:${NOR_AR}|او )(?:${YES_AR}))(?!\\p{L})`,
    `${NEITHER_AR}(?:${YES_AR}) ولا (?:انها? )?غير (?:${YES_AR})(?!\\p{L})`,
  ].join("|"),
  "gu",
);
const NOUN = new RegExp(`${NOUN_AR}|\\bhypothes[ei]s\\b`, "u");

type Mark = { numbers: number[] | null; all?: boolean };
type Word = "accepted" | "rejected" | "kept" | "partly";

function wordOf(clause: string): Word | "both" | null {
  if (NOT_NO.test(clause)) return "kept";
  if (FALSE.test(clause)) return "rejected";
  if (NOT_YES.test(clause)) return "rejected";
  const [yes, no] = [YES.test(clause), NO.test(clause) || LEFT_OUT.test(clause)];
  if (yes && no) return "both";
  if (no) return "rejected";
  if (!yes) return null;
  return PARTLY.test(clause) ? "partly" : "accepted";
}

/** What a decision about the null hypothesis or about the hypothesis itself says of the data. */
function verdictOf(word: Word, isNull: boolean): Verdict | null {
  if (word === "partly") return "partly";
  if (!isNull) return word === "accepted" ? "yes" : word === "rejected" ? "no" : null;
  return word === "rejected" ? "yes" : "no";
}

/** The sentence without the names of the columns, whose own words can read like a decision: "supervisor support". */
const without = (read: string, names: string[]) => names.reduce((text, name) => text.split(name).join("…"), read);

const ONLY_MARKS = /^\s*(?:and\s|و\s*)?(?:(?:ال)?(?:فرضيه|فرض|فرضيات|فروض)\s+)?§\d+§\s*[.]?\s*$/;
/** One sentence in clauses, with each named hypothesis as a mark. "H1, H2 and H4 were supported": what stands before a decision belongs to it when it is only a mark, or when the decision has none. */
function clausesOf(read: string, names: string[]): { clauses: string[]; marks: Mark[] } {
  const marks: Mark[] = [];
  const mark = (m: Mark) => `§${marks.push(m) - 1}§`;
  const text = read.replace(ALL, () => mark({ numbers: [], all: true })).replace(NAMED, (whole: string, ...rest: unknown[]) => {
    const groups = rest[rest.length - 1] as Record<string, string | undefined>;
    // "H0" is the null hypothesis and no number.
    if (/^h\s?0/.test(whole)) return whole;
    const list = groups.arlist ?? whole;
    const kept = groups.arlist ? whole.slice(0, whole.length - list.length) : "";
    return `${kept}${mark({ numbers: groups.sub ? null : numbersIn(list) })}`;
  });
  const clauses: string[] = [];
  let open: string[] = [];
  for (const part of without(text, names).replace(NOTHING, "…").split(TURN)) {
    if (wordOf(part) === null) {
      open.push(part);
      continue;
    }
    clauses.push([...(part.includes("§") ? open.filter((o) => ONLY_MARKS.test(o)) : open), part].join(" "));
    open = [];
  }
  // "The first hypothesis was accepted, and the third."
  if (clauses.length > 0) clauses.push([clauses.pop(), ...open.filter((o) => ONLY_MARKS.test(o))].join(" "));
  return { clauses, marks };
}

type Read = Omit<Claim, "said">;

/** The decisions of the thesis, sentence by sentence. `names`: the columns of the study. */
export function claimsOf(sentences: Said[], entries: ChapterEntry[], numbering: Map<number, number>, names: string[]): { claims: Claim[]; unread: Unread[] } {
  const texts = entries.map((e) => e.h.text);
  const hypothesisIn = finder(texts);
  const plainTexts = texts.map((t) => spelled(t).replace(/[.،]+$/, ""));
  const spoken = [...new Set([...texts, ...names].map(spelled))].filter((n) => n.length > 2).sort((a, b) => b.length - a.length);
  const claims: Claim[] = [];
  const unread: Unread[] = [];
  /** The hypothesis that the heading or the sentences before speak of. */
  let last = { under: -1, about: [] as number[] };
  const byNumbers = (numbers: number[]): number[] | null => (numbers.every((n) => numbering.has(n)) ? numbers.map((n) => numbering.get(n)!) : null);

  for (const said of sentences) {
    if (said.role === "elsewhere" || said.role === "method") continue;
    const headed = namesIn(spelled(said.heading));
    if (last.under !== said.under) last = { under: said.under, about: (headed.length === 1 && headed[0].numbers && byNumbers(headed[0].numbers)) || [] };
    const written = hypothesisIn(said.text);
    if (written !== null) {
      last = { under: said.under, about: [written] };
      continue;
    }
    const whole = plainTexts.flatMap((t, i) => (said.read.includes(t) ? [i] : []));
    const { clauses, marks } = clausesOf(said.read, spoken);
    const own = marks.filter((m) => m.numbers !== null && !m.all).map((m) => byNumbers(m.numbers!));
    if (own.length === 1 && own[0]) last = { under: said.under, about: own[0] };
    else if (whole.length === 1) last = { under: said.under, about: whole };
    if (clauses.length === 0 || NOT_SAID.test(said.read) || !(marks.length > 0 || NOUN.test(said.read))) continue;

    const read: Read[] = [];
    let why: Doubt | null = null;
    for (const clause of clauses) {
      const here = [...clause.matchAll(/§(\d+)§/g)].map((m) => marks[Number(m[1])]);
      const [aNull, other] = [NULL.test(clause), OTHER.test(clause)];
      if (here.length === 0 && !NOUN.test(clause) && !aNull && !other) continue;
      const word = wordOf(clause);
      const all = here.some((m) => m.all);
      const about = all ? entries.flatMap((e, i) => (e.h.kind === "question" ? [] : [i])) : here.length > 0 ? here.map((m) => m.numbers && byNumbers(m.numbers)) : [whole.length === 1 ? whole : last.about];
      if (word === null) continue;
      if (word === "both" || (aNull && other)) why = "words";
      else if (here.some((m) => m.numbers === null)) why = "part";
      else if (about.some((a) => a === null) || about.flat().length === 0) why ??= "number";
      else {
        const places = about.flat() as number[];
        const verdicts = new Set(places.map((i) => verdictOf(word, aNull || (!other && entries[i].h.kind === "null"))));
        const [verdict] = verdicts;
        if (verdicts.size === 1 && verdict) read.push({ about: places, all, verdict, throughNull: (aNull || other) && entries[places[0]].h.kind === "research" });
        else why = "words";
      }
    }
    // Two decisions about one hypothesis in one sentence say that it was read wrongly.
    const torn = read.some((a) => read.some((b) => a.verdict !== b.verdict && a.about.some((i) => b.about.includes(i))));
    if (torn) why = "words";
    else for (const r of read) if (!claims.some((c) => c.said === said && c.about.join() === r.about.join())) claims.push({ said, ...r });
    if (why) unread.push({ said, why });
  }
  return { claims, unread };
}
