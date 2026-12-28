import type { PlanLine } from "../types/dataAnalysis";
import { sentencesOf } from "./planText";
import { plainText } from "./questionnaire";
import { plain } from "./thesisNumbers";

/** Reads the running text of a thesis: which part a line stands in, and its sentences. */

export type PartKind = "abstract" | "method" | "results" | "discussion" | "conclusion";
/** "elsewhere": introductions, earlier studies, lists of hypotheses and references, which say nothing about the results of this study. */
export type Role = PartKind | "elsewhere";

export interface Said {
  /** The sentence as it stands in the file. */
  text: string;
  /** The same with one form of each letter and Western digits; its punctuation stays. */
  read: string;
  role: Role;
  /** The nearest heading above it. */
  heading: string;
  /** Counts the headings, so that two sentences are known to stand under the same one. */
  under: number;
  /** The place of its paragraph among the lines of the file. */
  line: number;
  /** In a text of the assistant: the short line above a list, and "It predicts trust." behind the number. */
  around?: string[];
}

/** One spelling for the letters that Arabic writers use for one another, no vowel signs, small Latin letters. */
export const spelled = (text: string) =>
  plain(text)
    .replace(/[\u064b-\u0652\u0640]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

/** In order: the first that fits decides. "Discussion of the results and earlier studies" is a discussion. */
const ROLES: [Role, RegExp][] = [
  ["discussion", /مناقش|تفسير|\bdiscussion\b|\binterpretation\b/],
  ["elsewhere", /دراسات|سابق|ادبيات|الاطار النظري|مراجع|ملاحق|ملحق|\bliterature\b|\bprevious\b|\bprior\b|\btheoretical\b|\breferences\b|\bbibliography\b|\bappendi/],
  ["conclusion", /خاتم|خلاص|استنتاج|توصيات|\bconclusions?\b|\brecommendations?\b|\bimplications\b/],
  ["results", /نتائج|نتيجه|اختبار (?:ال)?(?:فرض|فروض|صحه)|تحليل البيانات|عرض وتحليل|\bresults?\b|\bfindings\b|\bhypothes[ei]s test|\btest(?:ing|s)? of (?:the )?hypothes|\bdata analysis and\b/],
  ["method", /منهج|اجراءات|(?:ال)?طريقه|عين[هت]|مجتمع الدراسه|مجتمع البحث|اساليب|معالجه (?:ال)?احصائ|معالجات|ادا[هت]|ادوات|صدق|ثبات|\bmethod|\bprocedures?\b|\bsampl|\bparticipants\b|\binstruments?\b|\bmeasures?\b|\bstatistical anal/],
  ["abstract", /ملخص|مستخلص|\babstract\b|\bsummary\b/],
  ["elsewhere", /فرضيات|فروض|اهداف|هدف|اسئله|تساولات|اهميه|مشكله|مقدمه|حدود|مصطلحات|فهرس|شكر|اهداء|\bhypotheses\b|\bobjectives?\b|\baims?\b|\bquestions\b|\bintroduction\b|\bbackground\b|\bproblem\b|\bsignificance of\b|\bdefinitions?\b|\bcontents\b|\backnowledge|\bdedication\b/],
];
const roleOf = (heading: string): Role | null => ROLES.find(([, words]) => words.test(plainText(heading)))?.[0] ?? null;

const LONGEST_HEADING = 12;
/** A line in bold that is not a heading in Word but reads like one. */
const readsLikeHeading = (l: PlanLine) => l.bold && plainText(l.text).split(" ").length <= LONGEST_HEADING && !/[.؟?،,؛;]\s*$/.test(l.text);
/** Bold lines stand under the headings of Word, whatever their level is. */
const BOLD = 99;

/** "Sig. = 0.003" and "M = 3.82 vs. M = 3.24" are one sentence. */
const sentencesIn = (text: string) =>
  sentencesOf(text).reduce<string[]>((all, s) => {
    const last = all[all.length - 1];
    if (last && /(?:^|[\s(])(?:sig|vs|e\.g|i\.e|cf|approx)\.$/i.test(last)) all[all.length - 1] = `${last} ${s}`;
    else all.push(s);
    return all;
  }, []);

/** The sentences of the file with the part they stand in. Rows of tables are left out: the numbers of tables are checked by themselves. */
export function readSentences(lines: PlanLine[]): Said[] {
  const open: { level: number; role: Role | null }[] = [];
  let heading = "";
  let under = 0;
  const out: Said[] = [];
  lines.forEach((l, line) => {
    const text = l.text.trim();
    if (l.table || !text) return;
    if (l.level !== null || readsLikeHeading(l)) {
      const level = l.level ?? BOLD;
      while (open.length > 0 && open[open.length - 1].level >= level) open.pop();
      open.push({ level, role: roleOf(text) });
      heading = text.replace(/\s*[:：]\s*$/, "");
      under++;
      return;
    }
    // "The first hypothesis" under "Results" is a part of the results.
    const role = open.reduceRight<Role | null>((found, o) => found ?? o.role, null) ?? "elsewhere";
    for (const sentence of sentencesIn(text)) out.push({ text: sentence, read: spelled(sentence), role, heading, under, line });
  });
  return out;
}

/** A sentence that tells of someone else's study: "(Smith, 2019)", "[12]". */
export const isCited = (read: string) => /\([^()]*\b(?:19|20)\d\d[a-z]?\b[^()]*\)|\[\d+(?:\s*[,،-]\s*\d+)*\]|\bet al\b/.test(read);
