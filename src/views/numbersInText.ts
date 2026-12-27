import type { DataAnalysisResult } from "../types/dataAnalysis";
import { cutAround } from "./planText";
import { equationsIn, isLevel, isNumber, QUOTED, sameDf, type Equation, type Statistic } from "./equations";
import { cellsOf, levelsOf, placesOf, type Place } from "./numberPlaces";
import { findingsOf } from "./findings";
import type { AnalysisItem } from "./outputs";
import { scaleOf } from "./scaleName";
import { comparedIn, formsOf, isDividing, isFiller, isGroupedBy, isLeading, isLonger, isLoose, isOfGroups, isReportWord, PHRASES, wordsOfName } from "./reportWords";
import { isCited, spelled, type Said } from "./thesisSentences";

/**
 * Ties the numbers in the sentences of a thesis to the variables that the sentence speaks of. A number fits only when
 * the saved results have it for those variables. A right number beside the name of another variable is a fault, and a
 * sentence that leaves open whose number it gives is one that could not be checked.
 */

export interface NumberRemark {
  said: Said;
  /** Where the number stands in the sentence. */
  text: string;
  state: "differs" | "old" | "unknown";
  about: {
    kind: "number";
    said: string;
    /** What the results give today; null when its analysis must be run again or nothing is known. */
    now: string | null;
    /** The columns that the results give this number for; empty when it is in the results and only its owner stays open. */
    owner?: string[];
    /** The number belongs to a whole model, and not to one of its columns. */
    whole?: boolean;
    /** The columns that the sentence speaks of. */
    names?: string[];
    /** The columns that `now` belongs to, which may be more: the average of one group. */
    here?: string[];
  };
  itemId: string | null;
}

const TOKEN = /[\p{L}\p{N}]+(?:['’]s(?!\p{L}))?/gu;
const tokensOf = (text: string) => spelled(text).match(TOKEN) ?? [];

/* Names */

interface Known {
  id: string;
  name: string;
  words: string[][];
  loose: boolean;
}
/** The columns behind the numbers. "Mean trust" and "Trust" are one. */
class Names {
  readonly known: Known[];
  private readonly ids = new Map<string, string>();
  constructor(names: string[]) {
    const all = new Map<string, Known>();
    for (const name of new Set(names)) {
      const words = wordsOfName(tokensOf(name));
      const id = words.map((w) => w[0]).join(" ");
      this.ids.set(name, id);
      if (words.length > 0 && !all.has(id)) all.set(id, { id, name, words, loose: isLoose(words) });
    }
    // The longest first: "satisfaction with work" is not "work".
    this.known = [...all.values()].sort((a, b) => b.words.length - a.words.length);
  }
  id = (name: string) => this.ids.get(name) ?? name;
  nameOf = (id: string) => this.known.find((k) => k.id === id)?.name ?? id;
}

/** full: all words of the name. part: enough of them, and of no other name. loose: a word such as "first", which may mean something else. */
interface Mention {
  id: string;
  from: number;
  to: number;
  strength: "full" | "part" | "loose";
}
interface Token {
  from: number;
  to: number;
  text: string;
  forms: string[];
}
interface ReadNames {
  mentions: Mention[];
  /** Words that may be a variable which no saved result has. */
  strange: Token[];
  /** People and places that may be groups which no saved result compares. */
  dividing: Token[];
}

const blank = (text: string) => " ".repeat(text.length);
/** Numbers, single letters, and the signs of hypotheses and statistics: "H2", "R²". */
const NO_NAME = /^(?:\d.*|.|h\d+[a-z]?|\p{L}{1,2}[2²])$/u;
/** Words may stand between those of a name: "satisfaction with the site". */
const BETWEEN = 3;
/** Before a name that is written in part. After any other word it may be another column: "structural support". */
const MAY_PRECEDE = /^(?:the|a|an|this|that|of|in|on|for|to|from|with|by|and|or|but|than|between|both|as|when|if|while|whereas|where|only|also|not|their|its|his|her|our|more|less|high|higher|low|lower|mean|average|total|overall|predicts?|predicted|affects?|affected|explained|influenced?|increased|reduced|is|was|were|\d.*|[\u0600-\u06ff].*)$/;
/** How far after a name "of customers" may stand. */
const AFTER = 4;

function readNames(read: string, equations: Equation[], names: Names): ReadNames {
  const bare = equations.reduce((t, e) => t.slice(0, e.from) + blank(t.slice(e.from, e.to)) + t.slice(e.to), read).replace(PHRASES, blank);
  const tokens = [...bare.matchAll(TOKEN)].map((m): Token => ({ from: m.index, to: m.index + m[0].length, text: m[0], forms: formsOf(m[0]) }));
  const isWord = (t: Token, word: string[]) => word.some((w) => t.forms.includes(w));
  const taken = new Set<Token>();
  /** Between quotes even an ordinary word is a name, unless a known name stands there with it. */
  const isAlone = (t: Token) => quotes.some((q) => inside(t, [q.from, q.to]) && !mentions.some((m) => inside(m, [q.from, q.to])));
  const mentions: Mention[] = [];
  const quotes = [...bare.matchAll(QUOTED)].map((m) => ({ from: m.index, to: m.index + m[0].length }));
  const isQuoted = (from: number, to: number) => quotes.some((q) => inside({ from, to }, [q.from, q.to]));
  /** Names whose words stand together come before those with other words between them. */
  const find = (k: Known, together: boolean) =>
    tokens.forEach((first, i) => {
      if (taken.has(first) || !k.words.some((w) => isWord(first, w))) return;
      const stretch = tokens.slice(i, i + k.words.length + BETWEEN).filter((t) => !taken.has(t));
      const near = together ? stretch.filter((t, n) => stretch.slice(0, n).every((x) => isFiller(x.text) || k.words.some((w) => isWord(x, w))) && !(n > 0 && isWord(t, k.words[0]))) : stretch;
      const own: Token[] = [];
      for (const w of k.words) {
        const t = near.find((x) => !own.includes(x) && isWord(x, w));
        if (t) own.push(t);
      }
      if (own.length < k.words.length || !own.includes(first)) return;
      const [from, to] = [first.from, Math.max(...own.map((t) => t.to))];
      const loose = k.loose && !isQuoted(from, to);
      if (!loose) for (const t of own) taken.add(t);
      if (!loose || together) mentions.push({ id: k.id, from, to, strength: loose ? "loose" : "full" });
    });
  for (const together of [true, false]) for (const k of names.known) find(k, together);
  const isWordOfReport = (t: Token) => isReportWord(t.text) && !isAlone(t) && !isGroupedBy(bare.slice(0, t.from), t.text);
  const left = tokens.filter((t) => !taken.has(t) && !NO_NAME.test(t.text) && !isWordOfReport(t));
  const strange: Token[] = [];
  const runs = left.reduce<Token[][]>((all, t) => {
    const last = all[all.length - 1]?.[all[all.length - 1].length - 1];
    if (last && tokens.indexOf(t) - tokens.indexOf(last) <= 2) all[all.length - 1].push(t);
    else all.push([t]);
    return all;
  }, []);
  for (const run of runs) {
    const owners = names.known.filter((k) => 2 * k.words.filter((w) => run.some((t) => isWord(t, w))).length >= k.words.length && run.every((t) => k.words.some((w) => isWord(t, w))));
    // "Customer satisfaction" is not a short form of "job satisfaction".
    const [first, last] = [tokens.indexOf(run[0]), tokens.indexOf(run[run.length - 1])];
    const [before, after] = [tokens[first - 1], tokens[last + 1]];
    const isOther = tokens.slice(Math.max(0, first - 1), last + AFTER).some((t) => !taken.has(t) && isDividing(t.text)) || (before && !taken.has(before) && !MAY_PRECEDE.test(before.text)) || (after && !taken.has(after) && /^ال/.test(after.text) && /^\s$/.test(bare.slice(run[run.length - 1].to, after.from)));
    if (owners.length === 1 && !isOther) mentions.push({ id: owners[0].id, from: run[0].from, to: run[run.length - 1].to, strength: "part" });
    else strange.push(...run);
  }
  // "Commitment to change" is not "commitment".
  for (const m of mentions.filter((x) => x.strength === "full")) {
    const first = tokens.findIndex((t) => t.from === m.from);
    const before = tokens[first - 1];
    if (isLonger(before && !taken.has(before) && /^\s$/.test(bare.slice(before.to, m.from)) ? before.text : undefined, bare.slice(m.to))) strange.push(tokens[first]);
  }
  // "Between new and old members", when no known name stands there, or only one of the two: "between adjustment and trust".
  const compared = comparedIn(bare).flatMap(({ from, to }) => {
    const known = mentions.filter((m) => m.to > from && m.from < to);
    const words = tokens.filter((t) => inside(t, [from, to]) && !isOfGroups(t.text));
    if (known.length === 0) return words.slice(0, 1);
    if (known.length > 1) return [];
    const and = /\sand\s|\sو(?=\p{L})/u.exec(bare.slice(from, to));
    if (!and) return [];
    const at = from + and.index;
    return words.filter((t) => (known[0].from > at ? t.to <= at : t.from >= at)).slice(0, 1);
  });
  return { mentions: mentions.sort((a, b) => a.from - b.from), strange, dividing: [...tokens.filter((t) => !taken.has(t) && isDividing(t.text)), ...compared] };
}

/* What stands beside a number */

/** A new statement begins, so the names before it belong to another one. */
const TURN = /[;؛:]|(?<!\p{L})(?:but|while|whereas|although|though|however|which|who|where|that(?! of)|whose|و?لكن|و?بينما|في حين|و?اما|غير ان|الا ان|حيث|اذ|مما|[وفب]?ان)(?!\p{L})|[,،]\s*(?:and\s|و(?=\p{L}))/gu;
/** Named to compare with or to hold constant: "unlike trust", "than trust", "with trust held constant". */
const ASIDE = /(?<!\p{L})(?:unlike|than|when|if|once|beyond|given|besides|(?:together|along) with|in addition to|with(?= the same | [^,،;(]{1,80} (?:held|kept) )|(?:when |as )?compared (?:with|to)|in (?:contrast|comparison) (?:to|with)|controll(?:ing|ed) for|adjust(?:ing|ed) for|allowing for|holding|over the groups of|regardless of|rather than|instead of|except(?: for)?|apart from|and not|but not|not(?= (?:for|by|with|of|the)\b)|عبر مجموعات|عندما|اذا|عند تساوي|بخلاف|علي عكس|خلافا ل|[وب]?(?:ال)?مقارنه (?:ب|مع)|مقابل|(?:مع|بعد|عند|و)?\s?تثبيت|(?:مع|بعد|عند)\s?ضبط|بعد استبعاد|باستثناء|عدا|بدلا من|وليس|مع مراعاه|الي جانب|بالاضافه الي|فضلا عن|(?:ب|في )وجود)/gu;
/** What follows a number and says whose it is: "r = .51 between trust and commitment", "ب = 0.48 للثقة". */
const TAIL = /^[\s)\]"”»]*(?:(?:for|of|in|between|among|with|on|by)\s|(?:من|بين|في|لدي|عند|مع)\s|ل(?!ا\s|م\s|ن\s|كن|ان|ذلك|ذا|يس))/u;
const TIED = /^\s(?:with|who had|having|whose)\s(?!.*coefficient)[^,;]{0,40}$/;
/** After a name that only stands in the same model, or acts on a number that was told of before: "workload did not change the effect". */
const IN_PASSING =
  /\b(?:controls?|controlled|covariates?|constant|mediat(?:or|ed?s?)|moderat(?:or|ed?s?)|second factor|removed|taken (?:into|out)|partialled|(?:in|part of) the (?:same )?(?:model|equation|regression|analysis))\b|\bthe (?:effects?|results?|coefficient|difference|relation|relationship|correlation|association|slope|findings?|picture|estimate)\b|ضابط|مصاحب|ثابت|وسيط|معدل|(?:في|ضمن) (?:ال)?(?:نموذج|معادله|تحليل)|(?<!\p{L})ال(?:نتيجه|نتائج|اثر|تاثير|معامل|فرق|فروق|علاقه|ارتباط)(?!\p{L})/u;
const OPENING = /[,،;؛:.(]/;

/** Sentences about the assumptions of a test. */
const ASSUMPTION = /\blevene|homogen|\bnormality|normally distributed|shapiro|kolmogorov|تجانس|اعتدال|التوزيع الطبيعي|ليفين|شابيرو/;
const ONE_SIDED = /one[- ](?:tailed|sided)|طرف واحد|ذيل واحد/;
const RANKS = /spearman|kendall|سبيرمان|كندال/;
const PEARSON = /pearson|بيرسون/;
const REVERSED = /negativ|invers|reduc|decreas|lower|less|declin|weaken|\bf[ae]ll|سالب|سلبي|عكسي|خفض|نخفاض|تقل|يقل|قلل|تراجع|اقل/;
const KINDS: [NonNullable<Place["kind"]>, RegExp][] = [
  ["indirect", /\bindirect|\bmediat|\bvia\b|\bthrough\b|غير (?:ال)?مباشر|وساط|(?<!\p{L})(?:ال)?وسيط|(?<!\p{L})عبر(?!\p{L})|من خلال/u],
  ["total", /\btotal (?:effect|relation)|(?:ال)?(?:اثر|تاثير|علاقه) (?:ال)?كلي/],
  ["direct", /\bdirect|(?<!غير (?:ال)?)مباشر/],
];

/** After these the sentence speaks of the name before, and no longer of its first one. */
const RELATIVE = /(?<!\p{L})(?:which|who|whom|whose|that|التي|الذي|الذين)(?!\p{L})/u;
/** What stands directly before the name of the column that is acted upon: "an effect on", "predicted". */
const ACTS_ON = /(?:\b(?:effects?|impacts?|influences?)\b[^.;,]{0,60}\b(?:on|upon)|\b(?:predict|explain|affect|influence)(?:s|d|ed)?|(?:اثر|تاثير|[يت]ؤثر)(?:ا|ات|ت|ه|ها)?(?!\p{L})[^.;,،]{0,60}\s(?:في|علي))\s(?:(?:the|both|their)\s)?["“«]?$/u;
/** And before that of a column that acts on another one. */
const ACTED_ON_BY = /\b(?:predicted|explained|affected|influenced)\s(?:\p{L}+ly\s)?by\s(?:(?:the|both|their)\s)?["“«]?$/u;

interface Near {
  /** Pointed at: every one of them must belong to the number. */
  names: Set<string>;
  /** Also at hand, but not pointed at. */
  others: Set<string>;
  /** Those that their statement is about, and that do not only stand beside it: "next to workload". */
  leading: Set<string>;
  /** One of them only stands in the same model. */
  passing: boolean;
  /** Every name since the number before, also those of another statement. */
  since: Set<string>;
  /** Those of the names that stand after the number. */
  after: Set<string>;
  /** Those that something acts on, and those that act, where the sentence says so. */
  onto: Set<string>;
  by: Set<string>;
  strange: boolean;
  /** The sentence has such a word, here or elsewhere. */
  unknown: boolean;
  /** All names are written out. */
  full: boolean;
  /** Another number stands beside it that is not read, such as that of "χ² = 5.3". */
  unread: boolean;
}

const inside = (x: { from: number; to: number }, [from, to]: [number, number]) => x.from >= from && x.to <= to;
const idsOf = (mentions: Mention[]) => new Set(mentions.map((m) => m.id));

/** The stretches of a text that only compare. */
function asidesIn(text: string, from: number): [number, number][] {
  return [...text.matchAll(ASIDE)].map((m) => {
    const start = m.index + m[0].length;
    const end = text.slice(start).search(/[,،;؛(]/);
    return [from + m.index, end < 0 ? from + text.length : from + start + end];
  });
}

interface Group {
  equations: Equation[];
  near: Near;
  /** What stands before its first number, back to the number before. */
  before: string;
}

type Span = [from: number, to: number];
/** Where the words after a number that say whose it is stand, up to the next number or the next statement; null without them. */
function tailOf(read: string, from: number, to: number, telling: { from: number; to: number }[]): Span | null {
  const after = read.slice(from, to);
  const open = after.replace(/^[\s)\]"”»]+/, blank);
  const asides = asidesIn(open, 0).map(([at]) => at);
  if (!TAIL.test(after) || asides.some((at) => !open.slice(0, at).trim())) return null;
  const ends = [open.search(OPENING), ...[...open.matchAll(TURN)].map((m) => m.index), ...asides].filter((x) => x > 0);
  const tail: Span = [from, from + Math.min(after.length, ...ends)];
  return telling.some((m) => inside(m, tail)) ? tail : null;
}

/** An average describes a column, and is no part of a test. */
const isOfScale = ({ statistic }: Equation) => statistic === "mean" || statistic === "sd" || statistic === "alpha";

/** The numbers of a sentence that are given together, each group with the names beside it. */
function groupsIn(read: string, equations: Equation[], { mentions, strange, dividing }: ReadNames): Group[] {
  const pointed = mentions.filter((m) => m.strength !== "loose");
  const telling = [...pointed, ...strange];
  const blocks: { equations: Equation[]; to: number; tails: Span[] }[] = [];
  for (const e of equations) {
    const last = blocks[blocks.length - 1];
    if (last && !last.equations.some((o) => o.statistic === e.statistic || isOfScale(o) !== isOfScale(e))) {
      const tail = tailOf(read, last.to, e.from, telling);
      const isNext = tail ? !/\p{L}/u.test(read.slice(tail[1], e.from)) : !telling.some((m) => inside(m, [last.to, e.from]));
      if (isNext) {
        if (tail) last.tails.push(tail);
        last.equations.push(e);
        last.to = e.to;
        continue;
      }
    }
    blocks.push({ equations: [e], to: e.to, tails: [] });
  }
  let start = 0;
  return blocks.map(({ equations: block, to, tails }, i): Group => {
    const gapAt = start;
    const from = block[0].from;
    const gap = read.slice(gapAt, from);
    // The last statement before the number that names something.
    const turns = [0, ...[...gap.matchAll(TURN)].filter((m) => !isList(gap, m.index, m[0].length, gapAt, pointed)).map((m) => m.index)];
    const begin = gapAt + (turns.reverse().find((t) => telling.some((m) => inside(m, [gapAt + t, from]))) ?? 0);
    const last = tailOf(read, to, blocks[i + 1]?.equations[0].from ?? read.length, telling);
    const after = last ? [...tails, last] : tails;
    start = last?.[1] ?? to;

    const asides = asidesIn(read.slice(begin, from), begin);
    const isAside = (m: { from: number; to: number }) => asides.some((a) => inside(m, a));
    const isAfter = (m: { from: number; to: number }) => after.some((t) => inside(m, t));
    const all = mentions.filter((m) => inside(m, [begin, from]) || isAfter(m));
    const nearest = all.filter((m) => m.strength !== "loose" && m.to <= from).pop();
    // "… than women with a mean of 3.48": the number is that of the women.
    const isTied = nearest && isAside(nearest) && TIED.test(read.slice(nearest.to, from));
    const own = isTied ? [nearest] : all.filter((m) => m.strength !== "loose" && !isAside(m));
    const odd = strange.some((t) => (inside(t, [begin, from]) && !isAside(t)) || isAfter(t));
    const isPassing = (m: Mention) => m.to <= from && IN_PASSING.test(read.slice(m.to, from));
    const leading = own.filter((m) => {
      const at = Math.max(begin, ...[...read.slice(begin, m.from).matchAll(/[,،:;؛(]/g)].map((c) => begin + c.index + 1));
      const lead = own.find((x) => x.from >= at)!;
      return m.from >= from || (isLeading(read.slice(at, lead.from)) && !isPassing(m));
    });
    // "Unlike trust (B = 0.48), workload …"
    const said = own.length === 0 && !odd ? all.filter((m) => m.strength !== "loose") : own;
    return { equations: block, before: gap, near: { names: idsOf(said), others: idsOf(all), leading: idsOf(leading), passing: own.some(isPassing), since: idsOf(mentions.filter((m) => inside(m, [gapAt, from]))), after: idsOf(own.filter(isAfter)), onto: idsOf(own.filter((m) => ACTS_ON.test(read.slice(0, m.from)))), by: idsOf(own.filter((m) => ACTED_ON_BY.test(read.slice(0, m.from)))), strange: odd, unknown: strange.length > 0 || dividing.length > 0, full: said.every((m) => m.strength === "full"), unread: /[=<>]/.test(read.slice(begin, from)) } };
  });
}
/** "trust, workload, and age": the comma ends no statement. */
function isList(gap: string, at: number, length: number, gapAt: number, mentions: Mention[]): boolean {
  if (!/^[,،]/.test(gap.slice(at))) return false;
  const before = Math.max(gap.lastIndexOf(",", at - 1), gap.lastIndexOf("،", at - 1)) + 1;
  const alone = mentions.some((m) => inside(m, [gapAt + before, gapAt + at]) && !/\p{L}{3}/u.test(gap.slice(before, m.from - gapAt).replace(/\b(?:and|the)\b/g, "") + gap.slice(m.to - gapAt, at)));
  return alone && mentions.some((m) => m.from >= gapAt + at && m.from <= gapAt + at + length + 6);
}

/* Whose number it is */

const isWithin = (some: Iterable<string>, all: ReadonlySet<string>) => [...some].every((x) => all.has(x));
/** Names at hand, from those beside the number to those of the heading. */
interface Level {
  at: ReadonlySet<string>;
  /** Nothing is said of the names, so everything in the results comes into question. */
  any?: boolean;
}

/** The numbers of the results, with the names as they are compared. */
interface Owned extends Place {
  ways: string[][];
  outcome: string[];
  end: string | null;
  all: ReadonlySet<string>;
  results: string[];
}
/** The numbers of a regression that stand beside one answer, such as "Male", and are told of its column. */
const OF_COLUMN = new Set<Statistic>(["b", "beta", "t", "p"]);
const owned = (names: Names, columns: ReadonlyMap<string, string>) => (p: Place): Owned => {
  const [own, outcome] = [p.names.map((w) => [...new Set(w.map(names.id))]), p.implied.map(names.id)];
  const ofColumn = OF_COLUMN.has(p.statistic) && p.kind !== "pair" && own.length === 1 && own[0].length === 1 && columns.has(own[0][0]) ? [[columns.get(own[0][0])!]] : [];
  const ways = [...own, ...ofColumn];
  return { ...p, ways, outcome, results: (p.together ?? []).map(names.id), end: p.to && names.id(p.to), all: new Set([...ways.flat(), ...outcome, ...p.around.map(names.id)]) };
};

/** The places that a sentence speaks of: those whose names stand nearest to the number. */
function meant(places: Owned[], near: Near, levels: Level[]): Owned[] {
  const found = places.flatMap((p) => {
    if (!isWithin(near.names, p.all) || p.results.filter((n) => near.names.has(n)).length === 1) return [];
    const outcomes = new Set(p.outcome);
    const outcome = p.outcome.length === 0 ? 0 : levels.findIndex(({ at }) => p.outcome.some((o) => at.has(o)));
    const onlyOutcome = isWithin(near.names, outcomes);
    const wayAt = ({ at, any }: Level) => (any && (p.kind === "pair" || !onlyOutcome) ? undefined : p.ways.find((w) => isWithin(w, at) && (onlyOutcome || w.some((n) => near.names.has(n)))));
    // A whole model has no name but that of its outcome.
    const whole = p.ways[0].length === 0;
    const at = whole ? outcome : levels.findIndex((l) => wayAt(l));
    if (at < 0 || (outcome < 0 && near.unknown)) return [];
    return [{ p, at, whole, outcome: outcome < 0 ? levels.length : outcome, score: whole ? 0 : wayAt(levels[at])!.filter((n) => near.names.has(n)).length }];
  });
  if (found.length === 0) return [];
  type Found = (typeof found)[number];
  const least = (of: Found[], by: (f: Found) => number) => of.filter((f) => by(f) === Math.min(...of.map(by)));
  return least(least(least(least(found, (f) => f.at), (f) => Number(f.whole)), (f) => -f.score), (f) => f.outcome).map((f) => f.p);
}
/** "Commitment had an effect on trust" is not the effect of trust on commitment. */
const isTurned = ({ end, ways }: Owned, { onto, by }: Near) => end !== null && (by.has(end) || (!onto.has(end) && [...onto].some((n) => ways.some((w) => w.includes(n)))));
const sameNames = (a: Owned, b: Owned) => a.outcome.join() === b.outcome.join() && a.ways.some((w) => b.ways.some((v) => isWithin(w, new Set(v)) && w.length === v.length));

/* The check */

const has = (e: Equation, p: Place) => e.statistic === p.statistic && isNumber(e, p.value);
const namesOf = (p: Owned, names: Names) => [...p.ways[0], ...p.outcome].map(names.nameOf);

/** Every name in a result, also those without a number that a sentence could give. */
const columnsOf = (r: DataAnalysisResult) =>
  [r.outcome, r.group, r.second, scaleOf(r)?.name, ...(r.structure?.constructs.map((c) => c.name) ?? []), ...r.tables.flatMap((t) => [...(t.subject?.names ?? []), ...t.rows.flatMap((x) => x.label.names)]), ...findingsOf(r, "en").flatMap((f) => f.names)].filter((n): n is string => Boolean(n));

interface Context {
  now: Owned[];
  before: Owned[];
  names: Names;
  /** Every number of the tables. */
  cells: ReturnType<typeof cellsOf>;
  read: (text: string) => ReadNames;
  /** The hypothesis of a heading. */
  textOf: (heading: string) => string | null;
}

export function checkNumbers(sentences: Said[], items: AnalysisItem[], stale: ReadonlySet<string>, textOf: (heading: string) => string | null): { remarks: NumberRemark[]; fits: number } {
  const today = items.filter((i) => !stale.has(i.id)).flatMap((i) => placesOf(i, i.result));
  const past = items.flatMap((i) => [...(i.earlier ?? []).map((e) => e.result), ...(stale.has(i.id) ? [i.result] : [])].flatMap((r) => placesOf(i, r)));
  const names = new Names(items.flatMap((i) => [i.result, ...(i.earlier ?? []).map((e) => e.result)].flatMap(columnsOf)));
  const out: { remarks: NumberRemark[]; fits: number } = { remarks: [], fits: 0 };
  if (items.length === 0) return out;
  const cells = items.filter((i) => !stale.has(i.id)).flatMap((i) => cellsOf(i.result));
  /** The answers of the columns that some result compares. */
  const columns = new Map(items.flatMap(({ result: r }) => (r.analysis === "compare_groups" && r.group ? levelsOf(r).map((l) => [names.id(l), names.id(r.group!)] as const) : [])));
  const own = owned(names, columns);
  const context: Context = { now: today.map(own), before: past.map(own), names, cells, read: remembered((read) => readNames(read, equationsIn(read), names)), textOf };
  sentences.forEach((said, i) => {
    if (said.role === "elsewhere" || isCited(said.read)) return;
    const equations = equationsIn(said.read);
    if (equations.length === 0) return;
    const found = checkSentence(said, equations, nearestAbove(sentences, i, context), context);
    out.fits += found.fits;
    out.remarks.push(...found.remarks);
  });
  return out;
}
function remembered<T>(make: (text: string) => T): (text: string) => T {
  const known = new Map<string, T>();
  return (text) => {
    if (!known.has(text)) known.set(text, make(text));
    return known.get(text)!;
  };
}
interface Above extends ReadNames {
  /** In the same paragraph. */
  beside: boolean;
}
const isFull = (m: Mention) => m.strength !== "loose";
/** What the nearest sentence above, under the same heading, speaks of. */
function nearestAbove(sentences: Said[], at: number, { read }: Context): Above | null {
  for (let i = at - 1; i >= 0 && sentences[i].under === sentences[at].under; i--) {
    const found = read(sentences[i].read);
    if (found.strange.length > 0 || found.mentions.some(isFull)) return { ...found, beside: sentences[i].line === sentences[at].line };
  }
  return null;
}

const LONGEST = 220;

function checkSentence(said: Said, equations: Equation[], last: Above | null, context: Context): { remarks: NumberRemark[]; fits: number } {
  const { names, cells } = context;
  const words = context.read(said.read);
  const isOpen = words.strange.length > 0 || words.dividing.length > 0;
  const own = idsOf(words.mentions);
  const heading = [said.heading, context.textOf(said.heading) ?? ""].map((t) => context.read(spelled(t)));
  const above = idsOf(heading.flatMap((h) => h.mentions.filter(isFull)));
  /** What stands above speaks of something that no result knows. A heading that names known columns counts more than another paragraph. */
  const isForeign = heading.some((h) => h.strange.length > 0) || (last !== null && last.strange.length > 0 && (last.beside || above.size === 0));
  const everything = new Set(names.known.map((k) => k.id));

  const groups = lists(groupsIn(said.read, equations, words), context);
  const out: { remarks: NumberRemark[]; fits: number } = { remarks: [], fits: 0 };
  const unsure: NumberRemark[] = [];
  const kindsIn = (text: string) => KINDS.filter(([, form]) => form.test(text)).map(([kind]) => kind);
  const nearAssumption = ASSUMPTION.test(said.read);
  let assumption = false;
  // The first name of a sentence is mostly what it is about: "Trust was related to age (r = .08) and to workload (r = .21)".
  const subject = words.mentions.find((m) => m.strength !== "loose")?.id;

  for (const { equations: block, near, before } of groups) {
    const kinds = [kindsIn(before), kindsIn(said.read)].find((k) => k.length > 0) ?? [];
    /** An effect through another column is meant only where the sentence says so. */
    const isKind = ({ kind, statistic }: Owned) => {
      if (kinds.length === 0) return kind !== "indirect";
      if (kinds.length > 1) return true;
      return kind && kind !== "pair" ? kind === kinds[0] : kinds[0] === "direct" || !["b", "beta"].includes(statistic);
    };
    // "Levene's test was not significant, F = 1.91, and commitment differed by study year, F = 5.89."
    assumption = ASSUMPTION.test(before) || (assumption && near.names.size === 0 && !near.strange) || (nearAssumption && block === groups[0].equations && near.names.size === 0);
    const ranks = block.some((e) => e.ranks) || RANKS.test(said.read) ? !PEARSON.test(said.read) || null : PEARSON.test(said.read) ? false : null;
    const isMine = (p: Owned) => assumption === (p.kind === "check") && isKind(p) && (ranks === null || p.ranks === null || p.ranks === ranks);
    const now = context.now.filter(isMine);
    const beside = new Set([...near.names, ...near.others]);
    const [here, whole]: Level[][] = near.strange ? [[], []] : [[{ at: near.names }, { at: beside }], [{ at: new Set([...beside, ...own]) }]];
    const inSentence = [...here, ...whole];
    const levels: Level[] = [
      ...here,
      ...(subject && !near.strange && !RELATIVE.test(before) ? [{ at: new Set([...beside, subject]) }] : []),
      ...whole,
      ...(last && !isOpen && last.strange.length === 0 ? [{ at: new Set([...own, ...idsOf(last.mentions)]) }] : []),
      ...(isOpen || isForeign ? [] : [{ at: new Set([...own, ...above]) }, { at: everything, any: true }]),
    ];
    /** The places that this number is said of and that have it; empty when they have another one or it stays open. */
    const fitting = (e: Equation, places: Owned[]): Owned[] => {
      const same = places.filter((p) => p.statistic === e.statistic);
      // A test with broken degrees of freedom, such as 76.77, is known by them.
      const known = same.filter((p) => has(e, p) && sameDf(e, p.df) && e.df.some((d) => d.includes(".")) && isWithin(near.names, p.all) && (!isOpen || p.ways.some((w) => isWithin(w, own))));
      if (known.length > 0 && !near.strange) return known;
      const m = meant(same, near, levels);
      const right = m.filter((p) => has(e, p));
      // The variance that a whole model explains is not that of one of its columns, and "of the variance in" names the outcome.
      const isWhole = (p: Owned) => [...near.names].filter((n) => !p.outcome.includes(n)).length !== 1 || new Set(p.around).size === 1;
      const isOutcome = (p: Owned) => near.after.size === 0 || p.outcome.length === 0 || p.outcome.some((o) => near.after.has(o));
      const suits = (p: Owned) => (p.ways[0].length > 0 ? !isTurned(p, near) : isWhole(p) && isOutcome(p));
      return m.every((p) => right.some((q) => sameNames(p, q))) ? right.filter(suits) : [];
    };
    const fits = new Map(block.map((e) => [e, fitting(e, now)]));
    // One number that is surely known tells the row, and the others must stand in it.
    const anchors = block.filter((e) => e.statistic !== "p" && fits.get(e)!.length > 0);
    const rowOf = (p: Owned) => `${p.item.id}|${p.row}`;
    /** Whether a p stands directly behind a number whose row is known, and no other row has both. */
    const isPOf = (e: Equation) => {
      const main = [...block].reverse().find((o) => o.statistic !== "p" && o.to <= e.from);
      return e.statistic === "p" && main !== undefined && anchors.includes(main) && TO_P.test(said.read.slice(main.to, e.from)) && !now.some((p) => p.statistic === "p" && has(e, p) && now.some((q) => q.statistic === main.statistic && rowOf(q) === rowOf(p) && has(main, q))) && !(OF_A_MODEL.test(before) && /\b(?:was|is)\b|دال/.test(said.read.slice(main.to, e.from)));
    };
    const doubts = block.flatMap((e): Doubted[] => {
      const rows = new Set(anchors.filter((a) => a !== e).flatMap((a) => fits.get(a)!.map(rowOf)));
      const inRow = now.filter((p) => p.statistic === e.statistic && rows.has(rowOf(p)));
      if (inRow.some((p) => has(e, p)) || (fits.get(e)!.length > 0 && (inRow.length === 0 || e.statistic !== "p"))) return [];
      if (inRow.length > 0 && isPOf(e) && !ONE_SIDED.test(said.read) && !((e.bound || isLevel(e)) && DENIED.test(said.read))) return [{ e, state: "differs", now: inRow[0] }];
      return [doubtOf(e, { near, before, inSentence, fitting, isMine })];
    });
    if (doubts.length === 0) {
      out.fits++;
      continue;
    }
    const worst = doubts.find((d) => d.state === "differs") ?? doubts.find((d) => d.state === "old") ?? doubts[0];
    // "B = 0.48, p < .001" of another variable is one remark, and what is only open beside a fault needs none.
    const told = doubts.filter((d) => d.state === worst.state || (worst.owner && now.some((p) => rowOf(p) === rowOf(worst.owner!) && has(d.e, p))));
    const remark: NumberRemark = {
      said,
      text: cutAround(said.text, worst.e.from, LONGEST),
      state: worst.state,
      about: {
        kind: "number",
        said: told.map((d) => d.e.text).join(", "),
        now: worst.now?.shown ?? null,
        ...(worst.owner && { owner: namesOf(worst.owner, names), ...(worst.owner.ways[0].length === 0 && { whole: true }) }),
        ...(worst.found && !worst.owner && { owner: [] }),
        ...(worst.names && { names: worst.names.map(names.nameOf), ...(worst.now && { here: namesOf(worst.now, names) }) }),
      },
      itemId: (worst.now ?? worst.then ?? worst.owner)?.item.id ?? null,
    };
    (worst.state === "unknown" ? unsure : out.remarks).push(remark);
  }
  // What could not be checked in one sentence is one entry.
  if (unsure.length === 1) out.remarks.push({ ...unsure[0], itemId: null });
  else if (unsure.length > 1) out.remarks.push({ ...unsure[0], about: { kind: "number", said: unsure.map((u) => u.about.said).join(", "), now: null, ...(unsure.some((u) => u.about.owner) && { owner: [] }) }, itemId: null });
  return out;

  /** Why a number does not fit. */
  function doubtOf(e: Equation, { near, before, inSentence, fitting, isMine }: { near: Near; before: string; inSentence: Level[]; fitting: (e: Equation, places: Owned[]) => Owned[]; isMine: (p: Owned) => boolean }): Doubted {
    const now = context.now.filter(isMine);
    const past = context.before.filter((p) => isMine(p) && has(e, p));
    const then = fitting(e, past)[0] ?? past.find((p) => sameDf(e, p.df) && isWithin(near.names, p.all));
    if (then) return { e, state: "old", then, now: now.find((p) => p.item.id === then.item.id && p.key === then.key) };
    const mine = now.filter((p) => p.statistic === e.statistic);
    const owners = mine.filter((p) => has(e, p));
    const owner = e.bound ? undefined : owners[0];
    const known = near.names.size > 0 ? meant(mine, near, inSentence) : [];
    /** A result with another outcome may be the one that is meant, and it need not be saved. */
    const isOutcomeSaid = (p: Owned) => p.outcome.length === 0 || p.outcome.some((o) => own.has(o) || above.has(o));
    // The number of a Spearman correlation is no fault in a Pearson one, so the text has to say which it is.
    const isSameTest = (p: Owned) => p.ranks === null || p.ranks === (e.ranks || (RANKS.test(said.read) && !PEARSON.test(said.read)));
    /** The same number, whatever its sign, where the sign may be a dash. */
    const isClose = (p: Owned) => has(e, p) || (e.dashed && isNumber(e, p.value, true));
    const broken = e.df.some((d) => d.includes("."));
    const tests = mine.filter((p) => sameDf(e, p.df) && isSameTest(p));
    const test = tests.some(isClose) ? undefined : tests.find((p) => (known.includes(p) && isOutcomeSaid(p)) || (broken && isWithin(near.names, p.all)));
    if (test) return { e, state: "differs", now: test };
    const one = known.length > 0 && known.every((p) => sameNames(p, known[0])) ? known[0] : undefined;
    // A name that is written only in part, a limit such as p < .05, and a test of an assumption leave room for another reading.
    const sure = known.length > 0 && near.full && !nearAssumption && !e.bound && !(e.statistic === "p" && (near.unread || ONE_SIDED.test(said.read))) && !known.some(isClose);
    const turned = sure && !REVERSED.test(said.read) && SIGNED.has(e.statistic) ? known.find((p) => isNumber(e, p.value, true) && isSameTest(p) && isOutcomeSaid(p)) : undefined;
    if (turned) return { e, state: "differs", now: turned };
    // "In the model with trust, workload had no effect (B = 0.14)": both names stand here, and it is the number of one of them.
    // The same for every name since the number before, and for those of the sentence before when this one is not clearly about its own name.
    const isClear = near.names.size > 0 && !POINTS_BACK.test(before) && owner !== undefined && [...near.names].every((n) => owner.all.has(n) || near.leading.has(n));
    const at = new Set([...near.names, ...near.others, ...near.since, ...(isClear ? [] : [...own, ...above, ...idsOf(last?.mentions ?? [])])]);
    const isHere = (p: Owned) => isWithin(near.names, p.all) || p.ways.some((w) => isWithin(w, at));
    const isSaid = known.every(isOutcomeSaid) || owners.some((p) => known.some((k) => k.item === p.item));
    // The same p comes from many tests by chance.
    if (sure && owner && e.statistic !== "p" && isSaid && !owners.some(isHere) && !(near.passing && (last || above.size > 0))) return { e, state: "differs", now: one, owner, names: [...near.names] };
    return { e, state: "unknown", owner, found: cells.some((c) => c.statistic === e.statistic && isNumber(e, c.value)), ...(!owner && one && !nearAssumption && { now: one, names: [...near.names] }) };
  }
}

interface Doubted {
  e: Equation;
  state: NumberRemark["state"];
  /** What the results give for the variables of the sentence. */
  now?: Owned;
  /** The same number of an earlier time. */
  then?: Owned;
  /** Whose number it is. */
  owner?: Owned;
  /** It is somewhere in the results. */
  found?: boolean;
  names?: string[];
}
const SIGNED = new Set<Statistic>(["r", "b", "beta"]);
const DENIED = /\b(?:not|no|nor|neither|without|insignificant|nonsignificant|non-significant|fail(?:s|ed)?|lack(?:s|ed)?|reject\w*)\b|رفض|(?<!\p{L})(?:غير|لا|لم|ليس|ليست|عدم|انعدام)(?!\p{L})/u;
/** Between a number and its p stand only words for the p. */
const TO_P = /^[^\p{L}]*(?:(?:with|at|an?|the|and|was|is|p|sig|values?|significance|significant|level|of|ci|عند|و?ب?(?:ال)?(?:قيمه|دلاله|احتماليه|احصائيه|مستوي|معنويه|احتمال)|و?هي|و?هو|داله?|احصائيا)[^\p{L}]*)*$/u;
/** "The model that included workload (B = .137) was significant (p < .001)." */
const OF_A_MODEL = /\b(?:model|equation|regression)\b|نموذج|معادل/;
/** The number may be that of a name that stood before: "its effect", "once workload was entered". */
const POINTS_BACK =
  /\b(?:its?|this|they|their|them|these|those|the former|the latter|that (?:remain|held|stay|did|was|is)\w*|add(?:ed|ing|ition)|enter(?:ed|ing)|includ\w*|inclusion)\b|(?<!\p{L})[وفبل]?(?:ال)?(?:اثر|تاثير|ارتباط|علاقت|معامل|قيمت|اسهام|دور|متوسط|انحراف)(?:ها|ه|هما)(?!\p{L})|(?<!\p{L})(?:[وف]?(?:هي|هو|هذا|هذه|ذلك)|[وب]?(?:ادخال|ادخل|دخول|اضافه|اضيف|وجود))(?!\p{L})/u;

/** "Trust and workload had means of 3.43 and 3.46": the first number is for the first name. */
function lists(groups: Group[], { now }: Context): Group[] {
  const out = [...groups];
  for (let i = 0; i < out.length; i++) {
    let end = i + 1;
    const isNext = (g: Group | undefined) => g && g.near.names.size === 0 && g.near.others.size === 0 && !g.near.strange && g.equations[0].statistic === out[i].equations[0].statistic;
    while (isNext(out[end])) end++;
    const count = end - i;
    if (count < 2 || out[i].near.names.size < count) continue;
    const shared = out.slice(i, end).map((g) => now.filter((p) => has(g.equations[0], p)));
    const common = [...out[i].near.names].filter((n) => shared.every((ps) => ps.length > 0 && ps.some((p) => p.outcome.includes(n) || (p.ways[0].length > 1 && p.ways[0].includes(n)))));
    const heads = [...out[i].near.names].filter((n) => !common.includes(n));
    if (heads.length !== count) continue;
    const near = out[i].near;
    for (let k = 0; k < count; k++) {
      const names = new Set([heads[k], ...common]);
      out[i + k] = { ...out[i + k], near: { ...near, names, others: names, since: names } };
    }
    i = end - 1;
  }
  return out;
}
