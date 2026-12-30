/** A letter that is written from the right: Arabic, Hebrew and their relatives. */
const FROM_RIGHT = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/;
/** Arabic with an English word or a number of its own in it still reads from the right: "Q1 الرضا". So does a text that was marked for it. */
export const directionOf = (text: string): "rtl" | "ltr" => (text.includes("\u200f") || FROM_RIGHT.test(text) ? "rtl" : "ltr");

/** An English word in small letters that stands by itself. A code, a file, an address or the name of a brand is none. */
const SMALL_WORD = /(?<![\p{L}\p{N}_@/.-])[a-z]{2,}(?![\p{L}\p{N}_@/-]|\.[\p{L}\p{N}]|:\/\/)/u;
/** English after a colon, behind the last letter of a name that is written from the right: "القياس القبلي: Mean". */
const ENGLISH_END = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff][^\p{L}]*: [A-Za-z][^\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]*$/u;

/**
 * The direction of a name on a page. Left alone, a browser takes it from the first letter, and an Arabic page would
 * show "QU1: المكان هادئ" from its end. On an English page a name can also be an Arabic sentence, which decides for
 * itself. But where the app joins names with words of its own, as in "البعدي minus القبلي", the line is English: from
 * the right it would say the opposite. The page for a browser has the same rule, `way` in table_shape.rs, and both
 * are held against directions.json.
 */
export const directionOn = (page: "rtl" | "ltr", text: string): "rtl" | "ltr" | "auto" => {
  if (directionOf(text) === "ltr" || page === "rtl") return directionOf(text);
  return SMALL_WORD.test(text) || ENGLISH_END.test(text) ? "ltr" : "auto";
};

/** `\p{Alphabetic}` takes the vowel marks of Arabic with the letters, as `is_alphabetic` does in table_shape.rs. */
const LAST_LETTER = /[\p{Alphabetic}\u200e\u200f](?=[^\p{Alphabetic}\u200e\u200f]*$)/u;
/** A dash that touches a word is no minus, but "و-0.5" is "and -0.5": Arabic writes these words of one letter without a space. */
const NUMBER = String.raw`(?:(?<!(?!ـ)[\p{Alphabetic}\p{N}]|[\p{N}%]\s)[-−+]|(?<=(?<!\p{Alphabetic})[وفبكل])[-−+])?\.?\d(?:[\d.,:/]*\d)?%?`;
/** A range, a date or a difference, such as "18-25" and "-0.2 - -0.1", or the two ends of an interval in their brackets. What is marked already stays as it is. */
/** Between two marks with an Arabic word there, each mark belongs to something else: “ذكور”\u200e and “إناث”\u200e. */
const MARKED = String.raw`\u2066[^\u2069]*\u2069|\u200e[^\u200e\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]*\u200e`;
const PAIRS = String.raw`(?<![\w.%])(?:${NUMBER}(?:\s?[-−–—\u2011×+]\s?${NUMBER.replace("|[\\p{N}%]\\s", "")})+|\[${NUMBER}, ${NUMBER}\])`;
const PAIR = new RegExp(`${MARKED}|${PAIRS}`, "gu");
/** The same, and a number that has a sign of its own: "-0.5" and "+60". */
const PAIR_OR_SIGNED = new RegExp(`${MARKED}|${PAIRS}|(?=[-−+])${NUMBER}(?!%?\\w|[.,:/]\\d)`, "gu");

/** After English, as in "CI [0.066, 0.934]", numbers are in their order already, and have to stay beside their word. */
const isTurned = (numbers: string, textBefore: string): boolean => {
  if (/^[\u2066\u200e]/.test(numbers)) return false;
  const before = textBefore.match(LAST_LETTER)?.[0];
  return before ? before === "\u200f" || FROM_RIGHT.test(before) : !/^\d[\d.,:/-]*$/.test(numbers);
};

/**
 * For a line that is read from the right, with English names in it. A question keeps its question mark at its end, where
 * the line would else show "?How old are you", and a name keeps both of its quotation marks before a bracket: «A» (5%).
 * After Arabic letters, a line between two numbers turns them round: an age of "18-25" would be shown as "25-18".
 */
export const signsInPlace = (text: string): string =>
  text
    .replace(/([A-Za-z0-9][)\]]*[?!]+)(?![?!\u200e]|[\s([]*[A-Za-z0-9])/g, "$1\u200e")
    // Only where English or a number comes next, or before: Arabic letters keep the marks in place by themselves.
    .replace(/(?<=[A-Za-z0-9][^\p{L}\p{N}»]*)«(?=[A-Za-z0-9])/gu, "\u200f«")
    // A Greek letter opens the numbers of some tests: «prog» (χ²(4) = 16.604).
    .replace(/(?<=[A-Za-z0-9)\]%?!.\u200e])»(?=[^\p{L}\p{N}\u200f]*[A-Za-z0-9\p{Script=Greek}])/gu, "»\u200f")
    .replace(PAIR, (pair, at: number, all: string) => (isTurned(pair, all.slice(0, at)) ? `\u2066${pair}\u2069` : pair));

/** A number of its own, or an interval, between the marks that keep it from left to right. */
const OWN_NUMBER = String.raw`\u200e(?=[^\u200e\p{L}\d]*\d)[^\u200e\p{L}]*\u200e%?`;
/** One such number or a list of them behind an Arabic word, up to the next number. */
const NUMBERS = new RegExp(String.raw`(\p{Script=Arabic}[\s\d%:=.]*|\u200f[\s،؛:.]*)(${OWN_NUMBER}(?:[،؛:.]\s*${OWN_NUMBER})*)([،؛:.]\s*(?=\u200e)|\s*\((?=\u200e))?`, "gu");
const IN_LIST = new RegExp(String.raw`(${OWN_NUMBER})(?=[،؛:.])`, "gu");

/**
 * A number belongs to the Arabic word before it: "فترة الثقة 95% [0.092, 0.548]، p = .003". With only a comma, a colon
 * or a bracket between them, that number and the next one make one stretch from the left, and the next one would be
 * drawn beside the word. A mark from the right behind the number keeps them apart.
 */
export const numbersFollow = (text: string): string =>
  text.replace(NUMBERS, (_, word: string, numbers: string, next: string | undefined) => `${word}${numbers.replace(IN_LIST, "$1\u200f")}${next === undefined ? "" : `\u200f${next}`}`);

/** A part of a text. `turned`: numbers that a browser would draw in the wrong order. `behind`: they follow a word that is written from the right, and stay at its left side. */
export interface TextPart {
  text: string;
  turned?: boolean;
  behind?: boolean;
}

/**
 * Any line with words in it that are written from the right, on a page of either language, in parts: an English page
 * too would show "العمر 18-25" as 25-18. The letters stay as they are.
 */
export function numbersApart(text: string, line: "rtl" | "ltr" = directionOf(text)): TextPart[] {
  if (line === "ltr") return [{ text }];
  const parts: TextPart[] = [];
  let done = 0;
  for (const { 0: found, index } of text.matchAll(PAIR_OR_SIGNED)) {
    const before = text.slice(0, index);
    if (!isTurned(found, before)) continue;
    if (index > done) parts.push({ text: text.slice(done, index) });
    parts.push({ text: found, turned: true, behind: LAST_LETTER.test(before) });
    done = index + found.length;
  }
  if (done < text.length || parts.length === 0) parts.push({ text: text.slice(done) });
  return parts;
}

/** The same with marks, for a drawing and for a list to choose from, which hold letters only. */
export const numbersInPlace = (text: string, line?: "rtl" | "ltr"): string =>
  numbersApart(text, line)
    .map((p) => (p.turned ? `\u2066${p.text}\u2069${p.behind ? "\u200f" : ""}` : p.text))
    .join("");

const MARK = { ltr: "\u2066", rtl: "\u2067", auto: "\u2068" };
/** "Name: 1.20 → 2.30", where the pointer rests on a drawing. After an Arabic name the numbers would change places. */
export const withNumbers = (name: string, numbers: string): string => `${numbersInPlace(name)}: ${directionOf(numbers) === "ltr" ? `\u2066${numbers}\u2069` : numbers}`;
/** A name inside a sentence of the page, which keeps its own direction. Only for text on the screen. */
export const isolated = (text: string, locale: "ar" | "en"): string => {
  const dir = directionOn(locale === "ar" ? "rtl" : "ltr", text);
  return `${MARK[dir]}${numbersInPlace(dir === "rtl" ? signsInPlace(text) : text)}\u2069`;
};
