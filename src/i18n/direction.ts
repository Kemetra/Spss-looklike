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

const LETTER_FROM_RIGHT = /[ـ\p{Script=Arabic}\p{Script=Hebrew}]/u;
const LAST_LETTER = /[\p{L}\u200e\u200f](?=[^\p{L}\u200e\u200f]*$)/u;
/** A dash that touches a word is no minus, but "و-0.5" is "and -0.5": Arabic writes these words of one letter without a space. */
const NUMBER = String.raw`(?:(?<!(?!ـ)[\p{L}\p{N}]|[\p{N}%]\s)[-−+]|(?<=(?<!\p{L})[وفبكل])[-−+])?\.?\d(?:[\d.,:/]*\d)?%?`;
/** A range, a date or a difference, such as "18-25" and "-0.2 - -0.1", or the two ends of an interval in their brackets. What is marked already stays as it is. */
const PAIR = new RegExp(String.raw`\u2066[^\u2069]*\u2069|\u200e[^\u200e]*\u200e|(?<![\w.%])(?:${NUMBER}(?:\s?[-−–—\u2011×+]\s?${NUMBER.replace("|[\\p{N}%]\\s", "")})+|\[${NUMBER}, ${NUMBER}\])`, "gu");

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
    .replace(/(?<=[A-Za-z0-9)\]%?!.\u200e])»(?=[^\p{L}\p{N}\u200f]*[A-Za-z0-9])/gu, "»\u200f")
    .replace(PAIR, (pair, at: number, all: string) => {
      // After English, as in "CI [0.066, 0.934]", it is in its order already, and has to stay beside its word.
      const before = all.slice(0, at).match(LAST_LETTER)?.[0] ?? "";
      const fromRight = before === "\u200f" || LETTER_FROM_RIGHT.test(before);
      const inOrder = before ? !fromRight : /^\d[\d.,:/-]*$/.test(pair);
      return /^[\u2066\u200e]/.test(pair) || inOrder ? pair : `\u2066${pair}\u2069`;
    });

const MARK = { ltr: "\u2066", rtl: "\u2067", auto: "\u2068" };
/** "Name: 1.20 → 2.30", where the pointer rests on a drawing. After an Arabic name the numbers would change places. */
export const withNumbers = (name: string, numbers: string): string => `${name}: ${directionOf(numbers) === "ltr" ? `\u2066${numbers}\u2069` : numbers}`;
/** A name inside a sentence of the page, which keeps its own direction. Only for text on the screen. */
export const isolated = (text: string, locale: "ar" | "en"): string => {
  const dir = directionOn(locale === "ar" ? "rtl" : "ltr", text);
  return `${MARK[dir]}${dir === "rtl" ? signsInPlace(text) : text}\u2069`;
};
