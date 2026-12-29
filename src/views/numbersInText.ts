import type { DataAnalysisResult } from "../types/dataAnalysis";
import { formatNumber } from "./analysisReport";
import { cutAround } from "./planText";
import { besideP, intervalIn, intervalsOf, isInterval, orderIn, saidIn, type Claim, type Tie } from "./numberClaims";
import { equationsIn, isLevel, isNumber, QUOTED, sameDf, type Equation, type Statistic } from "./equations";
import { cellsOf, levelsOf, placesOf, type Place } from "./numberPlaces";
import { findingsOf } from "./findings";
import type { AnalysisItem } from "./outputs";
import { scaleOf } from "./scaleName";
import { comparedIn, formsOf, isDividing, isFiller, isFormOf, isGroupedBy, isKind, isLeading, isLonger, isLoose, isOfGroups, isReportWord, lettersIn, markOf, PHRASES, wordsOfName } from "./reportWords";
import { isCited, spelled, type Said } from "./thesisSentences";

/**
 * Ties the numbers in the sentences of a thesis to the variables that the sentence speaks of. A number fits only when
 * the saved results have it for those variables. A right number beside the name of another variable is a fault, and a
 * sentence that leaves open whose number it gives is one that could not be checked.
 */

/** Numbers of a sentence that fit, each with every place of the results that it can come from. */
export interface NumberFit {
  said: Said;
  numbers: { statistic: Statistic; text: string; places: Place[] }[];
}
export interface Checked {
  remarks: NumberRemark[];
  fits: NumberFit[];
}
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
    /** The number itself is right, and the sentence says this of it. */
    claim?: Claim;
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
  /** The letter at its end, which stands alone in "groups A, B and C". */
  mark: string;
  /** The words of the column that this is an answer of, and its id. */
  column: string[][];
  of: string[];
}
/** Names that a letter tells apart, which stands with one of their words: "Vitamin C intake" and "Vitamin D intake", "T cells" and "B cells". */
interface Family {
  /** The word that the letter stands with, in its forms. */
  anchor: string[];
  isBefore: boolean;
  letters: Set<string>;
}
/** The word and its letter as one word. */
const joined = (anchor: string[], letter: string) => `\u00b7${anchor[anchor.length - 1]}\u00b7${letter}`;
const isJoined = (t: Token) => t.text.startsWith("\u00b7");
/** The columns behind the numbers. "Mean trust" and "Trust" are one. */
export class Names {
  readonly known: Known[];
  readonly families: Family[] = [];
  private readonly ids = new Map<string, string>();
  /** `answers`: an answer, such as "First", and its column. */
  constructor(names: string[], answers: [answer: string, column: string][] = []) {
    const all = new Map<string, Known>();
    const spellings = [...new Set([...names, ...answers.flat()])].map(tokensOf);
    for (const name of new Set(names)) {
      const [words, mark] = [this.wordsOf(name, spellings), markOf(tokensOf(name))];
      const id = words.map((w) => w[0]).join(" ");
      this.ids.set(name, id);
      if (words.length > 0 && !all.has(id)) all.set(id, { id, name, words, loose: isLoose(words), mark, column: [], of: [] });
    }
    for (const [answer, column] of answers) {
      all.get(this.id(answer))?.column.push(...wordsOfName(tokensOf(column)));
      all.get(this.id(answer))?.of.push(this.id(column));
    }
    // The longest first: "satisfaction with work" is not "work".
    this.known = [...all.values()].sort((a, b) => b.words.length - a.words.length);
  }
  /** The words of a name; a letter in it is one word with the word that it stands with. */
  private wordsOf(name: string, spellings: string[][]): string[][] {
    const tokens = tokensOf(name);
    const words = wordsOfName(tokens);
    for (const { at, anchor, letter } of lettersIn(spelled(name), tokens)) {
      const hasTwin = spellings.some((o) => o.length === tokens.length && o[at] !== letter && /^\p{L}$/u.test(o[at]) && o.every((w, i) => i === at || w === tokens[i]));
      // "I feel tired", "having a job".
      if (!hasTwin && /^[aiا]$/.test(letter)) continue;
      const [own] = wordsOfName([tokens[anchor]]);
      const place = words.findIndex((w) => w[0] === own[0]);
      if (place < 0) continue;
      const family = this.families.find((f) => f.isBefore === at < anchor && f.anchor.at(-1) === own.at(-1));
      if (family) family.letters.add(letter);
      else this.families.push({ anchor: own, isBefore: at < anchor, letters: new Set([letter]) });
      // Without its letter the word tells the name only where no other name differs in it.
      words[place] = [joined(own, letter), ...(hasTwin ? [] : own)];
    }
    return words;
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
  /** It only says what its neighbour is an answer of: "the faculty of arts". */
  isColumn?: boolean;
  /** An answer of a column, such as "Male". */
  isAnswer?: boolean;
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
const NO_NAME = /^(?:و?\d.*|و?.|h\d+[a-z]?|\p{L}{1,2}[2²])$/u;
const LONE = /^(?:([bceg-loqsu-z])|و?([\u0600-\u06ff]))$/;
/** Behind the letter of a statistic: "the B for trust". */
const OF_A_LETTER = /^\s(?:for|of|values?|weights?|coefficients?)\b/;
/** What follows "a" when it is no letter of a name: "a mean", and not "A had". */
const ARTICLE = /^\s(?!(?:and|or|than|had|has|have|was|were|is|are|did|does|not|also|only|alone|both|with|in|at|on|to|of|for|from|by|as|but|while|whereas|because|before|after|the|its|who|which|that|versus|vs|will|would|can|could|may|might|scored?|scores|show(?:ed|s)?|report(?:ed|s)?|reached|reaches|got|came|comes|gave|gives|led|leads|lay|stood|differed|differs|performed|performs|predict(?:ed|s)?|affect(?:ed|s)?|explain(?:ed|s)?|correlate[ds]|improved|improves|increased|increases|raised|raises|reduced|reduces|compared|obtained|received|remained|rated|achieved|helped|worked|mattered|matters|depended|outperformed|proved|appeared|turned|respectively)\b)\p{L}/u;
/** "The rating of version A" for "Version A rating". */
const OF = /^\s(?:(?:of|for|in|on|to|with|the|من|في)\s)*$/;
/** "The first year achieved a mean of 3.24" says nothing of achievement. */
const REACHED = /^(?:achieved|attained|obtained)\s(?:an?|the)\s(?:\p{L}+\s)?(?:means?|averages?|scores?|values?)\b/u;
/** Words may stand between those of a name: "satisfaction with the site". */
const BETWEEN = 3;
/** Before a name that is written in part. After any other word it may be another column: "structural support". */
const MAY_PRECEDE = /^(?:the|a|an|this|that|of|in|on|for|to|from|with|by|and|or|but|than|between|both|as|when|if|while|whereas|where|only|also|not|their|its|his|her|our|more|less|high|higher|low|lower|mean|average|total|overall|predicts?|predicted|affects?|affected|explained|influenced?|increased|reduced|is|was|were|\d.*|[\u0600-\u06ff].*)$/;
/** How far after a name "of customers" may stand. */
const AFTER = 4;

/** The letter that a word is, also behind "and" in Arabic. */
const letterOf = (t: Token | undefined) => (t ? (/^و?(\p{L})$/u.exec(t.text)?.[1] ?? "") : "");
/** A letter by itself that can be a name: "followed by B, and A (M = 3.24)", but not "a mean" and not the d or the p of a statistic. */
const isLone = (t: Token, text: string) => LONE.test(t.text) || (/^[a-z]$/.test(t.text) && /^\s\(/.test(text.slice(t.to)) && /(?:\b(?:and|by|than|from|for|in|or)\s|,\s)$/.test(text.slice(0, t.from)));
/** Makes one word of "vitamin" and "C", and one of each letter in "vitamins C and D" and "T and B cells". */
function withLetters(tokens: Token[], text: string, { families, known }: Names): Token[] {
  const out = [...tokens];
  for (const { anchor, isBefore, letters } of families) {
    let isThere = false;
    const wordOf = (letter: Token, word?: Token): Token => {
      const own = joined(anchor, letterOf(letter));
      isThere = true;
      return { from: Math.min(letter.from, word?.from ?? letter.from), to: Math.max(letter.to, word?.to ?? 0), text: own, forms: [own] };
    };
    const gap = (a: Token, b: Token) => text.slice(a.to, b.from);
    for (let i = 0; i < out.length; i++) {
      if (!anchor.some((w) => out[i].forms.includes(w))) continue;
      const step = isBefore ? -1 : 1;
      const isNext = (from: number, to: number) => out[to] !== undefined && letterOf(out[to]) !== "" && /^(?:[_-]\s?|\s?(?:[,،/&("“«]\s?)?)$/.test(gap(...((step > 0 ? [out[from], out[to]] : [out[to], out[from]]) as [Token, Token])));
      const own: number[] = [];
      for (let at = i; isNext(at, at + step); ) {
        own.push((at += step));
        // "Vitamins C and D".
        if (/^(?:and|or|و)$/.test(out[at + step]?.text ?? "") && letterOf(out[at + 2 * step]) && isNext(at + step, at + 2 * step)) at += step;
      }
      // "In this group a mean of 3.2 was found", "a learning effect", but "product A quality".
      const isOfName = (t: Token | undefined) => t !== undefined && known.some((k) => k.words.some((w) => w.includes(joined(anchor, "a"))) && k.words.some((w) => w.some((x) => t.forms.includes(x))));
      const last = own[own.length - 1];
      if (last !== undefined && letterOf(out[last]) === "a" && (!letters.has("a") || (isBefore ? out[last - 1]?.text !== "the" && last > 0 : ARTICLE.test(text.slice(out[last].to)) && !isOfName(out[last + 1])))) own.pop();
      const [first] = own;
      if (first === undefined) continue;
      const word = out[i];
      for (const at of own) out[at] = wordOf(out[at], at === first ? word : undefined);
      out.splice(i, 1);
      if (!isBefore) i--;
    }
    // "Vitamin C had an effect, D had none."
    if (isThere) out.forEach((t, i) => isLone(t, text) && letters.has(letterOf(t)) && !OF_A_LETTER.test(text.slice(t.to)) && (out[i] = wordOf(t)));
  }
  return out;
}

export function readNames(read: string, equations: { from: number; to: number }[], names: Names): ReadNames {
  const bare = equations.reduce((t, e) => t.slice(0, e.from) + blank(t.slice(e.from, e.to)) + t.slice(e.to), read).replace(PHRASES, blank);
  const tokens = withLetters([...bare.matchAll(TOKEN)].map((m): Token => ({ from: m.index, to: m.index + m[0].length, text: m[0], forms: formsOf(m[0]) })), bare, names);
  const isWord = (t: Token, word: string[]) => word.some((w) => t.forms.includes(w));
  const taken = new Set<Token>();
  /** Between quotes even an ordinary word is a name, unless a known name stands there with it. */
  const isAlone = (t: Token) => quotes.some((q) => inside(t, [q.from, q.to]) && !mentions.some((m) => inside(m, [q.from, q.to])));
  const mentions: Mention[] = [];
  const strange: Token[] = [];
  const columnWords = new Set<Token>();
  const quotes = [...bare.matchAll(QUOTED)].map((m) => ({ from: m.index, to: m.index + m[0].length }));
  const isQuoted = (from: number, to: number) => quotes.some((q) => inside({ from, to }, [q.from, q.to]));
  const gap = (a: Token, b: Token) => bare.slice(a.to, b.from);
  /** "Vitamin C", "groups A, B and C", "the A group". A letter that no known name has is another group. */
  const findMarked = (k: Known) => {
    const stem = k.words.slice(0, -1);
    const isOfStem = (t: Token, word: string[]) => isWord(t, word) || word.includes(t.text.replace(/^(?:[وفبكل]?ال|لل)?(?=\p{L}{3})/u, "").replace(/ت(?:ين|ان)$/, "ه"));
    const freeLetter = (t: Token | undefined) => (t && !taken.has(t) ? letterOf(t) : "");
    tokens.forEach((first, i) => {
      if (taken.has(first) || !isOfStem(first, stem[0])) return;
      const own = [first];
      let at = i + 1;
      for (const word of stem.slice(1)) {
        while (tokens[at] && isFiller(tokens[at].text)) at++;
        if (!tokens[at] || taken.has(tokens[at]) || !isOfStem(tokens[at], word)) return;
        own.push(tokens[at++]);
      }
      const letters: Token[] = [];
      const isNext = (a: Token, b: Token | undefined) => b !== undefined && /^(?:[_-]|\s?(?:[,،/&("“«]\s?)?)$/.test(gap(a, b));
      for (let last = own[own.length - 1]; isNext(last, tokens[at]) && freeLetter(tokens[at]); ) {
        letters.push((last = tokens[at++]));
        if (/^(?:and|or|و)$/.test(tokens[at]?.text ?? "") && freeLetter(tokens[at + 1])) last = tokens[at++];
      }
      const before = tokens[i - 1];
      if (letters.length === 0 && stem.length === 1 && freeLetter(before) && /^[\s-]$/.test(gap(before, first)) && (before.text !== "a" || tokens[i - 2]?.text === "the")) letters.push(before);
      // "In this group a mean of 3.2 was found", "in group C a mean".
      const last = letters[letters.length - 1];
      if (last?.text === "a" && last !== before && ARTICLE.test(bare.slice(last.to))) {
        letters.pop();
        if (letters.length === 0) return void (strange.includes(first) || strange.push(first));
      }
      if (letters.length === 0) return;
      for (const t of own) taken.add(t);
      for (const t of letters) {
        const known = names.known.find((o) => o.mark === freeLetter(t) && o.words.length === k.words.length && stem.every((w, n) => w[0] === o.words[n][0]));
        if (known) mentions.push({ id: known.id, from: t === letters[0] ? Math.min(first.from, t.from) : t.from, to: Math.max(t.to, t === before ? first.to : 0), strength: "full" });
        else strange.push(t);
        taken.add(t);
      }
    });
  };
  /** Names whose words stand together come before those with other words between them. */
  const find = (k: Known, together: boolean) =>
    tokens.forEach((first, i) => {
      if (taken.has(first) || !k.words.some((w) => isWord(first, w))) return;
      const stretch = tokens.slice(i, i + k.words.length + BETWEEN).filter((t) => !taken.has(t));
      const near = together ? stretch.filter((t, n) => stretch.slice(0, n).every((x) => isFiller(x.text) || k.words.some((w) => isWord(x, w))) && !(n > 0 && isWord(t, k.words[0]) && !(isJoined(t) && OF.test(bare.slice(first.to, t.from))))) : stretch;
      const own: Token[] = [];
      for (const w of k.words) {
        const t = near.find((x) => !own.includes(x) && isWord(x, w));
        if (t) own.push(t);
      }
      if (own.length < k.words.length || !own.includes(first)) return;
      const [from, to] = [first.from, Math.max(...own.map((t) => t.to))];
      // "First" may mean anything, and "the first year" is an answer about the year.
      const [before, after] = [tokens[i - 1], tokens.find((t) => t.from >= to)];
      const isColumn = (t: Token | undefined) => t !== undefined && k.column.some((w) => isWord(t, w));
      // "The first, second and third year": the word stands beside the last of them, and in Arabic beside the first one.
      const inList = names.known.filter((o) => o.loose && o.column.join() === k.column.join());
      const isListed = (t: Token | undefined): boolean => t !== undefined && (/^(?:and|or|the)$/.test(t.text) || inList.some((o) => o.words.some((w) => isWord(t, w))));
      const pastList = (step: 1 | -1) => {
        let at = tokens.indexOf(step > 0 ? own[own.length - 1] : first) + step;
        while (isListed(tokens[at])) at += step;
        return tokens[at];
      };
      const beside = k.loose ? ([before, after].find((t) => t && isColumn(t) && !taken.has(t) && /^[\s-]$/.test(bare.slice(...(t === before ? [t.to, from] : [to, t.from])))) ?? [pastList(1), pastList(-1)].find((t) => isColumn(t) && !/[.;؛:()]/.test(bare.slice(Math.min(t.to, to), Math.max(t.from, from))))) : undefined;
      if (beside) columnWords.add(beside);
      const isBeside = beside && (beside === before || beside === after);
      const loose = k.loose && !beside && !isQuoted(from, to);
      if (!loose) for (const t of own) taken.add(t);
      if (!loose || together) mentions.push({ id: k.id, from: isBeside ? Math.min(from, beside.from) : from, to: isBeside ? Math.max(to, beside.to) : to, strength: loose ? "loose" : "full" });
    });
  for (const k of names.known) if (k.mark) findMarked(k);
  for (const together of [true, false]) for (const k of names.known) if (!k.mark) find(k, together);
  for (const t of columnWords) taken.add(t);
  const isWordOfReport = (t: Token) => isReportWord(t.text) && !isAlone(t) && !isGroupedBy(bare.slice(0, t.from), t.text);
  // "Group A had …, while C had …": beside another letter of its kind it is a name, but "d" and "p" may be those of a statistic.
  const isBeside = (k: Known) => mentions.some((m) => m.strength === "full" && names.known.some((o) => o !== k && o.id === m.id && (k.mark ? o.mark && o.words.length === k.words.length && k.words.slice(0, -1).every((w, n) => w[0] === o.words[n][0]) : o.of.some((c) => k.of.includes(c)))));
  for (const t of tokens.filter((x) => !taken.has(x))) {
    const letter = isLone(t, bare) ? letterOf(t) : "";
    const of = letter ? names.known.filter((k) => (k.mark || (k.words.length === 1 && k.words[0][0])) === letter && isBeside(k)) : [];
    if (of.length !== 1) continue;
    taken.add(t);
    mentions.push({ id: of[0].id, from: t.from, to: t.to, strength: "full" });
  }
  const free = tokens.filter((t) => !taken.has(t) && !NO_NAME.test(t.text) && !isWordOfReport(t) && !REACHED.test(bare.slice(t.from)));
  // "Most people were committed" speaks of commitment, and of no known name when two have that word.
  const formed = new Map(free.map((t) => [t, names.known.filter((k) => k.words.some((w) => w.some((x) => isFormOf(t.text, x))))]));
  for (const [t, of] of formed) {
    if (of.length === 1) mentions.push({ id: of[0].id, from: t.from, to: t.to, strength: "part" });
    else if (of.length > 1) strange.push(t);
  }
  // "Group A" for "Group A students".
  for (const t of free.filter(isJoined)) {
    const of = names.known.filter((k) => k.words.some((w) => isWord(t, w)));
    if (of.length !== 1 || !of[0].words.every((w) => isWord(t, w) || isKind(w[0]))) continue;
    formed.set(t, of);
    mentions.push({ id: of[0].id, from: t.from, to: t.to, strength: "full" });
  }
  const left = free.filter((t) => formed.get(t)!.length === 0);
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
  // "Male students", "third-year students": the answer beside them says which people are meant.
  const answers = new Set(names.known.filter((k) => k.column.length > 0).map((k) => k.id));
  const isOfAnswer = (t: Token) => mentions.some((m) => m.strength === "full" && answers.has(m.id) && /^[\s-]*$/.test(withoutKinds(bare.slice(Math.min(m.to, t.to), Math.max(m.from, t.from)))));
  mentions.sort((a, b) => a.from - b.from);
  const isAnswerOf = (answer: Mention | undefined, m: Mention) => answer !== undefined && names.known.some((k) => k.id === answer.id && k.of.includes(m.id));
  for (const m of mentions) m.isAnswer = answers.has(m.id);
  mentions.forEach((m, i) => (m.isColumn = [mentions[i - 1], mentions[i + 1]].some((o) => isAnswerOf(o, m) && !withoutKinds(bare.slice(Math.min(o.to, m.to), Math.max(o.from, m.from))).trim())));
  return { mentions, strange, dividing: [...tokens.filter((t) => !taken.has(t) && isDividing(t.text) && !isOfAnswer(t)), ...compared] };
}

/* What stands beside a number */

/** A new statement begins, so the names before it belong to another one. */
const TURN = /[;؛:]|(?<!\p{L})(?:but|while|whereas|although|though|however(?!,)|which|who|where|that(?! of)|whose|و?لكن|و?بينما|في حين|و?اما|غير ان|الا ان|حيث|اذ|مما|[وفب]?ان)(?!\p{L})|[,،]\s*(?:and\s|و(?=\p{L}))/gu;
/** Named to compare with or to hold constant: "unlike trust", "than trust", "with trust held constant". */
const ASIDE = /(?<!\p{L})(?:unlike|other than|aside from|(?<=^\s?|[,;:]\s?)(?:(?:even )?without|even with|leaving|(?:as )?against|beside|next to|by comparison with|contrary to|in relation to|relative to|independently of|over and above|taking|with(?= [^,،;(]{1,60} (?:in the model|left out|out of the way|removed)(?!\p{L})))|(?:at|for|with) (?:an? |the )?(?:low|high|average|mean|medium|middle|moderate)(?:er)?(?: (?:levels?|values?|scores?))? (?:of|on|in)|than|(?:when|if)(?! [^,،;()]{1,60} (?:goes up|go up|increases?|rises?|grows?|is (?:one|a|1) (?:point|unit) higher)\b)|once|beyond|given|besides|(?:together|along) with|in addition to|with(?= the same | [^,،;(]{1,80} (?:held|kept) )|(?:when |as )?compared (?:with|to)|in (?:contrast|comparison) (?:to|with)|controll(?:ing|ed) for|adjust(?:ing|ed) for|allowing for|holding|over the groups of|regardless of|rather than|instead of|except(?: for)?|apart from|and not|but not|not(?= (?:for|by|with|of|the)\b)|عبر مجموعات|و?عندما|و?اذا|و?عند تساوي|(?:اعلي|اقل|اكبر|اصغر|اقوي|اضعف) منها? (?=عند|لدي|في|بين)|و?بخلاف|و?علي (?:عكس|خلاف)|و?خلافا ل|(?<=^\s?|[،؛:]\s?)(?:(?:و?من |و?ب)?دون|سوي|اكثر من|اضافه الي|بعيدا عن|غير(?= ال))|(?:و?علي )?(?:ال)?رغم(?: من)?|[وب]?(?:ال)?مقارنه (?:ب|مع)|مقابل|(?:مع|بعد|عند|و)?\s?تثبيت|(?:مع|بعد|عند)\s?ضبط|بعد استبعاد|باستثناء|عدا|بدلا من|وليس|مع مراعاه|الي جانب|بالاضافه الي|فضلا عن|(?:ب|في )وجود)/gu;
/** Of these, the ones that say whose a number is not: "compared with trust, its effect was large, B = 0.48". */
const EXCLUDES = /^(?:unlike|other|aside|apart|even |without|leaving|(?:as )?against|beside|next|by comparison|contrary|relative|independently|over and|taking|beyond|besides|in |(?:when |as )?compared|rather|instead|except|controll|adjust|allowing|than|و?بخلاف|و?علي|و?خلافا|(?:و?من |و?ب)?دون|سوي|اكثر|اضافه|بعيدا|غير|[وب]?(?:ال)?مقارنه|بعد استبعاد|(?:مع|بعد|عند|و)?\s?(?:تثبيت|ضبط)|باستثناء|عدا|بدلا|فضلا|الي جانب|بالاضافه)|\b(?:held|kept) constant\b|\b(?:controlled|in the model|left out|out of the way|removed)\b/u;
/** "Compared with workload, which had B = 0.14, …": the number goes on with the name that is compared with. */
const GOES_ON = /^["”»]?\s?[,،(]?\s?(?:(?:which|who|whose|whom|where|with|(?:and|at) (?:its|their|an?)|و?(?:التي|الذي|الذين|اللاتي|حيث))(?!\p{L})|وم(?:عامل|توسط))/u;
/** "Workload aside, …" */
const SET_ASIDE = /^["”»]?\s(?:aside|apart|excepted|excluded)(?!\p{L})/u;
/** The same at the start of a sentence: "Although workload was expected to matter most, trust …" */
const ASIDE_FIRST = /^\s?(?:although|though|even though|while|whereas)(?!\p{L})/u;
/** What follows a number and says whose it is: "r = .51 between trust and commitment", "ب = 0.48 للثقة". */
export const TAIL = /^[\s)\]"”»]*(?:(?:(?:that|those)\s)?(?:for|of|in|between|among|with|on|by)\s|(?:من|بين|في|لدي|عند|مع)\s|ل(?!ا\s|م\s|ن\s|كن|ان|ذلك|ذا|يس))/u;
/** Names between brackets, or after a word that ties a number to them: "B = .48 (trust)", "B = .48 is the coefficient of trust", "B = .48 → trust". */
const IN_BRACKETS = /^\s?[([]([^()[\]\d=<>]{1,90})[)\]]/;
const TIES = /^[\s)\]]*(?:→|->|⇒|⟶|(?:is|was|are|were)\s(?:(?:the|an?)\s(?:\p{L}+\s){1,3}|(?:found|seen|reported|obtained|observed|recorded)\s)(?:of|for|between)\s|(?:belong|refer|appl(?:y|ie))s?\sto\s|stands?\sfor\s|(?:و?هو|و?هي|[يت]?مثل)\s(?:قيمه\s)?(?:معامل|متوسط|ارتباط|اثر|تاثير)\s|[يت]خص\s|[يت]عود\s(?:الي\s|ل))/u;
/** What may stand between a number and the name that it is told for: "0.5 points higher than the", ", the coefficient of", ") for the". */
const LINK = new RegExp(
  `^(?:\\s?(?:(?:scale )?(?:points?|units?)\\s|(?:نقطه|نقاط|درجه|درجات)\\s)?(?:higher|lower|more|less|above|below|greater|ahead|better|worse|larger|smaller|اعلي|اقل|اكثر|اكبر|اصغر)\\s(?:(?:than|of|من)\\s)?` +
    `|[\\s)\\]"”»,،;؛(]*(?:(?:→|->|⇒|⟶|–|-)\\s?)?(?:(?:respectively|(?:علي ال|بال)(?:توالي|ترتيب))[,،]?\\s)?(?:(?:is|was|are|were)\\s)?(?:(?:for|of|with|from|to|in|between|among|at|on|(?:ل|لدي |في |من |بين )?كل من|من|بين|لدي|عند|مع|في)\\s)?)` +
    `(?:(?:the|that|those|a|an|their|its)\\s)*(?:(?:people|persons|participants|respondents|students|residents|employees|teachers|of|between)\\s(?:(?:with|in|from|of|between)\\s)?(?:(?:the|a|an)\\s)?)?(?:(?:coefficient|value|mean|average|score|effect|correlation|result|slope|estimate)s?\\s(?:of|for|with|in|between)\\s|و?ه[وي]\\s|(?:معامل|قيمه|متوسط|ارتباط|اثر|تاثير|(?:ال)?(?:مجموعه|فئه|سنه))\\s)*(?:the\\s)?["“«]?$`,
  "u",
);
const COMPARES = /^\s?(?:(?:scale )?(?:points?|units?)\s|(?:نقطه|نقاط|درجه|درجات)\s)?(?:higher|lower|more|less|above|below|greater|better|worse|larger|smaller|اعلي|اقل|اكثر|اكبر|اصغر)\s(?:than|the|من)\s/;
/** Between the names of a list, and after the last one. */
const NEXT_NAME = /^["”»-]?(?:\s?[,،]\s?(?:and\s|و\s?)?|\s(?:and|&|to|on)\s|\sو)(?:for\s)?(?:(?:the|a|an)\s)?(?:(?:ال)?(?:مجموعه|فئه|سنه)\s)?["“«]?$/u;
const ENDS = /^["”»\s-]*(?:[\s-](?:groups?|ones?|years?|people|participants|students?|respectively|in that order|(?:علي ال|بال)(?:توالي|ترتيب))(?!\p{L}))*\s?(?:$|[,،;؛.|)\]]|(?:and|but|while|whereas)\s|و(?=\p{L}))/u;
/** Without what stands in brackets, and without the words that only say what a name is a name of: "women (n = 66) and the group of men". */
const withoutKinds = (text: string) => text.replace(/\s?\([^()]*\)|[,،;]?\s?(?:n|ن)\s?=\s?\d+|(?<![\d.])\d+(?!\.?\d)/g, "").replace(TOKEN, (w) => (w === "and" || /\d/.test(w) || !isKind(w) ? w : /^و./.test(w) ? "و" : ""));
const LINKED = /^[\s)\]"”»,،;؛:(-]*(?:(?:is|was|are|were|belongs?|refers?|appl(?:y|ies))\s*)?(?:(?:found|seen|observed|reported|obtained|recorded|measured|calculated)\s*)?(?:case\s*)?["“«]?$/;
const LISTED = /^["”»\s-]*(?:[,،]\s*(?:and|و)?|and|&|و)["“«\s-]*$/u;
/** The names that stand behind a number and are told for it: "M = 3.24, bachelor", "3.24, 3.32 and 3.82 for the first, second and third year". */
function behindOf(read: string, from: number, to: number, pointed: Mention[]): Mention[] {
  const later = pointed.filter((m) => !m.isColumn && inside(m, [from, to]));
  const link = later.length > 0 ? read.slice(from, later[0].from) : "";
  if (later.length === 0 || !(LINK.test(link) || LINKED.test(withoutKinds(link)))) return [];
  let count = 1;
  for (; count < later.length; count++) {
    const { from: at } = later[count];
    // In Arabic the "and" is a part of the next word.
    const between = read.slice(later[count - 1].to, read[at] === "و" ? at + 1 : at);
    if (!NEXT_NAME.test(between) && !LISTED.test(withoutKinds(between))) break;
  }
  const rest = read.slice(later[count - 1].to);
  return ENDS.test(rest) || ENDS.test(withoutKinds(rest)) ? later.slice(0, count) : [];
}
const TIED = /^\s(?:with|who had|having|whose)\s(?!.*coefficient)[^,;]{0,40}$/;
/** After a name that only stands in the same model, or acts on a number that was told of before: "workload did not change the effect". */
const IN_PASSING =
  /\b(?:controls?|controlled|covariates?|constant|mediat(?:or|ed?s?)|moderat(?:or|ed?s?)|second factor|removed|taken (?:into|out)|partialled|(?:in|part of) the (?:same )?(?:model|equation|regression|analysis))\b|\bthe (?:effects?|results?|coefficient|difference|relation|relationship|correlation|association|slope|findings?|picture|estimate)\b|ضابط|مصاحب|ثابت|وسيط|معدل|(?:في|ضمن) (?:ال)?(?:نموذج|معادله|تحليل)|(?<!\p{L})ال(?:نتيجه|نتائج|اثر|تاثير|معامل|فرق|فروق|علاقه|ارتباط)(?!\p{L})/u;
const OPENING = /[,،;؛:.(]/;
/** "r = .45 shows that trust and commitment go together; r = .23 …": here the names belong to the number before. */
const THAT = /^\s?(?:that|[وف]?ان)(?!\p{L})/u;

/** Sentences about the assumptions of a test. */
export const ASSUMPTION = /\blevene|homogen|\bnormality|normally distributed|shapiro|kolmogorov|تجانس|اعتدال|التوزيع الطبيعي|ليفين|شابيرو/;
const ONE_SIDED = /one[- ](?:tailed|sided)|طرف واحد|ذيل واحد/;
const RANKS = /spearman|kendall|سبيرمان|كندال/;
const PEARSON = /pearson|بيرسون/;
const REVERSED = /negativ|invers|reduc|decreas|lower|less|declin|weaken|\bf[ae]ll|سالب|سلبي|عكسي|خفض|نخفاض|تقل|يقل|قلل|تراجع|اقل/;
export const KINDS: [NonNullable<Place["kind"]>, RegExp][] = [
  ["indirect", /\bindirect|\bmediat|\bvia\b|\bthrough\b|غير (?:ال)?مباشر|وساط|(?<!\p{L})[وف]?[تي]?توسطت?(?!\p{L})|(?<!\p{L})(?:ال)?وسيط|(?<!\p{L})عبر(?!\p{L})|من خلال/u],
  ["total", /\btotal (?:effect|relation)|(?:ال)?(?:اثر|تاثير|علاقه) (?:ال)?كلي/],
  ["direct", /\bdirect|(?<!غير (?:ال)?)مباشر/],
];

/** After these the sentence speaks of the name before, and no longer of its first one. */
const RELATIVE = /(?<!\p{L})(?:which|who|whom|whose|that|التي|الذي|الذين)(?!\p{L})/u;
/** What stands directly before the name of the column that is acted upon: "an effect on", "predicted". */
const ACTS_ON = /(?:\b(?:effects?|impacts?|influences?)\b(?:[^.;,]|\.(?=\d)){0,60}\b(?:on|upon)|\b(?:predict|explain|affect|influence)(?:s|d|ed)?|(?:اثر|تاثير|[يت]ؤثر)(?:ا|ات|ت|ه|ها)?(?!\p{L})(?:[^.;,،]|\.(?=\d)){0,60}\s(?:في|علي)|\p{L}["”»]?\s(?:→|->))\s(?:(?:the|both|their)\s)?["“«]?$/u;
/** The same for "the years differed, F = 5.89, in" and "the path from trust (B = 0.48) to". */
const DIFFER_IN = /(?:\bpath(?:\s[^.;,،]{0,60})?\sto|(?<!\p{L})(?:ال)?مسار(?:\s[^.;,،]{0,60})?\sالي)\s["“«]?$|\bdiffer(?:s|ed|ences?)?\b[^.;,،]{0,60}\sin\s(?:(?:the|both|their)\s)?["“«]?$/u;
/** "An effect on the mean satisfaction score", "on the level of trust". */
const LEAD_IN = /(?<=\s)(?:(?:the|both|their|its|mean|average|total|overall|(?:levels?|scores?|means?|averages?|degrees?) (?:of|on|in)|متوسط|درجه|درجات|مستوي)\s)+$/u;
/** Here either of the two names may be the one that is acted upon. */
const RELATED_TO = /(?:\b(?:relat|link|associat|connect|correlat)(?:ed|es?|ion|ionship)?\b(?:\s\p{L}+){0,2}\s(?:to|with))\s(?:(?:the|both|their)\s)?["“«]?$/u;
/** "It had an effect on trust, F = 5.89, not on workload." */
const DENIED_FOR = /(?:\bn(?:ot|or)\s(?:on|in|for|to)|(?:و?لا|و?ليس)\s(?:في|علي))\s(?:the\s)?["“«]?$/u;
/** "One measure differed, F = 5.89, not trust." */
const RULED_OUT = /(?:\bn(?:ot|or)|(?<!\p{L})و?(?:لا|ليس|ليست))\s(?:(?:on|in|for|to|by|with|of|في|علي)\s)?(?:the\s)?["“«]?$/u;
/** What says that a name is that of an outcome, before it and behind it: "in the model for trust", "when trust was the dependent variable". */
const IN_ITS_MODEL = /(?:\b(?:models?|equations?|predictors?|determinants?|regressions?)\s(?:of|for)|\b(?:outcome|dependent variable)(?:\s(?:is|was)|:)?|\bregressed|(?<!\p{L})[وفب]?(?:ال)?(?:نموذج|معادله|منبئات)|المتغير التابع(?:\s?:|\sهو)?)\s(?:the\s)?["“«]?$/u;
const AS_OUTCOME = /^["”»]?\s(?:scores?\s)?(?:(?:is|was|as|being)\s(?:the\s|its\s|an?\s)?(?:(?:outcome|dependent|criterion)\b|tested\s(?:alone|separately|by itself))|\(?(?:the\s)?(?:outcome|dependent variable)\b|(?:itself )?(?:can be|is|was) (?:then )?(?:predicted|explained|regressed)\b|(?:is|was|are|were) (?:higher|lower|greater) (?:where|when|if|with)\b|(?:rises?|rose|increase[sd]?|grows?|grew|falls?|fell) with (?:it|this)\b|هو (?:ال)?متغير (?:ال)?تابع)/u;
/** "Trust rose with ease.", in the sentence before that with the number, and not in front of a colon. */
const RISES_WITH = /^["”»]?\s(?:(?:rises?|rose|increase[sd]?|grows?|grew|falls?|fell|decrease[sd]?)\swith|depend(?:s|ed)?\s(?:up)?on)\b.*[.!?]$/;
/** Before a name in such a sentence: "trust and workload explained part of commitment", "commitment was affected" in Arabic. */
const EXPLAINS = /(?:\bexplain(?:s|ed)?\s(?:[^\s.,;]+\s){0,2}(?:part|parts|some|much|most|share)\sof|(?<!\p{L})[يت]?تاثرت?|(?<!\p{L})(?:جزءا?|قدرا?|نسبه)\s(?:\p{L}+\s)?من)\s(?:the\s)?["“«]?$/u;
/** The same before a name that begins with "ب": "the predictors foretold commitment" in Arabic. */
const FORETELLS = /(?<!\p{L})[يت]?تنبات?\s\S[^.;؛]*\s$/u;
/** A label that says nothing else than what is acted upon: "Effects on trust:", "Trust (outcome)". */
const OF_A_LABEL = /(?<!\p{L})(?:(?:direct|total|significant)\s)?(?:effects?|paths?|influences?|impacts?)\s(?:on|to)(?!\p{L})|(?<!\p{L})(?:predictors?|models?|regressions?|results?)\s(?:of|for)(?!\p{L})|(?<!\p{L})(?:for|the|outcome|dependent variable|(?:ال)?(?:اثر|تاثير|اثار)(?: المباشر)?\s(?:في|علي)|نموذج|نتائج|المتغير التابع)(?!\p{L})|[^\p{L}]/gu;
/** And before that of a column between the two: "an indirect effect through trust". */
const THROUGH = /(?:\b(?:through|via|by way of|mediated (?:\p{L}+ly )?by|mediation\b[^.;]{0,80}\sby|mediating (?:role|effect) of|(?:path|route)\b[^.;,]{0,60}\sover)|(?<!\p{L})(?:عبر|من خلال|بواسطه|بوساطه|[وف]?[تي]?توسطت?|(?:ال)?دور (?:ال)?وسيط ل?))\s?(?:the\s)?["“«]?$/u;
/** "Workload mediated the relation between trust and commitment." */
const MEDIATES = /^["”»]?(?:\s\([^()]*\))?\s(?:(?:\p{L}+ly|also|did|does|not|only)\s){0,2}(?:mediate[sd]?\b|(?:(?:acts?|acted|serves?|served)\s)?as (?:an? |the )?mediator\b|(?:is|was) (?:an? |the )?(?:\p{L}+\s)?mediator\b|[تي]توسط|وسيط)/u;
/** "Trust → workload → commitment": the one in the middle. */
const BETWEEN_ARROWS = [/(?:→|->)\s?$/, /^\s?(?:→|->)/];
/** And before that of a column that acts on another one. */
const ACTED_ON_BY = /\b(?:(?:predicted|explained|affected|influenced|driven|determined|caused)\s(?:\p{L}+ly\s)?by|depend(?:s|ed)?\s(?:\p{L}+ly\s)?(?:up)?on|(?:rises?|rose|increase[sd]?|grows?|grew|falls?|fell|decrease[sd]?|declined?s?)\swith)\s(?:(?:the|both|their|higher|lower|more|less)\s)*["“«]?$/u;

export interface Near {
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
  /** Names behind the number that may be the ones that are meant, in their order: "M = 3.24, bachelor; M = 3.32, master". */
  behind: Set<string>;
  /** It is a difference to the name behind it: "0.5 points higher than the second year". */
  compares: boolean;
  /** After the names that follow the number come others. */
  more: boolean;
  /** Those that something acts on, and those that act, where the sentence says so. */
  onto: Set<string>;
  by: Set<string>;
  /** The columns that a sentence says are acted upon, before the number or behind it: "trust (B = 0.48) predicted commitment". */
  goal: Set<string>;
  /** Those that the number is not of, as the words before it say: "unlike trust, workload had B = 0.14". */
  excluded: Set<string>;
  /** Those that an effect goes through. */
  through: Set<string>;
  strange: boolean;
  /** The sentence has such a word, here or elsewhere. */
  unknown: boolean;
  /** All names are written out. */
  full: boolean;
  /** Another number stands beside it that is not read, such as that of "χ² = 5.3". */
  unread: boolean;
  /** The names only stand beside what is said: "when workload is low (B = 0.48)". */
  aside: boolean;
}

export const inside = (x: { from: number; to: number }, [from, to]: [number, number]) => x.from >= from && x.to <= to;
const idsOf = (mentions: Mention[]) => new Set(mentions.map((m) => m.id));

/** The stretches of a text that only compare. `from`: where it stands in its sentence. A group may be called "more than 10 years". */
function asidesIn(text: string, from: number, names: { from: number; to: number }[]): [number, number][] {
  const first = from === 0 ? ASIDE_FIRST.exec(text) : null;
  const found = [...text.matchAll(ASIDE)].filter((m) => !names.some((n) => n.from <= from + m.index && n.to > from + m.index));
  return [...(first ? [first] : []), ...found].map((m) => {
    const start = m.index + m[0].length;
    const end = text.slice(start).search(/[,،;؛(]/);
    return [from + m.index, end < 0 ? from + text.length : from + start + end];
  });
}

/** A number of a sentence; one without a letter or a word for it has no statistic. */
export type Told = Pick<Equation, "from" | "to"> & { statistic: Statistic | null };
export interface Group<T extends Told = Equation> {
  equations: T[];
  near: Near;
  /** What stands before its first number, back to the number before. */
  before: string;
}

type Span = [from: number, to: number];
/** Where the words after a number that say whose it is stand, up to the next number or the next statement; null without them. */
function tailOf(read: string, from: number, to: number, telling: { from: number; to: number }[]): Span | null {
  const after = read.slice(from, to);
  /** Where brackets with nothing but names end. */
  const bracketsAt = (at: number): number | null => {
    const between = IN_BRACKETS.exec(read.slice(at, to));
    const said = telling.filter((m) => between && inside(m, [at, at + between[0].length]));
    const rest = said.reduce((t, m) => t.slice(0, m.from - at) + blank(t.slice(m.from - at, m.to - at)) + t.slice(m.to - at), between?.[0] ?? "");
    return between && said.length > 0 && (rest.match(TOKEN) ?? []).every((w) => isFiller(w) || isOfGroups(w)) ? at + between[0].length : null;
  };
  const own = bracketsAt(from);
  if (own !== null) return [from, own];
  const open = after.replace(/^[\s)\]"”»]+/, blank);
  const asides = asidesIn(open, from, telling).map(([at]) => at - from);
  if (!(TAIL.test(after) || TIES.test(after)) || asides.some((at) => !open.slice(0, at).trim())) return null;
  const ends = [open.search(OPENING), ...[...open.matchAll(TURN)].map((m) => m.index), ...asides].filter((x) => x > 0);
  const end = from + Math.min(after.length, ...ends);
  // "In non-smokers (No)".
  const tail: Span = [from, bracketsAt(end) ?? end];
  return telling.some((m) => inside(m, tail)) ? tail : null;
}

/** "3.24, 3.32 and 3.82", ".453, against .232": the number without a letter is one more of the same kind. */
const IN_SERIES = /^(?:[,،]\s?(?:n|ن)\s?=\s?\d+)?\)?\s?(?:[,،]\s?(?:and\s|و\s?)?(?:against\s)?|(?:and|against)\s|(?:و|مقابل\s)\s?)\(?$/u;
const OF_SEVERAL = /\b(?:means|averages|scores|values|coefficients|correlations)\b|متوسطات|معاملات/;

/** An average describes a column, and is no part of a test. */
const isOfScale = ({ statistic }: Told) => statistic === "mean" || statistic === "sd" || statistic === "alpha";

/** Before a name behind a number that is not acted upon: "stronger than workload", "twice the effect of workload", "and workload". */
const NO_GOAL = /(?:(?:^|[\s,،(])(?:as|than|like|unlike|by|and|or|n?either|nor|not|with|over|above|before|after|without|beyond|versus|vs|if|when|because|من|مثل|مع|و|او|ام|بعد|قبل|عن|بدون|علي عكس|لان)|(?<!\b(?:predict|determin|caus|driv|antecedent|sourc|indicat|barrier|facilitat)\p{L}*)\sof)\s?["“«]?$|[,،(:]\s?["“«]?$/u;
const OF_EFFECT = new Set<Told["statistic"]>(["b", "beta", "t", "f", "eta"]);
/** After a name behind a number, up to the next number: it has that one. */
const ITS_NUMBER = /^["”»\s([,،:]*(?:(?:with|had|has|was|is|of|at|gave)\s)?$/;
/** "Unlike trust (B = 0.48), workload …": after brackets and a comma another statement begins. */
const NEW_CLAUSE = /^\s?[)\]]+\s?[,،](?!\sthe\s(?:higher|more|greater|stronger|lower|less|weaker)\s)/;
const SO = /(?<!\p{L})(?:so|thus|hence|therefore|because|since|لذلك|لذا|لان)(?!\p{L})/u;
const OF_BOTH = /(?:\bbetween|(?<!\p{L})بين)\s(?:the\s)?["“«]?$/u;
const AND = /^[\s)\]]*(?:and\s(?:the\s)?|و)["“«]?$/u;
const ENDS_THERE = /^["”»]?\s?(?:[.,;)]|$)/;
/** Words that say nothing of what a name behind them is: "B = 0.48 for trust", "is that of trust". */
const IDLE = /^(?:the|an?|of|in|for|to|on|at|with|by|and|is|was|are|were|that|this|those|respectively|variable|factor|group|في|علي|ال|ل|هو|هي|كان|كانت|لكل|من|لمتغير|متغير|لبعد|بعد|لمحور|محور|ومتغير|وبعد|ومحور|معامل|ومعامل)$/;
/** Words between two names that have one verb: "trust (B = 0.48), but not workload (B = 0.14), predicted commitment". */
const JOINS = /^(?:and|or|nor|n?either|both|but|not|only|also|as|well|the|then|و|او|ولا|لا|وليس|لكن|بل|كذلك|ايضا)$/;
/** What the names beside a number act on, by what the sentence says. `upTo`: what stands before a name, without the numbers. */
function goalsIn(read: string, equations: Told[], blocks: { equations: Told[]; to: number }[], pointed: Mention[], telling: { from: number; to: number }[]) {
  /** The sentence without its numbers and what encloses them, each letter where it was. */
  const plain = equations.reduce((t, e) => t.slice(0, e.from) + "\ue000".repeat(e.to - e.from) + t.slice(e.to), read).replace(/[\s,،([]*\ue000[\ue000\s,،)\]]*/g, blank);
  const upTo = (m: Mention) => plain.slice(0, m.from).replace(/\s+/g, " ").replace(LEAD_IN, "");
  const isGoal = (m: Mention) => !m.isAnswer && (ACTS_ON.test(upTo(m)) || DIFFER_IN.test(upTo(m)) || RELATED_TO.test(upTo(m)));
  const wordsIn = (from: number, to: number): string[] => plain.slice(from, to).match(TOKEN) ?? [];
  const isArabic = (m: Mention) => /[\u0600-\u06ff]/.test(read[m.from]);
  /** Whether a name behind a number is that of what its verb is about, by whichever verb: "trust (B = 0.48) strengthened commitment". Not one that has a number of its own. */
  const isObject = (m: Mention, from: number, to: number) => {
    const words = wordsIn(from, m.from);
    return !m.isAnswer && read[m.from] !== "و" && !NO_GOAL.test(upTo(m)) && !(to < read.length && ITS_NUMBER.test(read.slice(m.to, to))) && (words.length === 0 ? isArabic(m) : words.some((w) => !IDLE.test(w)));
  };
  /** The names of a list that begins with this one. */
  const listFrom = (at: number) => {
    let end = at + 1;
    while (end < pointed.length && NEXT_NAME.test(plain.slice(pointed[end - 1].to, read[pointed[end].from] === "و" ? pointed[end].from + 1 : pointed[end].from))) end++;
    return pointed.slice(at, end);
  };
  const isTurn = (between: string, isFirst: boolean) => new RegExp(TURN).test(between) || SO.test(between) || (isFirst && NEW_CLAUSE.test(between));
  /** "Trust (B = 0.48), however, predicted commitment", "it was trust (B = 0.48) that …": no other name comes in between, and the next number has a name of its own. */
  const isStillIts = (m: Mention, from: number, to: number, own: Mention[]) =>
    (isGoal(m) || (!isArabic(m) && ENDS_THERE.test(read.slice(m.to)))) && pointed.filter((o) => inside(o, [from, m.from]) && !own.some((x) => x.id === o.id)).length <= (own.length === 0 ? 1 : 0) && (to === read.length || pointed.some((o) => inside(o, [m.to, to])));
  /** What the sentence says that the names beside a number act on. */
  const goalOf = (i: number, own: Mention[]): Mention[] => {
    const withRelated = (goal: Mention[]) => (goal.some((m) => RELATED_TO.test(upTo(m))) ? [...own, ...goal] : goal);
    const isOfEffect = blocks[i].equations.some((e) => OF_EFFECT.has(e.statistic));
    // "In the model for trust, workload had B = 0.18": the nearest one before the number, or else the one behind it.
    const outcomes = pointed.filter((m) => IN_ITS_MODEL.test(upTo(m)) || AS_OUTCOME.test(read.slice(m.to)));
    const outcome = outcomes.filter((m) => m.to <= blocks[i].equations[0].from).pop() ?? (i === blocks.length - 1 ? outcomes[0] : undefined);
    if (outcome) return [outcome];
    const before = own.filter(isGoal);
    if (before.length > 0) return withRelated(before);
    // One name stands before the number, and it is that of an effect.
    const isActor = isOfEffect && own.filter((m) => m.to <= blocks[i].equations[0].from).length === 1;
    for (let k = i; k < blocks.length; k++) {
      const [from, to] = [blocks[k].to, blocks[k + 1]?.equations[0].from ?? read.length];
      const asides = asidesIn(read.slice(from, to), from, pointed);
      // "The relation between trust (B = 0.48) and commitment."
      const [first] = pointed.filter((m) => inside(m, [from, to]));
      if (k === i && first && own.length === 1 && isOfEffect && !(to < read.length && ITS_NUMBER.test(read.slice(first.to, to))) && OF_BOTH.test(upTo(own[0])) && AND.test(plain.slice(from, read[first.from] === "و" ? first.from + 1 : first.from))) return [...own, first];
      const at = pointed.findIndex((m) => inside(m, [from, to]) && !own.some((o) => o.id === m.id) && ((isGoal(m) && (isArabic(m) || wordsIn(from, m.from).length > 0)) || (isActor && !asides.some((a) => inside(m, a)) && isObject(m, from, to))));
      if (at >= 0) return DENIED_FOR.test(upTo(pointed[at])) || (isTurn(read.slice(from, pointed[at].from), k === i) && !isStillIts(pointed[at], from, to, own)) ? [] : withRelated(listFrom(at));
      // "Neither age (B = -0.05) nor trust (B = 0.15) had an effect on commitment": the numbers in between have the same verb.
      const between = telling.filter((m) => inside(m, [from, to])).reduce((t, m) => t.slice(0, m.from - from) + blank(t.slice(m.from - from, m.to - from)) + t.slice(m.to - from), plain.slice(from, to));
      if (!(between.match(TOKEN) ?? []).every((w) => JOINS.test(w))) return [];
    }
    return [];
  };
  return { upTo, goalOf };
}

/** The numbers of a sentence that are given together, each group with the names beside it. */
export function groupsIn<T extends Told>(read: string, equations: T[], { mentions, strange, dividing }: ReadNames): Group<T>[] {
  const pointed = mentions.filter((m) => m.strength !== "loose");
  const telling = [...pointed, ...strange];
  const blocks: { equations: T[]; to: number; tails: Span[] }[] = [];
  /** Names follow this number, or the ones in brackets behind it: "3.48 (SD = 0.87) for men". */
  const hasOwnTail = (i: number): boolean => {
    const [e, next] = [equations[i], equations[i + 1]];
    return tailOf(read, e.to, next?.from ?? read.length, telling) !== null || (next !== undefined && next.statistic !== e.statistic && /^\s?[(,]\s?$/.test(read.slice(e.to, next.from)) && hasOwnTail(i + 1));
  };
  for (const [i, e] of equations.entries()) {
    const last = blocks[blocks.length - 1];
    const isOneMore = last && e.statistic === null && last.equations[0].statistic !== null && IN_SERIES.test(read.slice(last.to, e.from)) && (OF_SEVERAL.test(read.slice(0, last.equations[0].from)) || behindOf(read, e.to, equations[i + 1]?.from ?? read.length, pointed).length > 0);
    if (last && !isOneMore && !last.equations.some((o) => o.statistic === e.statistic || (o.statistic !== null && e.statistic !== null && isOfScale(o) !== isOfScale(e)))) {
      const tail = tailOf(read, last.to, e.from, telling);
      // "3.44 for women and 3.48 for men": each has its own names.
      const isNext = tail ? !/\p{L}/u.test(read.slice(tail[1], e.from)) && !hasOwnTail(i) : !telling.some((m) => inside(m, [last.to, e.from]));
      if (isNext) {
        if (tail) last.tails.push(tail);
        last.equations.push(e);
        last.to = e.to;
        continue;
      }
    }
    blocks.push({ equations: [e], to: e.to, tails: [] });
  }
  const { upTo, goalOf } = goalsIn(read, equations, blocks, pointed, telling);
  let start = 0;
  return blocks.map(({ equations: block, to, tails }, i): Group<T> => {
    const gapAt = start;
    const from = block[0].from;
    const gap = read.slice(gapAt, from);
    const isSeries = blocks[i + 1]?.equations[0].statistic === block[0].statistic && !telling.some((m) => inside(m, [to, blocks[i + 1].equations[0].from]));
    // The last statement before the number that names something.
    const turns = [0, ...[...gap.matchAll(TURN)].filter((m) => !isList(gap, m.index, m[0].length, gapAt, pointed, isSeries)).map((m) => m.index)];
    const begin = gapAt + (turns.reverse().find((t) => telling.some((m) => inside(m, [gapAt + t, from]))) ?? 0);
    const last = tailOf(read, to, blocks[i + 1]?.equations[0].from ?? read.length, telling);
    const after = last ? [...tails, last] : tails;
    start = last?.[1] ?? to;
    const next = blocks[i + 1]?.equations[0].from ?? read.length;
    const more = last !== null && pointed.some((m) => inside(m, [last[1], next]));

    const asides = asidesIn(read.slice(begin, from), begin, pointed);
    const isAside = (m: { from: number; to: number }) => asides.some((a) => inside(m, a)) || SET_ASIDE.test(read.slice(m.to));
    /** Only compared with, and then something else is told. */
    const isExcluded = (m: Mention) => SET_ASIDE.test(read.slice(m.to)) || asides.some((a) => inside(m, a) && EXCLUDES.test(read.slice(...a)) && !GOES_ON.test(read.slice(m.to, from)) && /\p{L}/u.test(read.slice(a[1], from).replace(/\([^()]*\)/g, "")));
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
      return m.from >= from || (isLeading(read.slice(at, lead.from)) && !(gapAt > 0 && THAT.test(read.slice(at))) && !isPassing(m));
    });
    // "Unlike trust (B = 0.48), workload …"
    const said = own.length === 0 && !odd ? all.filter((m) => m.strength !== "loose" && !isExcluded(m)) : own;
    // "With B = 0.48, trust had an effect on commitment": the names stand behind the number.
    const later = pointed.filter((m) => inside(m, [to, next]));
    const [onto, by] = [ACTS_ON, ACTED_ON_BY].map((form) => idsOf(own.filter((m) => form.test(upTo(m)))));
    const through = idsOf([...own, ...later].filter((m) => THROUGH.test(upTo(m)) || MEDIATES.test(read.slice(m.to)) || (BETWEEN_ARROWS[0].test(upTo(m)) && BETWEEN_ARROWS[1].test(read.slice(m.to)))));
    return { equations: block, before: gap, near: { names: idsOf(said), others: idsOf(all), leading: idsOf(leading), passing: own.some(isPassing), since: idsOf(mentions.filter((m) => inside(m, [gapAt, from]))), after: idsOf(own.filter(isAfter)), behind: idsOf(behindOf(read, to, blocks[i + 1]?.equations[0].from ?? read.length, pointed)), compares: COMPARES.test(read.slice(to, next)), more, onto, by, through, excluded: idsOf(all.filter(isExcluded)), goal: idsOf(goalOf(i, said)), strange: odd, unknown: strange.length > 0 || dividing.length > 0, full: said.every((m) => m.strength === "full"), unread: /[=<>]/.test(read.slice(begin, from)), aside: own.length === 0 && said.length > 0 } };
  });
}
/** The names of a sentence, and of the words that go with it, that no number is told of, and that are not only compared with: "Performance: leadership (B = 0.18)". */
export function idleIn({ read, around }: Said, { mentions }: ReadNames, groups: Group<Told>[], namesOf: (text: string) => ReadNames): Set<string> {
  const pointed = mentions.filter((m) => m.strength !== "loose");
  const asides = asidesIn(read, 0, pointed);
  const busy = new Set(groups.flatMap(({ near }) => [...near.names, ...near.goal]));
  const still = pointed.filter((m) => !asides.some((a) => inside(m, a)) && !SET_ASIDE.test(read.slice(m.to)) && !RULED_OUT.test(read.slice(0, m.from)));
  return new Set([...idsOf(still), ...(around ?? []).flatMap((text) => [...idsOf(namesOf(text).mentions.filter((m) => m.strength === "full"))])].filter((n) => !busy.has(n)));
}
const isFull = (m: Mention) => m.strength !== "loose";
/** What stands before a name, without words such as "the mean" that belong to it. */
const beforeOf = (text: string, m: Mention) => ` ${text.slice(0, m.from)}`.replace(/\s+/g, " ").replace(LEAD_IN, "");
/** What a label or a sentence without a number says is acted upon: "Effects on trust", "It predicts trust", "The outcome was trust". */
export function labelledIn(text: string, { mentions }: ReadNames): Set<string> {
  const isLabelled = (m: Mention) => {
    const before = beforeOf(text, m);
    return !`${before} ${text.slice(m.to)}`.replace(OF_A_LABEL, "") || ACTS_ON.test(before) || IN_ITS_MODEL.test(before) || EXPLAINS.test(before) || (text[m.from] === "ب" && FORETELLS.test(before)) || AS_OUTCOME.test(text.slice(m.to)) || RISES_WITH.test(text.slice(m.to));
  };
  return idsOf(mentions.filter(isLabelled));
}
/** A sentence about one name, "•", that has nothing but these words. With any other word in it, its meaning can turn: "workload was not significant" and "workload was not significantly explained". */
const only = (...sentences: string[]) => new RegExp(`^ (?:however, )?(?:${sentences.join("|")})[.?]? ?$`, "u");
const STAT = "(?:(?:b|β|t|p|se|ب|الدلاله) [=<>] [-\\d.]+|95% ci \\[[-\\d., ]+\\])";
/** Its numbers in brackets. A word in there can turn the meaning, too: "workload (the second outcome) was significant". */
const STATS = `(?: \\(${STAT}(?:[,،] ${STAT})*\\))?`;
const HOW = "(?:clearly |only )?(?:not )?(?:statistically |weakly |marginally )?";
const SIZE = "(?:small|weak|strong|significant) ";
/** It makes the name the next outcome. */
const NEXT_TOPIC = only(
  "we (?:then |now )?(?:turn(?:ed)?|moved|come) (?:on )?to •(?: now)?",
  "(?:the same|a|a separate) (?:analysis|model|regression) was (?:run|fitted) for •",
  "• (?:was|is) the (?:second|next|other) outcome",
  "• was (?:weakly |partly )?(?:explained|predicted|affected)(?: as well)?",
  "• (?:had|has) (?:a model of its own|its own model|only one predictor|the same predictor|no strong predictors)",
  "• had an r2 of [\\d.]+(?: only)?",
  "وننتقل (?:الان )?الي •",
  "وكان • المتغير التابع الثاني",
  "اما • فله نموذج اخر",
);
/** It only tells how a predictor did. */
const REPORTS = only(
  `(?:the |no )(?:(?:coefficient|effect|slope|role|contribution) of|coefficient for) •${STATS} was (?:found|${HOW}(?:significant|small|weak))${STATS}`,
  "• (?:had|reached) [bβ] = [-\\d.]+(?:, p [=<>] [\\d.]+)?",
  `•${STATS} (?:was|is) ${HOW}(?:(?:non-|in)?significant|negligible|unimportant|less important|(?:no|an?|the) (?:${SIZE}|weaker |only )?predictor)${STATS}`,
  `•${STATS} did not (?:contribute|matter|predict it|reach (?:statistical )?significance)${STATS}`,
  `•${STATS} had (?:no|little|only a|a) (?:${SIZE})?(?:effect|influence|impact|coefficient)${STATS}`,
  `•${STATS} (?:hardly mattered|mattered less|played no role|made little difference|added (?:nothing|little)|failed to reach significance)${STATS}`,
  `وكان (?:معامل|اثر|تاثير) • (?:غير )?(?:دال|ضعيف|صغير)ا?${STATS}`,
  `(?:و?لم [يت]كن|وكانت?|اما) • (?:فلم [يت]كن )?(?:غير )?(?:دال|معنوي|منبئ)[اه]?${STATS}`,
  "وبلغت? • ب = [-\\d.]+",
  `و?ل(?:م يكن|ا يوجد) • (?:اثر|تاثير)${STATS}`,
  `و?لم [يت](?:سهم|ؤثر) •(?: في ذلك)?${STATS}`,
  "و?لم [يت]ضف • شيئا",
);
/** The sentence with the number goes on with the name before, or with another model: "it was predicted by trust", "in the second model, trust was significant". */
const TAKES_UP =
  /\b(?:it|this|latter|outcome|model|analysis|regression|equation|step|second|next|other(?! hand)|another|last|then|turn|again|models|its (?:\p{L}+ ){0,2}(?:predictors?|determinants?|source|explanation)|(?:explains|explained|predicts|predicted) that)\b|(?<!\p{L})[وف]?(?:(?:به|فيه|عليه)ا?|هذا|هذه|ثم|بدورها?|(?:ال)?(?:منبئ|متنبئ|محدد)ه|(?:فسر|توقع)ت?ه|(?:ال|لل)?(?:نموذج|تحليل|انحدار|تابع|ثاني|تالي|اخر))(?!\p{L})/u;
/** A sentence before that with the number. */
interface Heard {
  read: string;
  words: ReadNames;
  /** A sentence without a name goes on with it: "it was the outcome of the second model". */
  goesOn?: boolean;
}
/** What such a sentence names as acted upon. `isSure`: false where its words leave open whether the name is a new outcome or one more predictor. */
export interface Lead {
  ids: Set<string>;
  isSure: boolean;
}
/** The sentences before a number, the nearest first. `said`: the one with the number. `acts`: whether a result has the name as a predictor of something. `isHeaded`: a heading names what is acted upon. */
export function* leadsIn(before: Heard[], said: string, acts: (id: string) => boolean, isHeaded = false): Generator<Lead> {
  for (const [i, { read, words, goesOn }] of before.entries()) {
    const pointed = words.mentions.filter(isFull);
    const [ids, own] = [idsOf(pointed), labelledIn(read, words)];
    const [one] = ids;
    const at = ids.size === 1 && !goesOn && (i === 0 || before[i - 1].words.mentions.some(isFull)) ? `${beforeOf(read, pointed[0])}•${read.slice(pointed[0].to)}` : "";
    if (own.size > 0 || ids.size === 0 || (ids.size === 1 && !acts(one)) || NEXT_TOPIC.test(at)) yield { ids: own.size > 0 ? own : ids, isSure: true };
    else if (REPORTS.test(at) && !TAKES_UP.test(said)) yield { ids: new Set(), isSure: true };
    else yield { ids, isSure: !isHeaded && !before.slice(i + 1).some((s) => s.words.mentions.some((m) => !ids.has(m.id))) };
  }
}
/** "trust, workload, and age": the comma ends no statement. `isSeries`: several numbers follow, so other words may stand before the first name. */
function isList(gap: string, at: number, length: number, gapAt: number, mentions: Mention[], isSeries: boolean): boolean {
  if (!/^[,،]/.test(gap.slice(at))) return false;
  const before = Math.max(gap.lastIndexOf(",", at - 1), gap.lastIndexOf("،", at - 1)) + 1;
  const alone = mentions.some((m) => inside(m, [gapAt + before, gapAt + at]) && !/\p{L}{3}/u.test((isSeries ? "" : gap.slice(before, m.from - gapAt).replace(/\b(?:and|the)\b/g, "")) + gap.slice(m.to - gapAt, at)));
  return alone && mentions.some((m) => m.from >= gapAt + at && (m.from <= gapAt + at + length + 6 || /^(?:و|\s)*$/.test(withoutKinds(gap.slice(at + length, m.from - gapAt)))));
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
    if (!isWithin(near.names, p.all) || p.results.filter((n) => near.names.has(n) || near.goal.has(n)).length === 1) return [];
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
/** What a number is about as acted upon. */
const endsOf = ({ outcome, end }: Owned) => (end === null ? outcome : [...outcome, end]);
/** "Commitment had an effect on trust" is not the effect of trust on commitment. */
const isTurned = ({ end, ways, kind }: Owned, { onto, by, through }: Near) => (kind === "indirect" && (through.has(ways[0][0]) || (end !== null && through.has(end)))) || (end !== null && (by.has(end) || (!onto.has(end) && [...onto].some((n) => ways.some((w) => w.includes(n))))));
/** "Trust (B = 0.48) predicted commitment" is not the effect of trust on workload. */
const isForGoal = (p: Owned, { goal }: Near) => {
  // The line of a whole model is named after what it explains, also where the result is about another outcome.
  const ends = isOfModel(p) && p.ways[0].length > 0 ? p.ways.flat() : [...p.outcome, ...(p.end === null ? [] : [p.end])];
  return goal.size === 0 || ends.length === 0 || ends.some((n) => goal.has(n));
};
/** What one whole model explains is told by the name of its outcome. */
const isOfModel = ({ row }: Owned) => /^model_fit\||_r2\|/.test(row);
/** The names beside a number are those of another line of the same result, such as the first of two steps: "trust predicted workload". */
const isOfOtherLine = (p: Owned, { names }: Near, own: ReadonlySet<string>, all: Owned[]) =>
  !isOfModel(p) && p.outcome.length > 0 && !p.outcome.some((o) => own.has(o)) && all.some((q) => q.item === p.item && q.outcome.length > 0 && isWithin(q.outcome, names) && q.ways.some((w) => w.length > 0 && isWithin(w, names) && w.length + q.outcome.length === names.size));
const sameWays = (a: Owned, b: Owned) => a.ways.some((w) => b.ways.some((v) => isWithin(w, new Set(v)) && w.length === v.length));
const sameNames = (a: Owned, b: Owned) => a.outcome.join() === b.outcome.join() && sameWays(a, b);
/* The check */

const has = (e: Equation, p: Place) => e.statistic === p.statistic && isNumber(e, p.value);
const namesOf = (p: Owned, names: Names) => [...p.ways[0], ...p.outcome].map(names.nameOf);

/** Every name in the results, also those without a number that a sentence could give. */
export const namesIn = (results: DataAnalysisResult[]) => new Names(results.flatMap(columnsOf), results.flatMap(answersOf));
/** The answers of the columns that a result compares or that stand in its model, with their column. */
const answersOf = (r: DataAnalysisResult) => [...(r.factors ?? []).flatMap((f) => f.groups.map((g): [string, string] => [g.text, f.name])), ...(r.group ? levelsOf(r).map((l): [string, string] => [l, r.group!]) : [])];
const columnsOf = (r: DataAnalysisResult) =>
  [r.outcome, r.group, r.second, scaleOf(r)?.name, ...(r.factors ?? []).flatMap((f) => (f.groups.length > 0 ? [f.name, ...f.groups.map((g) => g.text)] : [])), ...(r.structure?.constructs.map((c) => c.name) ?? []), ...r.tables.flatMap((t) => [...(t.subject?.names ?? []), ...t.rows.flatMap((x) => x.label.names)]), ...findingsOf(r, "en").flatMap((f) => f.names)].filter((n): n is string => Boolean(n));

interface Context {
  now: Owned[];
  before: Owned[];
  /** The names that predict something in a result. */
  acting: ReadonlySet<string>;
  names: Names;
  /** Every number of the tables. */
  cells: ReturnType<typeof cellsOf>;
  read: (text: string) => ReadNames;
  /** The hypothesis of a heading. */
  textOf: (heading: string) => string | null;
}

export function checkNumbers(sentences: Said[], items: AnalysisItem[], stale: ReadonlySet<string>, textOf: (heading: string) => string | null): Checked {
  const today = items.filter((i) => !stale.has(i.id)).flatMap((i) => placesOf(i, i.result));
  const past = items.flatMap((i) => [...(i.earlier ?? []).map((e) => e.result), ...(stale.has(i.id) ? [i.result] : [])].flatMap((r) => placesOf(i, r)));
  const names = namesIn(items.flatMap((i) => [i.result, ...(i.earlier ?? []).map((e) => e.result)]));
  const out: Checked = { remarks: [], fits: [] };
  if (items.length === 0) return out;
  const cells = items.filter((i) => !stale.has(i.id)).flatMap((i) => cellsOf(i.result));
  /** The answers of the columns that some result compares, and of those with two answers in a model: the line "Male" is that of gender. */
  const columns = new Map(items.flatMap(({ result: r }) => [...(r.factors ?? []).filter((f) => f.groups.length === 2).flatMap((f) => f.groups.map((g) => [names.id(g.text), names.id(f.name)] as const)), ...(r.analysis === "compare_groups" && r.group ? levelsOf(r).map((l) => [names.id(l), names.id(r.group!)] as const) : [])]));
  const own = owned(names, columns);
  const now = today.map(own);
  const context: Context = { now, acting: new Set(now.flatMap((p) => (endsOf(p).length > 0 ? p.ways.flat().filter((n) => !endsOf(p).includes(n)) : []))), before: past.map(own), names, cells, read: remembered((read) => readNames(read, equationsIn(read), names)), textOf };
  sentences.forEach((said, i) => {
    if (said.role === "elsewhere" || isCited(said.read)) return;
    const equations = equationsIn(said.read);
    if (equations.length === 0) return;
    const found = checkSentence(said, equations, nearestAbove(sentences, i, context), context);
    out.fits.push(...found.fits);
    out.remarks.push(...found.remarks);
  });
  return out;
}
export function remembered<T>(make: (text: string) => T): (text: string) => T {
  const known = new Map<string, T>();
  return (text) => {
    if (known.size > 2000) known.clear();
    if (!known.has(text)) known.set(text, make(text));
    return known.get(text)!;
  };
}
interface Above extends ReadNames {
  /** In the same paragraph. */
  beside: boolean;
  /** What this sentence and those above it under the same heading speak of, up to the first that surely names something acted upon. */
  leads: Lead[];
}
/** What the nearest sentence above, under the same heading, speaks of. */
function nearestAbove(sentences: Said[], at: number, { read, acting, textOf }: Context): Above | null {
  const isHeaded = [sentences[at].heading, textOf(sentences[at].heading) ?? ""].some((t) => read(spelled(t)).mentions.some(isFull));
  const above: (Heard & { line: number })[] = [];
  let goesOn = false;
  for (let i = at - 1; i >= 0 && sentences[i].under === sentences[at].under; i--) {
    const words = read(sentences[i].read);
    const isNamed = words.strange.length > 0 || words.mentions.some(isFull);
    if (isNamed) above.push({ read: sentences[i].read, words, line: sentences[i].line, goesOn });
    goesOn = !isNamed;
  }
  if (above.length === 0) return null;
  const leads: Lead[] = [];
  for (const lead of leadsIn(above, sentences[at].read, (id) => acting.has(id), isHeaded)) {
    leads.push(lead);
    if (lead.isSure && lead.ids.size > 0) break;
  }
  return { ...above[0].words, beside: above[0].line === sentences[at].line, leads };
}

const LONGEST = 220;

function checkSentence(said: Said, equations: Equation[], last: Above | null, context: Context): Checked {
  const { names, cells } = context;
  const words = context.read(said.read);
  const isOpen = words.strange.length > 0 || words.dividing.length > 0;
  const own = idsOf(words.mentions);
  const heading = [said.heading, context.textOf(said.heading) ?? ""].map((t) => context.read(spelled(t)));
  const above = idsOf(heading.flatMap((h) => h.mentions.filter(isFull)));
  /** What stands above speaks of something that no result knows. A heading that names known columns counts more than another paragraph. */
  const isForeign = heading.some((h) => h.strange.length > 0) || (last !== null && last.strange.length > 0 && (last.beside || above.size === 0));
  const everything = new Set(names.known.map((k) => k.id));
  /** What the sentences above name as acted upon. One that may be a predictor as well counts only where a result has a number of both. */
  const lead = own.size > 0 ? last?.leads.find(({ ids, isSure }) => ids.size > 0 && (isSure || context.now.some((p) => endsOf(p).some((o) => ids.has(o)) && p.ways.some((w) => w.some((n) => own.has(n)))))) : undefined;
  const isUndecided = lead !== undefined && !lead.isSure;
  /** "Workload hardly mattered" under a heading: what the heading names is acted upon. */
  const isOnlyReport = above.size > 0 && last?.leads[0].ids.size === 0;

  const groups = lists(
    groupsIn(said.read, equations, words),
    (e, n) => context.now.some((p) => has(e, p) && (p.outcome.includes(n) || (p.ways[0].length > 1 && p.ways[0].includes(n)))),
    (e, n) => context.now.some((p) => has(e, p) && p.ways.some((w) => w.includes(n))),
  );
  const out: Checked = { remarks: [], fits: [] };
  const unsure: NumberRemark[] = [];
  const right: Right[] = [];
  const remarkOf = (from: number, text: string, now: Owned, claim?: Claim): NumberRemark => ({ said, text: cutAround(said.text, from, LONGEST), state: "differs", about: { kind: "number", said: text, now: now.shown, ...(claim && { claim }) }, itemId: now.item.id });
  const kindsIn = (text: string) => KINDS.filter(([, form]) => form.test(text)).map(([kind]) => kind);
  const nearAssumption = ASSUMPTION.test(said.read);
  let assumption = false;
  // The first name of a sentence is mostly what it is about: "Trust was related to age (r = .08) and to workload (r = .21)".
  const subject = words.mentions.find((m) => m.strength !== "loose")?.id;

  const idle = idleIn(said, words, groups, context.read);
  /** What a number of the sentence is told of, without what is acted upon. */
  const actors = new Set(groups.flatMap(({ near }) => [...near.names]).filter((n) => !groups.some(({ near }) => near.goal.has(n))));
  /** "Trust predicts commitment", and its number is that of another outcome. */
  const isElsewhere = (p: Owned) => !isOfModel(p) && p.outcome.length > 0 && !p.outcome.some((o) => own.has(o)) && context.now.some((q) => q.item === p.item && q.outcome.some((o) => idle.has(o)));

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
    // "Trust mattered most. Compared with workload, its effect was large": this one is not of workload. A p may be that of the difference between the two.
    const isOfOne = block.some((e) => e.statistic !== "p");
    const ours = (ids: Iterable<string>) => [...ids].filter((n) => !(isOfOne && near.excluded.has(n)));
    const beside = new Set([...near.names, ...ours(near.others), ...(near.names.size > 0 ? near.goal : [])]);
    const [here, whole]: Level[][] = near.strange ? [[], []] : [[{ at: near.names }, { at: beside }], [{ at: new Set([...beside, ...ours(own)]) }]];
    const inSentence = [...here, ...whole];
    const levels: Level[] = [
      ...here,
      ...(subject && !near.excluded.has(subject) && !near.strange && !RELATIVE.test(before) ? [{ at: new Set([...beside, subject]) }] : []),
      ...whole,
      ...(last && !isOpen && last.strange.length === 0 && !isUndecided ? [...(lead ? [lead.ids] : []), ...(isOnlyReport ? [] : [idsOf(last.mentions)])].map((ids) => ({ at: new Set([...ours(own), ...ours(ids)]) })) : []),
      ...(isOpen || isForeign || isUndecided ? [] : [{ at: new Set([...ours(own), ...above]) }, { at: everything, any: true }]),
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
      // "Trust had B = 0.18, and workload had B = 0.14": the first one can be that of trust on workload, but the sentence does not say so.
      const isBorrowed = (p: Owned) => p.outcome.some((o) => actors.has(o) && !near.others.has(o)) && context.now.some((q) => q.outcome.length > 0 && !q.outcome.some((o) => p.outcome.includes(o)) && sameWays(p, q));
      const suits = (p: Owned) => !isElsewhere(p) && !isBorrowed(p) && (p.ways[0].length > 0 ? (isOfModel(p) || !isTurned(p, near)) && isForGoal(p, near) && !isOfOtherLine(p, near, own, now) : isWhole(p) && isOutcome(p));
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
      const wrong = otherDf(block, fits, now);
      if (wrong) out.remarks.push(remarkOf(wrong.e.from, wrong.e.text, wrong.now));
      else {
        // A p that many tests share by chance is that of the row in which the other numbers stand.
        const standing = (e: Equation) => {
          const rows = new Set(anchors.filter((a) => a !== e).flatMap((a) => fits.get(a)!.map(rowOf)));
          const inRow = now.filter((p) => rows.has(rowOf(p)) && has(e, p));
          return inRow.length > 0 ? inRow : fits.get(e)!;
        };
        out.fits.push({ said, numbers: block.map((e) => ({ statistic: e.statistic, text: e.text, places: standing(e) })) });
        right.push({ block, places: [...new Set(block.flatMap((e) => fits.get(e)!))], fits, now });
      }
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
  // The numbers are right; the words around them may still say the opposite.
  if (out.remarks.length === 0 && unsure.length === 0 && !isOpen && !nearAssumption && right.length === groups.length) {
    const against = saidAgainst();
    if (against) {
      out.remarks.push(against.remark);
      out.fits.splice(right.findIndex((r) => r.block === against.block), 1);
    }
  }
  // Whatever a p is told of, "significant, p = .925" does not hold.
  const ownP = out.remarks.length > 0 ? undefined : againstItsP();
  if (ownP) return { remarks: [ownP.remark], fits: out.fits.filter((f) => !f.numbers.some((n) => n.text === ownP.e.text)) };
  // What could not be checked in one sentence is one entry.
  if (unsure.length === 1) out.remarks.push({ ...unsure[0], itemId: null });
  else if (unsure.length > 1) out.remarks.push({ ...unsure[0], about: { kind: "number", said: unsure.map((u) => u.about.said).join(", "), now: null, ...(unsure.some((u) => u.about.owner) && { owner: [] }) }, itemId: null });
  return out;

  /** The sentence with a row of "_" for each name: "negative affect" is one. */
  function bareWords(): string {
    return words.mentions.reduce((text, m) => text.slice(0, m.from) + "_".repeat(m.to - m.from) + text.slice(m.to), said.read.replace(QUOTED, (q) => "#".repeat(q.length)));
  }

  function againstItsP(): { remark: NumberRemark; e: Equation } | undefined {
    for (const e of equations) {
      if (e.statistic !== "p" || ONE_SIDED.test(said.read)) continue;
      const claim = besideP(bareWords(), e);
      const isAgainst = claim === "significant" ? e.value >= LOOSEST && e.bound !== "<" && !isLevel(e) : claim === "not" && (e.bound === "<" ? e.value <= STRICTEST : e.bound === null && e.value < STRICTEST);
      const place = isAgainst && context.now.find((p) => has(e, p));
      if (claim && place) return { remark: remarkOf(e.from, e.text, { ...place, shown: e.text }, claim), e };
    }
  }

  function saidAgainst(): { remark: NumberRemark; block: Equation[] } | null {
    const bare = bareWords();
    /** With another name in the sentence, its words may be said of that one. */
    const isAbout = (p: Owned) => isWithin(own, new Set([...p.ways.flat(), ...p.outcome]));
    const tested = right.map((r) => ({ ...r, tests: r.now.filter((q) => q.statistic === "p" && r.places.some((p) => rowKey(p) === rowKey(q))) })).filter(({ tests }) => tests.length > 0);
    const [one] = tested;
    if (tested.length === 1 && one.places.every(isAbout)) {
      const from = one.block[0].from;
      const text = one.block.map((e) => e.text).join(", ");
      const plain = saidIn(bare);
      // A sentence about a factor with several answers is no sentence about the number of one of them.
      if (plain && one.block.some((e) => BY_TIE[plain.tie].includes(e.statistic)) && !one.places.some((p) => plain.tie === "effect" && p.row.includes("="))) {
        const { significance, direction } = plain;
        if (significance && one.tests.every((p) => (significance === "significant" ? p.value > LOOSEST : p.value < STRICTEST))) return { remark: remarkOf(from, text, one.tests[0], significance), block: one.block };
        const signed = one.places.filter((p) => SIGNED.has(p.statistic));
        if (direction && signed.length > 0 && signed.every((p) => (direction === "positive" ? p.value < 0 : p.value > 0))) return { remark: remarkOf(from, text, signed[0], direction), block: one.block };
      }
      const number = one.block.find((e) => ["b", "r", "t"].includes(e.statistic));
      const interval = number ? intervalIn(said.read, number.to) : null;
      const measured = one.places.filter((p) => ["b", "r", "t"].includes(p.statistic));
      const saved = measured.flatMap((p) => intervalsOf(p).mine.map((ends) => ({ p, ends })));
      if (interval && saved.length > 0 && !measured.some((p) => intervalsOf(p).others.some((ends) => isInterval(interval, ends, p.statistic === "t")))) {
        const [{ p, ends }] = saved;
        return { remark: remarkOf(from, interval.text, { ...p, shown: `${p.shown}, 95% CI [${ends.map((x) => formatNumber("b", x)).join(", ")}]` }), block: one.block };
      }
    }
    const mean = right.flatMap(({ block, fits }) => block.filter((e) => e.statistic === "mean").map((e) => ({ e, block, place: fits.get(e)![0] })))[0];
    const compared = mean?.place && orderIn(bare, mean.e);
    if (compared && (compared.order === "higher" ? mean.e.value < compared.than.value : mean.e.value > compared.than.value)) {
      const other = context.now.find((p) => p.item === mean.place.item && p.statistic === "mean" && isNumber(compared.than, p.value));
      if (other) return { remark: remarkOf(mean.e.from, `${mean.e.text}, ${compared.than.text}`, { ...mean.place, shown: `${mean.place.shown}, ${other.shown}` }, compared.order), block: mean.block };
    }
    return null;
  }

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
    // Another F of the results, such as that of the test for equal variances, may be the one that is meant, whatever words name it.
    const isAnother = e.statistic === "f" && cells.some((c) => c.statistic === "f" && isNumber(e, c.value));
    const test = isAnother || tests.some(isClose) ? undefined : tests.find((p) => (known.includes(p) && isOutcomeSaid(p)) || (broken && isWithin(near.names, p.all)));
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
    // "Trust differed by study year", with the number that the same test gives for commitment. A result without its name can be the other one.
    const lastName = Math.max(0, ...words.mentions.filter((m) => isFull(m) && m.to <= e.from).map((m) => m.to));
    const hasUnnamed = UNNAMED.test(said.read) || NEW_SUBJECT.test(said.read.slice(lastName, e.from));
    const isOfOther = (p: Owned) => !hasUnnamed && p.outcome.length > 0 && !p.outcome.some((o) => at.has(o)) && known.some((k) => k.item === p.item && k.outcome.some((o) => near.names.has(o)));
    const isHere = (p: Owned) => isWithin(near.names, p.all) || (p.ways.some((w) => isWithin(w, at)) && !isOfOther(p));
    const isSaid = known.every(isOutcomeSaid) || owners.some((p) => known.some((k) => k.item === p.item));
    // "Workload did not matter; the strongest coefficient was B = 0.48", without a name behind these words.
    const isSomeOne = SOME_ONE.test(said.read.slice(lastName, e.from));
    // The same p comes from many tests by chance.
    if (sure && !isSomeOne && owner && e.statistic !== "p" && isSaid && !owners.some(isHere) && !owners.some((p) => p.ways.some((w) => w.some((n) => near.behind.has(n)))) && !(near.passing && (last || above.size > 0))) return { e, state: "differs", now: one, owner, names: [...near.names] };
    return { e, state: "unknown", owner, found: cells.some((c) => c.statistic === e.statistic && isNumber(e, c.value)), ...(!owner && one && !nearAssumption && { now: one, names: [...near.names] }) };
  }
}

/** Whoever chose the level .001 or .10 says so once, somewhere in the thesis. Between the two nobody can tell from one sentence who is right. */
const [STRICTEST, LOOSEST] = [0.001, 0.1];
const rowKey = (p: Place) => `${p.item.id}|${p.row}`;
/** A part of a sentence whose numbers all fit, with the places that have them. */
interface Right {
  block: Equation[];
  places: Owned[];
  fits: ReadonlyMap<Equation, Owned[]>;
  now: Owned[];
}
/** "F(2, 90) = 6.96", where the results have 6.96 with other degrees of freedom. Some write the number of people behind an r. */
function otherDf(block: Equation[], fits: ReadonlyMap<Equation, Owned[]>, now: Owned[]): { e: Equation; now: Owned } | null {
  for (const e of block) {
    if (e.df.length === 0) continue;
    const known = fits.get(e)!.filter((p) => p.df.length > 0);
    // "F(2) = 5.89" leaves the second one out.
    const isSame = (p: Owned) => sameDf(e, p.df) || (e.df.length < p.df.length && sameDf(e, p.df.slice(0, e.df.length))) || (e.statistic === "r" && sameDf(e, p.df.map((x) => x + 2))) || (p.df.length === e.df.length && e.df.every((x, i) => Math.abs(Number(x) - p.df[i]) < 0.0051 || Number(x) === cutTo(p.df[i], x)));
    if (known.length > 0 && !known.some(isSame) && !now.some((p) => p.statistic === e.statistic && isNumber(e, p.value) && isSame(p))) return { e, now: known[0] };
  }
  return null;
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
/** The numbers that a sentence about each of these can have. */
const BY_TIE: Record<Tie, Statistic[]> = { effect: ["b"], relationship: ["r"], difference: ["t", "f"] };
/** Degrees of freedom are often cut and not rounded: 76.77 as 76 or 76.7. */
const cutTo = (df: number, said: string) => {
  const by = 10 ** (said.split(".")[1]?.length ?? 0);
  return Math.floor(df * by + 1e-9) / by;
};
export const DENIED = /\b(?:not|no|nor|neither|without|insignificant|nonsignificant|non-significant|fail(?:s|ed)?|lack(?:s|ed)?|reject\w*)\b|رفض|(?<!\p{L})(?:غير|لا|لم|ليس|ليست|عدم|انعدام)(?!\p{L})/u;
/** Between a number and its p stand only words for the p. */
const TO_P = /^[^\p{L}]*(?:(?:with|at|an?|the|and|was|is|p|sig|values?|significance|significant|level|of|ci|عند|و?ب?(?:ال)?(?:قيمه|دلاله|احتماليه|احصائيه|مستوي|معنويه|احتمال)|و?هي|و?هو|داله?|احصائيا)[^\p{L}]*)*$/u;
/** "The model that included workload (B = .137) was significant (p < .001)." */
const OF_A_MODEL = /\b(?:model|equation|regression)\b|نموذج|معادل/;
/** One result of several without its name: "only the last outcome did". */
const UNNAMED = /\b(?:others?|another|last|latter|former|remaining|rest|one of|outcomes?|dependent variables?)\b|(?<!\p{L})[وفبل]?(?:ال)?(?:اخر|اخري|اخير|اخيره|باقي|بقيه|متبقي|متبقيه|احد|احدي)(?!\p{L})/u;
/** The same after the last name: "trust did not differ; the third measure did", "the test results did". */
const NEW_SUBJECT = /[,;:،؛].*(?:\b(?:second|third|fourth|fifth|sixth|variables?|measures?|scales?|results|scores|dimensions?|ax[ie]s|constructs?|ones?|tests?)\b|(?<!\p{L})[وفبل]?(?:لل|ال)?(?:متغير|متغيرات|مقياس|مقاييس|بعد|ابعاد|محور|محاور|نتائج|درجات|ثاني|ثانيه|ثالث|ثالثه|رابع|رابعه)(?!\p{L}))/u;
/** "Workload did not matter; the strongest coefficient was B = 0.48", "workload was weak, but one variable had a clear effect". */
const SOME_ONE =
  /(?:[,;:،؛]|\b(?:but|while|whereas|yet)\b)(?:.*\s)?(?:(?:(?:only )?one|another|a (?:single|second|different)|the (?:only|most important|main|best|(?:\p{L}+ly )?(?:strong|larg|bigg|high|great|small|weak|low|clear)est))\s(?:\p{L}+\s)?(?:variables?|predictors?|factors?|measures?|outcomes?|coefficients?|effects?|relations?|relationships?|correlations?|associations?|slopes?|paths?|values?)|[وفبل]?(?:متغير|عامل|منبئ|مقياس)\s(?:واحد|اخر|ثان)|[وفبل]?(?:اقوي|اكبر|اعلي|ابرز|اهم|اضعف|اقل|اصغر)\s(?:معامل|اثر|تاثير|علاقه|ارتباط|قيمه|متغير|منبئ))(?!\p{L})(?!\s?[,،])/u;
/** The number may be that of a name that stood before: "its effect", "once workload was entered". */
const POINTS_BACK =
  /\b(?:its?|this|they|their|them|these|those|the former|the latter|that (?:remain|held|stay|did|was|is)\w*|add(?:ed|ing|ition)|enter(?:ed|ing)|includ\w*|inclusion)\b|(?<!\p{L})[وفبل]?(?:ال)?(?:اثر|تاثير|ارتباط|علاقت|معامل|قيمت|اسهام|دور|متوسط|انحراف)(?:ها|ه|هما)(?!\p{L})|(?<!\p{L})(?:[وف]?(?:هي|هو|هذا|هذه|ذلك)|[وب]?(?:ادخال|ادخل|دخول|اضافه|اضيف|وجود))(?!\p{L})/u;

const AGAINST = /^[^\p{L}]*(?:vs|versus|against|compared (?:with|to)|مقابل|مقارنه ب)[^\p{L}]*$/u;
/** One more number of the same kind: "3.44 (SD = 0.84) and 3.48 (SD = 0.87)", where the thesis check may know the second only by its SD. */
const isMore = <T extends Told>(first: Group<T>, next: Group<T>) => next.equations[0].statistic === null || first.equations.some((e) => e.statistic === next.equations[0].statistic);
const isOfP = <T extends Told>(g: Group<T>) => g.equations.every((e) => e.statistic === "p");
/** Numbers with their names behind them, where nothing before them names another owner: "M = 3.44, for women, and M = 3.48, for men", "3.24, 3.32 and 3.82 for the first, second and third year". */
function namedBehind<T extends Told>(all: Group<T>[], isShared: (number: T, name: string) => boolean, isOf: (number: T, name: string) => boolean): Map<number, Near> {
  // "0.58 points higher than the first year (p = .006) and 0.50 points higher …": a p that goes with the number before it is no part of the list.
  const groups = all.filter((g, i) => !(i > 0 && isOfP(g) && !isOfP(all[i - 1])));
  const out = new Map<number, Near>();
  const number = (i: number) => groups[i].equations[0];
  const give = (i: number, own: string[]) => {
    const names = new Set(own);
    out.set(i, { ...groups[i].near, names, others: names, since: names, leading: names, behind: new Set(), aside: false });
  };
  for (let start = 0, end = 0; start < groups.length; start = end) {
    // In a text of the assistant "3.24, 3.32 and 3.82" is one average and two numbers without a word of their own.
    for (end = start + 1; end < groups.length && isMore(groups[start], groups[end]); ) end++;
    const run = Array.from({ length: end - start }, (_, k) => start + k);
    /** The names before a number that all of these can share, such as the outcome; null when it has another one. */
    const commonOf = (of: number[]) => {
      const { names, behind } = groups[of[0]].near;
      const before = [...names].filter((n) => !behind.has(n));
      // "The first year scored 0.58 points higher than the third and 0.50 higher than the second": both are told of the first.
      return groups[of[0]].near.compares || before.every((n) => of.every((i) => isShared(number(i), n))) ? before : null;
    };
    const isAnyOrder = (of: number[], heads: string[]) => of.every((i) => heads.some((n) => isOf(number(i), n)));
    // One list of names behind a list of numbers.
    for (const last of run) {
      const heads = [...groups[last].near.behind];
      let first = last;
      while (first > start && groups[first - 1].near.behind.size === 0 && groups[first - 1].near.after.size === 0 && (first === last || groups[first].near.names.size === 0)) first--;
      // "3.24, 3.32 and 3.82 for smokers (yes) and …": a list that cannot be read says nothing for sure.
      if (heads.length < 2 && first < last && groups[last].near.more) out.set(last, { ...groups[last].near, strange: true, unknown: true });
      if (heads.length < 2 || first === last) continue;
      const of = run.filter((i) => i >= first && i <= last).slice(-heads.length);
      const common = commonOf(of) ?? [];
      const isKnown = of.length === heads.length && isAnyOrder(of, heads);
      of.forEach((i, k) => (isKnown ? give(i, [heads[k], ...common]) : give(i, [...heads, ...common])));
    }
    // Each number with its own.
    const each = run.slice(run.map((i) => groups[i].near.behind.size === 0 || out.has(i)).lastIndexOf(true) + 1);
    const common = each.length > 0 ? commonOf(each) : null;
    if (common && isAnyOrder(each, each.flatMap((i) => [...groups[i].near.behind]))) for (const i of each) give(i, [...groups[i].near.behind, ...common]);
  }
  return new Map([...out].map(([i, near]) => [all.indexOf(groups[i]), near]));
}

/** "Trust and workload had means of 3.43 and 3.46": the first number is for the first name. `isShared`: the number may belong to this name together with another one. `isOf`: it belongs to this name. */
export function lists<T extends Told>(groups: Group<T>[], isShared: (number: T, name: string) => boolean, isOf: (number: T, name: string) => boolean): Group<T>[] {
  const behind = namedBehind(groups, isShared, isOf);
  const out = groups.map((g, i) => (behind.has(i) ? { ...g, near: behind.get(i)! } : g));
  for (let i = 0; i < out.length; i++) {
    if (behind.has(i)) continue;
    let end = i + 1;
    const { near } = out[i];
    const isNext = (g: Group<T> | undefined) => g && g.near.names.size === 0 && g.near.others.size === 0 && !g.near.strange && isMore(out[i], g);
    while (isNext(out[end])) end++;
    const count = end - i;
    // "Women had a lower mean than men (M = 3.44 vs. M = 3.48)": here a name that is only compared with counts, too.
    const isAgainst = count === 2 && AGAINST.test(out[i + 1].before);
    const said = [...(isAgainst ? near.others : near.names)];
    // "The role of workload was minor (β = .48 versus β = .12)": the first number may be that of a name in another sentence.
    if (isAgainst) out[i] = { ...out[i], near: { ...near, strange: true, unknown: true } };
    if (count < 2 || said.length < count) continue;
    const run = out.slice(i, end).map((g) => g.equations[0]);
    const common = said.filter((n) => run.every((e) => isShared(e, n)));
    const heads = said.filter((n) => !common.includes(n));
    // In "the year affected trust" the two names are no list.
    const isPair = heads.some((n, k) => near.by.has(n) || (!near.goal.has(n) && heads.slice(k + 1).some((o) => near.goal.has(o))));
    if (heads.length !== count || isPair || (isAgainst && !run.every((e, k) => isOf(e, heads[k])))) continue;
    for (let k = 0; k < count; k++) {
      const names = new Set([heads[k], ...common]);
      out[i + k] = { ...out[i + k], near: { ...near, names, others: names, since: names, goal: new Set([...near.goal].filter((n) => names.has(n))), excluded: new Set(), aside: false } };
    }
    i = end - 1;
  }
  return out;
}
