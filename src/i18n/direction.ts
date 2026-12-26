/** A letter that is written from the right: Arabic, Hebrew and their relatives. */
const FROM_RIGHT = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/;
/** Arabic with an English word or a number of its own in it still reads from the right: "Q1 الرضا". So does a text that was marked for it. */
export const directionOf = (text: string): "rtl" | "ltr" => (text.includes("\u200f") || FROM_RIGHT.test(text) ? "rtl" : "ltr");

/**
 * The direction of a name on a page. Left alone, a browser takes it from the first letter, and an Arabic page would
 * show "QU1: المكان هادئ" from its end. On an English page the name can also be a sentence with one Arabic word.
 */
export const directionOn = (page: "rtl" | "ltr", text: string): "rtl" | "ltr" | "auto" => (directionOf(text) === "ltr" || page === "rtl" ? directionOf(text) : "auto");

const MARK = { ltr: "\u2066", rtl: "\u2067", auto: "\u2068" };
/** A name inside a sentence of the page, which keeps its own direction. Only for text on the screen. */
export const isolated = (text: string, locale: "ar" | "en"): string => `${MARK[directionOn(locale === "ar" ? "rtl" : "ltr", text)]}${text}\u2069`;
