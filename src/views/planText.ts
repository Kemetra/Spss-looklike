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
  /** For lines that were gathered from several places: the heading above each. */
  from?: string[];
}
/** The heading above a line, as it reads in the file. */
export const headingOf = (section: PlanSection, line: number): string => section.from?.[line] ?? section.title;

/** Headings over what says how the study is analysed. */
const METHODS = /منهج|طريق[ةه]|[إا]جراءات|[أا]ساليب|تحليل|[إا]حصائ|معالج[ةه]|نموذج|اختبار|ثبات|صدق|قياس|\b(method|analy[sz]|statistic|procedure|model|design|test|measure|reliab|valid|regression|assumption|correlation|normality)/i;
/** Earlier studies used many methods that are not the plan's own. */
const OTHERS = /دراسات|سابق|مراجع|أدبيات|literature|previous|prior|related|references|review/i;
/** Whether a line stands where the plan tells how it tests its hypotheses. */
export function saysHow(section: PlanSection, line: number): boolean {
  const title = headingOf(section, line);
  return (section.kind === "hypotheses" || METHODS.test(title)) && !OTHERS.test(title);
}
/** A long sentence is cut around the place that matters, between two words. */
export function cutAround(text: string, at: number, longest: number): string {
  if (text.length <= longest) return text;
  const from = Math.max(0, Math.min(at - longest / 2, text.length - longest));
  const part = text.slice(from, from + longest);
  const start = from > 0 ? `…${part.replace(/^\S*\s/, "")}` : part;
  return from + longest < text.length ? `${start.replace(/\s\S*$/, "")}…` : start;
}
export const sentencesOf = (line: string): string[] => line.split(/(?<=[.!?؟])\s+/).flatMap((x) => x.trim() || []);

/** What says which columns a hypothesis is about. */
const SENT_FIRST: readonly SectionKind[] = ["goals", "questions", "hypotheses", "variables"];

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

/** The text by its headings. What stands before the first one is a section without a name. */
export function sectionsByHeading(lines: PlanLine[]): PlanSection[] {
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
/** A whole file by sections: those of its headings, and the hypotheses that stand between them. */
export const sectionsOf = (lines: PlanLine[]): PlanSection[] => withScattered(sectionsByHeading(lines));

const count = (text: string, what: RegExp) => text.match(what)?.length ?? 0;
const isArabic = (lines: string[]) => {
  const text = lines.join(" ");
  return count(text, /[\u0621-\u064a]/g) > count(text, /[a-z]/gi);
};
const isRow = (line: string) => line.includes(" | ");
/** Numbers such as .413 and 5.27. The usual levels, .05 and .01, are part of many hypotheses. */
const numbersIn = (line: string) => (line.match(/(?<![\d.٫])\d*[.٫]\d{2,}(?![\d.٫])/g) ?? []).filter((n) => !/^0?[.٫](05|01|001)$/.test(n)).length;
/** A finished thesis speaks of its hypotheses again where it tells the results. */
const tellsResults = (s: PlanSection) => s.lines.reduce((n, line) => n + numbersIn(line), 0) >= 3;

/** "H1a." or "الفرضية الفرعية الأولى:" before a hypothesis, as one form of it. */
const LABEL = /^\s*\(?((?:H|ف)\s*[\d٠-٩]+(?:[.-][\d٠-٩]+)?[a-z]?|(?:ال)?(?:فرض|فرضي[ةه])\s[^:：؟?]{0,40}|(?:null |research |main |alternative )?hypothesis\s[^:?]{0,20})\)?\s*(?:[:：]|[.)–-](?=\s))/i;
function labelOf(line: string): string | null {
  const label = isRow(line) || numbersIn(line) > 0 ? undefined : LABEL.exec(line)?.[1];
  return label && saysSomething(line.replace(LABEL, "")) ? plainText(label).replace(/\s/g, "") : null;
}

/** The sections that are about the study itself, and not its results or its summary in the other language. */
function ownSections(sections: PlanSection[]): PlanSection[] {
  const arabic = isArabic(sections.flatMap((s) => s.lines));
  const inOwn = (s: PlanSection) => isArabic(s.lines) === arabic;
  return sections.filter((s) => {
    if ((s.kind === "hypotheses" || s.kind === "questions") && tellsResults(s)) return false;
    return inOwn(s) || !sections.some((o) => o.kind === s.kind && inOwn(o));
  });
}

/** With one more section when the hypotheses stand one by one between the paragraphs, as in the chapters of many theses. */
function withScattered(sections: PlanSection[]): PlanSection[] {
  const arabic = isArabic(sections.flatMap((s) => s.lines));
  const own = sections.filter((s) => isArabic(s.lines) === arabic && !tellsResults(s));
  const stated = own.filter((s) => s.kind === "hypotheses").flatMap((s) => s.lines);
  const known = new Set(stated.flatMap((line) => labelOf(line) ?? []));
  // Where the hypotheses have no numbers, "H1:" elsewhere may be about the test that they need.
  if (stated.some(saysSomething) && known.size === 0) return sections;
  const found = new Map<string, { line: string; section: PlanSection }>();
  for (const s of own) {
    if (s.kind === "hypotheses") continue;
    for (const line of s.lines) {
      const label = labelOf(line);
      if (label === null || known.has(label) || found.has(label)) continue;
      found.set(label, { line, section: s });
    }
  }
  const all = [...found.values()];
  if (all.length === 0 || all.length + known.size < 2) return sections;
  const names = all.map(({ line }) => LABEL.exec(line)![1]!.trim());
  const word = !arabic ? "Hypotheses" : names.some((n) => /^(ال)?فرض\s/.test(n)) ? "الفروض" : "الفرضيات";
  const gathered: PlanSection = { id: 0, title: `${word} (${[...new Set([names[0], names.at(-1)])].join(" – ")})`, kind: "hypotheses", lines: all.map((x) => x.line), from: all.map((x) => x.section.title) };
  const at = sections.indexOf(all[0]!.section);
  return [...sections.slice(0, at), gathered, ...sections.slice(at)].map((s, i) => ({ ...s, id: i + 1 }));
}

/** The sections to send or to read first. The person can tick others too. */
export const tickedFirst = (sections: PlanSection[]): number[] => ownSections(sections).filter((s) => SENT_FIRST.includes(s.kind)).map((s) => s.id);

/** Text that was pasted instead of a file. One line without a heading is still worth reading. */
export const linesOfText = (text: string): PlanLine[] => text.split(/\r?\n/).flatMap((line) => (line.trim() ? [{ text: line.trim(), level: null, bold: false, table: false }] : []));

/** Whether two texts are one hypothesis: a full stop or a vowel sign makes no other one. */
export const sameHypothesis = (a: string, b: string) => plainText(a) === plainText(b);

export interface FoundHypothesis {
  text: string;
  kind: HypothesisKind;
  section: string;
}

/** The verb of a claim. "Stress predicts burnout" is a whole hypothesis, and "Group differences test" is a heading. */
const CLAIMS = /(?:^| )(?:[يت](?:ؤثر|وثر|رتبط|ختلف|توسط|عدل|سهم|ساهم|فسر|تنبا|نبئ|ؤدي|ودي|عزز|حسن|زيد|قلل|خفض|رفع|ضعف|وجد)|affects?|predicts?|influences?|relates?|differs?|mediates?|moderates?|explains?|determines?|increases?|reduces?|decreases?|improves?|lowers?|raises?)(?= |$)/;
/** A sentence that says something, and not "the study tests the following hypotheses:". */
function saysSomething(text: string): boolean {
  const count = wordsOf(text).length;
  return (count >= 4 || (count === 3 && CLAIMS.test(plainText(text)))) && !/[:：]$/.test(text.trim());
}
/** The title of a table or a figure and the note under it. */
const CAPTION = /^\s*(table|figure|note|source|(ال)?جدول|(ال)?شكل|ملاحظ[ةه]|ملحوظ[ةه]|المصدر)(\s*[(\d٠-٩][^:：]*)?\s*[:：.]/i;

/** "H1a" alone in a cell of a table. */
const CODE = /^\s*(?:H|ف)\s*([\d٠-٩]+(?:[.-][\d٠-٩]+)?)([a-z]?)\s*$/i;
/** "H1a–e:" or "H2 to H5:", one sentence for several hypotheses. */
const RANGE = /^\s*\(?(?:H|ف)\s*([\d٠-٩]+)([a-z]?)\s*(?:[-–—]|to|through|[إا]ل[ىي])\s*(?:(?:H|ف)\s*)?([\d٠-٩]*)([a-z]?)\)?\s*[:：.)–—-]\s*/i;
const numberOf = (digits: string) => Number(digits.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)));
/** What one sentence says of several hypotheses, and whether it speaks of the one with this code. */
function rangeOf(line: string): { says: string; holds: (code: string) => boolean } | null {
  const [label, from, first, to, last] = isRow(line) ? [] : (RANGE.exec(line) ?? []);
  const says = label === undefined ? "" : line.slice(label.length).trim();
  if (!saysSomething(says) || numbersIn(line) > 0) return null;
  const [low, high] = [numberOf(from), to ? numberOf(to) : numberOf(from)];
  const byLetter = !!first && !!last && low === high;
  if (!byLetter && (high <= low || first || last)) return null;
  return {
    says,
    holds: (code) => {
      const [, n, letter] = CODE.exec(code) ?? [];
      if (n === undefined) return false;
      const at = numberOf(n);
      const own = letter.toLowerCase();
      return byLetter ? at === low && own >= first.toLowerCase() && own <= last.toLowerCase() && own !== "" : at >= low && at <= high && own === "";
    },
  };
}
const cellsOf = (row: string) => row.split(" | ").map((c) => c.trim());
const codeAt = (row: string) => cellsOf(row).findIndex((c) => CODE.test(c));
/** "First" in a column that counts the rows. */
const COUNTS = /^\s*(?:first|second|third|fourth|fifth|sixth|seventh|(?:ال)?(?:[أا]ول[ىي]?|ثاني[ةه]?|ثالث[ةه]?|رابع[ةه]?|خامس[ةه]?|سادس[ةه]?|سابع[ةه]?))\s*$/i;
/**
 * What a row of a table is about, and the short form of it in a cell of its own. `beside`: the rows of its table with it. It is the first
 * cell that no other row has: the outcome is often the same, and the test or the expected sign stands further on. Where only several cells
 * together tell the rows apart, it is all of them.
 */
function nameIn(row: string, beside: string[]): string {
  const rows = [...new Set([row, ...beside])].map(cellsOf);
  const kinds = (i: number) => new Set(rows.map((r) => r[i])).size;
  const at = rows[0].flatMap((c, i) => (/\p{L}/u.test(c) && !CODE.test(c) && !COUNTS.test(c) ? [i] : []));
  // "AB1–AB4" are the items of a scale.
  const plain = (c: string) => !/\d/.test(c) || wordsOf(c).length > 2;
  const isShort = (c: string) => /^[A-Z]{2,6}$/.test(c);
  const own = at.filter((i) => kinds(i) === rows.length).map((i) => rows[0][i]).filter(plain);
  const full = own.filter((c) => !isShort(c));
  const name = rows.length === 1 ? own.reduce((a, b) => (b.length > a.length ? b : a), "") : (full.find((c) => !/\d/.test(c)) ?? full[0] ?? own[0]);
  if (!name) return at.filter((i) => kinds(i) > 1).map((i) => rows[0][i]).filter(plain).join(/[\u0621-\u064a]/.test(row) ? "، " : ", ");
  const short = own.find((c) => isShort(c) && c !== name && !name.includes(c));
  return short ? `${name} (${short})` : name;
}
/** The rows that are built like this one, each with the number of a hypothesis in the same place: its own table. */
const likeIt = (row: string, sections: PlanSection[]) => {
  const [at, size] = [codeAt(row), cellsOf(row).length];
  return sections.flatMap((s) => s.lines).filter((r) => isRow(r) && cellsOf(r).length === size && codeAt(r) === at);
};
/**
 * The hypothesis that a row of a table stands for, in the words of the plan: the sentence that has its number, or what one sentence says of
 * several with the name of this one before it. Without such a sentence, its longest cell.
 */
export function statementOf(row: string, sections: PlanSection[]): string {
  const cells = cellsOf(row);
  const longest = cells.reduce((a, b) => (b.length > a.length ? b : a));
  const code = cells.find((c) => CODE.test(c));
  if (!code || CLAIMS.test(plainText(longest))) return longest;
  const lines = ownSections(sections).filter((s) => !tellsResults(s)).flatMap((s) => s.lines);
  const label = plainText(code).replace(/\s/g, "");
  const own = lines.find((line) => labelOf(line) === label);
  if (own) return own.replace(LABEL, "").trim();
  const range = lines.flatMap((line) => rangeOf(line) ?? []).find((r) => r.holds(code));
  const name = nameIn(row, likeIt(row, sections).filter((r) => !range || range.holds(cellsOf(r)[codeAt(r)])));
  return range && name ? `${name}: ${range.says}` : name || longest;
}
/** A sentence about several hypotheses as each of them, where a table of the plan says what each is about. */
function eachOf(line: string, sections: PlanSection[]): string[] {
  const range = rangeOf(line);
  if (!range) return [line];
  // A list of sources can name a hypothesis too. The table that names the most of them is the one that is meant.
  let rows = new Map<string, string>();
  for (const first of sections.flatMap((s) => s.lines).filter((r) => isRow(r) && cellsOf(r).some(range.holds))) {
    const table = new Map<string, string>();
    const like = likeIt(first, sections).filter((r) => range.holds(cellsOf(r)[codeAt(r)]));
    const names = like.map((r) => nameIn(r, like));
    if (names.includes("") || new Set(names).size < new Set(like).size) continue;
    for (const row of like) {
      const code = cellsOf(row)[codeAt(row)];
      const key = plainText(code).replace(/\s/g, "");
      if (!table.has(key)) table.set(key, row);
    }
    if (table.size > rows.size) rows = table;
  }
  return rows.size < 2 ? [line] : [...rows].sort(([a], [b]) => a.localeCompare(b, "en", { numeric: true })).map(([, row]) => statementOf(row, sections));
}

/** The lines of a section that may be hypotheses. Rows of a table count where there is nothing else, with their longest cell. */
function claimsOf(section: PlanSection, sections: PlanSection[]): { line: string; section: string }[] {
  const said = section.lines.flatMap((line, i) => (CAPTION.test(line) ? [] : [{ line, section: headingOf(section, i) }]));
  const plain = said.filter(({ line }) => !isRow(line));
  if (plain.some(({ line }) => saysSomething(line))) return plain.flatMap((x) => eachOf(x.line, sections).map((line) => ({ ...x, line })));
  return said.map((x) => ({ ...x, line: isRow(x.line) ? statementOf(x.line, sections) : x.line }));
}

/** Every line that reads like a hypothesis; the questions of the study when the plan has no hypotheses. */
export function hypothesesIn(sections: PlanSection[]): FoundHypothesis[] {
  for (const kind of ["hypotheses", "questions"] as const) {
    const found = sections
      .filter((s) => s.kind === kind)
      .flatMap((s) => claimsOf(s, sections))
      .flatMap(({ line, section }) => parseHypotheses(line).filter((h) => saysSomething(h.text)).map((h) => ({ ...h, kind: kind === "questions" ? ("question" as const) : h.kind, section })));
    if (found.length > 0) return found.filter((h, i) => found.findIndex((o) => sameHypothesis(o.text, h.text)) === i);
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
