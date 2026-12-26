import type { PlanLine } from "../types/dataAnalysis";
import { parseHypotheses, type HypothesisKind } from "./chapter";
import { plainText } from "./questionnaire";

/** The parts of a research plan, found by their headings. */
export type SectionKind = "goals" | "questions" | "hypotheses" | "variables" | "tools" | "other";
export interface PlanSection {
  id: number;
  title: string;
  kind: SectionKind;
  lines: string[];
}

/** What says which columns a hypothesis is about. The person can tick others too. */
export const SENT_FIRST: readonly SectionKind[] = ["goals", "questions", "hypotheses", "variables"];

/** The word that names a section, as it reads after `plainText`. */
const NAMES: [SectionKind, RegExp][] = [
  ["hypotheses", /^((ال)?فرضيات|(ال)?فروض|(ال)?فرضيه|(ال)?فرض|hypothes[ei]s)$/],
  ["questions", /^(و?(ال)?اسئله|و?اسئلتها|(ال)?تساولات|(ال)?تساؤلات|questions?)$/],
  ["goals", /^((ال)?اهداف|(ال)?هدف|objectives?|aims?|goals?|purpose)$/],
  ["variables", /^((ال)?متغيرات|variables?)$/],
  ["tools", /^((ال)?اداه|(ال)?ادوات|(ال)?استبيان|(ال)?استبانه|(ال)?مقياس|(ال)?مقاييس|instruments?|measures?|questionnaire|scales?)$/],
];
/** "1-2", "أولًا:", "ثالثًا -" and "(ج)" before the name of a section. */
const NUMBER = /^\s*(?:[\d٠-٩]+(?:\s*[-./]\s*[\d٠-٩]+)*\s*[-–—.):/]*|\(?[\p{L}]\)|(?:أولا|ثانيا|ثالثا|رابعا|خامسا|سادسا|سابعا|ثامنا|تاسعا|عاشرا)ً?\s*[-–—:.،]?)\s*/u;
const TITLE_WORDS = 7;

const wordsOf = (text: string) => plainText(text).split(" ").filter(Boolean);

function kindOfTitle(title: string): SectionKind {
  const said = wordsOf(title.normalize("NFKC").replace(NUMBER, ""));
  // "Objectives of the study" and "Research hypotheses" name it early; a later word is only about it.
  for (const word of said.slice(0, 3)) {
    const found = NAMES.find(([, name]) => name.test(word));
    if (found) return found[0];
  }
  return "other";
}

/** Whether a line that is no heading in Word reads like one. */
function readsLikeTitle(line: PlanLine): boolean {
  const text = line.text.trim();
  const count = wordsOf(text).length;
  if (line.table || count === 0 || count > TITLE_WORDS || /[.؟?،,؛;]$/.test(text)) return false;
  return line.bold || (kindOfTitle(text) !== "other" && (/[:：]$/.test(text) || count <= 4));
}

/** The plan by sections. What stands before the first heading is a section without a name. */
export function sectionsOf(lines: PlanLine[]): PlanSection[] {
  const sections: (PlanSection & { level: number | null })[] = [];
  const open = (title: string, kind: SectionKind, level: number | null) => sections.push({ id: sections.length + 1, title, kind, level, lines: [] });
  for (const line of lines) {
    const text = line.text.trim();
    if (!text) continue;
    const now = sections.at(-1);
    const heading = !line.table && line.level !== null;
    if (heading || readsLikeTitle(line)) {
      const kind = kindOfTitle(text);
      // "The first main hypothesis" under "Hypotheses" is a part of it, and so is every smaller heading.
      const inside =
        now !== undefined &&
        now.kind !== "other" &&
        (kind === now.kind ? now.level !== null && (line.level ?? 99) > now.level || now.level === null : kind === "other" && now.level !== null && (line.level ?? 99) > now.level);
      if (!inside) {
        open(text.replace(/\s*[:：]\s*$/, ""), kind, line.level);
        continue;
      }
    }
    if (sections.length === 0) open("", "other", null);
    sections.at(-1)!.lines.push(text);
  }
  return sections.filter((s) => s.lines.length > 0).map(({ level: _, ...s }) => s);
}

/** Text that was pasted instead of a file. One line without a heading is still worth reading. */
export const linesOfText = (text: string): PlanLine[] => text.split(/\r?\n/).flatMap((line) => (line.trim() ? [{ text: line.trim(), level: null, bold: false, table: false }] : []));

/** Whether two texts are one hypothesis: a full stop or a vowel sign makes no other one. */
export const sameHypothesis = (a: string, b: string) => plainText(a) === plainText(b);

export interface FoundHypothesis {
  text: string;
  kind: HypothesisKind;
  section: string;
}

/** A sentence that says something, and not "the study tests the following hypotheses:". */
const saysSomething = (text: string) => wordsOf(text).length >= 4 && !/[:：]$/.test(text.trim());

/** Every line that reads like a hypothesis; the questions of the study when the plan has no hypotheses. */
export function hypothesesIn(sections: PlanSection[]): FoundHypothesis[] {
  for (const kind of ["hypotheses", "questions"] as const) {
    const found = sections
      .filter((s) => s.kind === kind)
      .flatMap((s) => s.lines.flatMap((line) => parseHypotheses(line).filter((h) => saysSomething(h.text)).map((h) => ({ ...h, kind: kind === "questions" ? ("question" as const) : h.kind, section: s.title }))));
    if (found.length > 0) return found;
  }
  return [];
}

/** Hypotheses of the plan that no row of the map speaks of. */
export function leftOut(sections: PlanSection[], taken: string[]): FoundHypothesis[] {
  const known = taken.map(plainText);
  return hypothesesIn(sections).filter((h) => {
    const text = plainText(h.text);
    return !known.some((k) => k.length > 0 && (text.includes(k) || k.includes(text)));
  });
}
