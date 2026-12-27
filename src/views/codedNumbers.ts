import type { DataColumn } from "../types/dataAnalysis";
import { fold } from "./openAnswers";

/** What is numbered and not measured: branch 12 is not more than branch 5. */
const NUMBERED = new Set(
  (
    "code id zip city branch department school governorate region area country faculty college university major occupation nationality " +
    "كود رمز رقم محافظه مدينه فرع قسم اداره مدرسه كليه جامعه منطقه دوله تخصص مهنه وظيفه جنسيه"
  ).split(" "),
);
/** A longer text is a question, in which such a word can stand for anything. */
const MOST_WORDS = 3;

const isNumbered = (name: string) => {
  const words = fold(name).split(" ");
  return words.length <= MOST_WORDS && words.some((w) => NUMBERED.has(w) || NUMBERED.has(w.replace(/^ال/, "")));
};

/**
 * Whether the numbers of a column may be codes for groups, which only the person can say. With few different
 * numbers that is always worth asking; with more, such as the codes of 27 governorates, when the name says so.
 */
export function mayBeCodes(c: DataColumn): boolean {
  if (c.kind !== "numeric") return false;
  if (c.categorical) return true;
  const numbers = [c.low, c.high, ...(c.usual ?? [])];
  const shared = c.valid >= 2 * c.distinct;
  return !c.origin && !c.aboutReply && shared && numbers.every((n) => typeof n === "number" && Number.isInteger(n)) && [c.name, c.description ?? ""].some(isNumbered);
}
