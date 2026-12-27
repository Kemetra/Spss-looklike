import type { Axis, DataColumn, DatasetSummary, Preparation } from "../types/dataAnalysis";
import { stemsOf } from "./namesInText";
import { isUsualAnswer, itemColumns, plainText, questionName, widestRange } from "./questionnaire";

export type Unfit = Preparation["missing"];
/** The axes of a questionnaire as its own text shows them: a heading, and the statements under it that are columns of the file. */
export interface FoundAxis {
  name: string;
  items: string[];
  /** Answers that are none, such as 99. Their items wait until the person says what they mean. */
  unfit?: Unfit;
}

/** An axis has more options than this nowhere, and `prepare.rs` refuses it. */
const MOST_OPTIONS = 11;
export const isScale = (columns: DataColumn[]) => {
  const [low, high] = widestRange(columns);
  return low < high && high - low < MOST_OPTIONS;
};

/** A mistake in typing is as rare as this. The same limit is in `data_check.rs`. */
const RARE_SHARE = 0.005;
type Answers = DataColumn["answers"];
const isRare = (some: Answers, all: Answers) => {
  const cells = (list: Answers) => list.reduce((n, a) => n + a.count, 0);
  return cells(some) === 1 || cells(some) < RARE_SHARE * cells(all);
};
/** The answers that no scale has: a code for "no answer", or 44 in the place of 4. */
const strange = (c: DataColumn) => c.answers.filter((a) => c.suspectCodes.includes(a.value) || Math.abs(a.value) >= MOST_OPTIONS);
/** Whether the column would be an item without a few answers that are none. */
const isAlmostScale = (c: DataColumn) => {
  const out = strange(c);
  const mistyped = out.filter((a) => !c.suspectCodes.includes(a.value));
  return out.length > 0 && c.answers.length - out.length > 1 && (mistyped.length === 0 || isRare(mistyped, c.answers));
};
/**
 * The answers to the items of an axis that are none: 99, or one 6 where all others end at 5. With such an answer the axis would have a
 * wrong range, and its items would be turned round wrongly.
 */
export function misfitsOf(columns: DataColumn[]): Unfit {
  const plain = columns.filter((c) => !isAlmostScale(c));
  const beyond = (c: DataColumn): Answers => {
    const others = plain.filter((o) => o !== c);
    if (others.length < 2 || c.origin) return [];
    const [, high] = widestRange(others);
    const out = c.answers.filter((a) => a.value > high || a.value < 0);
    return isRare(out, c.answers) ? out : [];
  };
  return columns.flatMap((c) => (plain.includes(c) ? beyond(c) : strange(c)).map(({ value }) => ({ column: c.key, value })));
}
/** Each of these answers once. */
export const allOf = (lists: Unfit[]): Unfit => lists.flat().filter((u, i, all) => all.findIndex((o) => o.column === u.column && o.value === u.value) === i);
/** The axis without the items that do not fit yet. An item that does not fit in one axis fits in no other. */
export function fitted<T extends FoundAxis>(axis: T, data: DatasetSummary, axes: FoundAxis[] = [axis]): T & FoundAxis {
  const unfit = allOf(axes.map((a) => misfitsOf(data.columns.filter((c) => a.items.includes(c.key))))).filter((u) => axis.items.includes(u.column));
  return unfit.length > 0 ? { ...axis, items: axis.items.filter((k) => !unfit.some((u) => u.column === k)), unfit } : axis;
}

const PLACE = "(?:ال)?(?:اول|أول|ثان|ثال|راب|خام|ساد|ساب|ثام|تاس|عاش|حادي)[\\p{L}\\u064b-\\u0652]*(?:\\s+عشر)?|[\\d٠-٩]+|[ivxIVX]+|[A-Hأ-ي](?![\\p{L}])|one|two|three|four|five|six|seven|eight|first|second|third|fourth|fifth|sixth";
/** "The independent variable", and in Arabic after the word. */
const ROLE = "(?:in)?dependent|mediat(?:ing|or)|moderat(?:ing|or)|outcome|main|key|latent";
const ROLE_AR = "(?:\\s+(?:ال)?(?:مستقل|تابع|وسيط|معدّ?ل|رئيسي?))";
/** "المحور الأول:", "Section 2 -", "مقياس": a part of the questionnaire, and in the second group a part of a part. */
const PART = new RegExp(`^\\s*(?:[\\d٠-٩]+(?:\\.[\\d٠-٩]+)+\\.?\\s+)?(?:(?:[\\d٠-٩]+|[\\p{L}])\\s*[-–—.)]\\s*)?(?:(${PLACE})\\s*[:：.)–-]\\s*)?(?:((?:ال)?(?:محور|مقياس|استبيان|استبان[ةه]|جزء|قسم|متغير${ROLE_AR}?)|axis|section|part|scale|questionnaire|(?:(?:the\\s+)?(?:${ROLE})\\s+)?variable)|((?:ال)?(?:بعد|بُعد|مجال)|dimension|domain|sub-?scale|factor))(?:\\s+(?:${PLACE})(?![\\p{L}\\d]))?\\s*[:：.–—-]*\\s*`, "iu");
const NUMBERED = /^\s*\(?(?:[\d٠-٩]+|[\p{L}])\s*[-–—.):]\s*/u;
/** What many files put before the statement: "Ease 3: ", "Q3. ", "SAT_3 - ". */
const ITEM_CODE = /^\s*\p{L}[\p{L}\s_]{0,24}?[\s_.-]*[\d٠-٩]+\s*[-–—.):：]\s*/u;
/** The heads of a table of statements. */
const HEADS = /^(?:م|رقم|الرقم|ت|#|no|n|number|(?:ال)?(?:عباره|عبارات|فقره|فقرات|بند|بنود|مفرده|مفردات|سؤال|اسئله|محور|بعد|درجه الموافقه|الاستجابه|ملاحظات)|items?|statements?|questions?|codes?|dimension|axis|response|notes?)$/;
/** Whether a name is only a code, such as "x1", "SAT" or "Item". */
export const isCode = (name: string) => HEADS.test(plainText(name)) || /^(?:[\p{L}_]{0,3}[\s_.-]*[\d٠-٩][\d٠-٩\s_.-]*|\p{L}|[A-Z][A-Z_]{1,7}\d*)$/u.test(name.trim());
/** Facts about people make no axis. */
const PERSONAL = new RegExp(
  "ديمو?غراف|(?:^|\\s)(?:ال)?(?:بيانات|معلومات|خصائص)\\s+(?:ال)?(?:شخصي|أساسي|اساسي|أولي|اولي|عام|وظيفي|تعريفي|خاص[ةه] بال|عن ال|مستجيب|مبحوث|مشارك)|^(?:ال)?(?:بيانات|معلومات)$" +
    "|demograph|^about you$|(?:personal|background|general|basic|respondents?['’]?s?|participants?['’]?s?)\\s+(?:information|data|details|facts|profile|characteristics|questions)|^(?:personal|background|profile)$",
  "i",
);
const MOST_WORDS = 10;
const MOST_LETTERS = 60;

const cellsOf = (line: string) => [...new Set(line.split(" | ").map((c) => c.trim()).filter(Boolean))];
const count = (text: string) => plainText(text).split(" ").filter(Boolean).length;
const isNumber = (text: string) => /^[\s\d٠-٩.()-]+$/.test(text);

interface Heading {
  name: string;
  /** 1 for an axis, 2 for a part of one, 0 for a line that only stands above the statements. */
  rank: 0 | 1 | 2;
}
/** A line above a list of statements as the name of an axis; an empty name when the line says only "The first axis". */
function headingOf(line: string): Heading | null {
  const cells = cellsOf(line).filter((c) => !isNumber(c) && !HEADS.test(plainText(c)) && !isUsualAnswer(c));
  if (cells.length !== 1) return null;
  const part = PART.exec(cells[0]);
  const name = cells[0]
    .slice(part?.[0].length ?? 0)
    .replace(part ? /^$/ : NUMBERED, "")
    // "Job satisfaction (5 items)" and "Job satisfaction:"
    .replace(/\s*\([^()]*[\d٠-٩][^()]*\)\s*$/, "")
    .replace(/[\s:：.،,-]+$/, "")
    .trim();
  if (count(name) > MOST_WORDS || name.length > MOST_LETTERS || /[؟?]$/.test(cells[0])) return null;
  return part || name ? { name, rank: part?.[2] ? 1 : part?.[3] ? 2 : 0 } : null;
}

/** Finds the column that a line of the questionnaire asks about. */
function matcher(data: DatasetSummary, columns: DataColumn[]): (line: string) => string | null {
  const exact = new Map<string, string | null>();
  const labels: { key: string; plain: string; stems: Set<string>[] }[] = [];
  const own = (text: string) => plainText(text.replace(NUMBERED, "")).replace(/^\p{N}+ /u, "");
  for (const c of columns) {
    const name = questionName(data, c);
    const texts = [name, c.description ?? "", /\[(.+)\]\s*$/s.exec(name)?.[1] ?? ""];
    for (const text of new Set([...texts, ...texts.map((t) => t.replace(ITEM_CODE, ""))])) {
      const plain = own(text);
      if (plain.split(" ").length < 2) continue;
      // Two columns with one text are neither.
      exact.set(plain, exact.has(plain) && exact.get(plain) !== c.key ? null : c.key);
      labels.push({ key: c.key, plain, stems: plain.split(" ").map(stemsOf) });
    }
  }
  const near = (plain: string): string | null => {
    const words = plain.split(" ").map(stemsOf);
    if (words.length < 4) return null;
    const alike = labels.filter(({ stems }) => {
      const shared = words.filter((w) => stems.some((s) => [...s].some((x) => w.has(x)))).length;
      return stems.length >= 4 && (2 * shared) / (words.length + stems.length) >= 0.8;
    });
    return new Set(alike.map((l) => l.key)).size === 1 ? alike[0].key : null;
  };
  return (line) => {
    for (const cell of cellsOf(line)) {
      const plain = own(cell);
      const key = exact.get(plain) ?? near(plain);
      if (key) return key;
    }
    return null;
  };
}

/** Columns such as Q1 to Q20 that number the statements and do not quote them. */
function numbered(data: DatasetSummary, columns: DataColumn[]): string[] | null {
  const parts = columns.map((c) => ({ key: c.key, m: /^\s*([\p{L}_ -]{0,12}?)[\s_.-]*([\d٠-٩]+)\s*$/u.exec(questionName(data, c)) }));
  if (parts.length < 4 || parts.some((p) => !p.m) || new Set(parts.map((p) => plainText(p.m![1]))).size > 1) return null;
  const order = parts.map((p) => ({ key: p.key, n: Number(p.m![2].replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))) })).sort((a, b) => a.n - b.n);
  return order.every((o, i) => o.n === i + 1) ? order.map((o) => o.key) : null;
}

/** The name of an axis without "The first axis:" before it. */
export const withoutPart = (name: string): string => name.slice(PART.exec(name)?.[0].length ?? 0).trim() || name;

interface Block extends Heading {
  items: string[];
  /** The axis that a dimension belongs to. */
  parent: Block | null;
}

/** The statements of the text by the headings above them. `itemAt` says which column a line is about. */
function blocksOf(lines: string[], itemAt: (line: string, under: Heading | null) => string | null): Block[] {
  const blocks: Block[] = [];
  const taken = new Set<string>();
  let part: Block | null = null;
  let waiting: Heading | null = null;
  /** The last line that may be a heading; it becomes one only when a statement follows. */
  let above: Heading | null = null;
  const open = (h: Heading) => {
    const block: Block = { ...h, items: [], parent: h.rank === 2 ? part : null };
    if (h.rank === 1) part = block;
    blocks.push(block);
    return block;
  };
  let now: Block | null = null;
  for (const line of lines) {
    const key = itemAt(line, above ?? now);
    if (key !== null) {
      if (above) now = open(above);
      above = null;
      if (now && !taken.has(key)) {
        now.items.push(key);
        taken.add(key);
      }
      continue;
    }
    const h = headingOf(line);
    if (!h) continue;
    // "The first axis" on one line, and its name on the next.
    if (!h.name) {
      waiting = h;
      continue;
    }
    const heading: Heading = waiting && h.rank === 0 ? { ...h, rank: waiting.rank } : h;
    waiting = null;
    // An axis stays open for its dimensions. A plain line does not take the place of a heading that says what it is.
    if (above?.rank === 1 && heading.rank === 2) open(above);
    if (!(above && above.rank > 0 && heading.rank === 0)) above = heading;
  }
  return blocks;
}

/** Heads over the names in a table that says which code belongs to what. */
const NAMES = /^(?:ال)?(?:بعد|ابعاد|محور|محاور|متغير|متغيرات|مقياس|مقاييس|مجال|مجالات|عامل|عوامل)(?: .+)?$|^(?:(?:latent |sub )?(?:dimension|construct|variable|factor|scale|subscale|axis|domain)s?)(?: name)?$/;
const CAPTION = /^\s*(?:جدول|شكل|table|figure)(?![\p{L}])/iu;
const codeOf = (text: string) => text.toUpperCase().replace(/[\s_.-]/g, "");

/**
 * Tables with the codes of the columns beside the names of what they measure: "WB1 | Work balance | …", or "WB | Work balance | 4".
 * With a column for the variable and one for its dimension, both are axes. So is everything in a table below "The dependent variable: …".
 */
function codedIn(lines: string[], data: DatasetSummary, columns: DataColumn[]): FoundAxis[] {
  const byCode = new Map<string, string[]>();
  for (const c of columns) {
    const [, code, letters] = /^((\p{L}{1,8})\d{1,3})$/u.exec(codeOf(c.code ?? questionName(data, c))) ?? [];
    if (code) for (const k of [code, letters]) byCode.set(k, [...(byCode.get(k) ?? []), c.key]);
  }
  const axes: FoundAxis[] = [];
  for (let i = 0; byCode.size > 0 && i < lines.length; i++) {
    if (!lines[i].includes(" | ")) continue;
    const start = i;
    const head = lines[i].split(" | ");
    const places = head.flatMap((h, n) => (NAMES.test(plainText(h)) ? [n] : []));
    const named = places.map(() => "");
    const groups: Map<string, Set<string>>[] = places.map(() => new Map());
    for (i += 1; i < lines.length && lines[i].includes(" | "); i++) {
      const cells = lines[i].split(" | ");
      // A cell that goes over several rows stands in the first of them only.
      const gone = head.length - cells.length;
      if (gone < 0 || gone > places.length) continue;
      places.forEach((at, n) => n >= gone && (named[n] = headingOf(cells[at - gone])?.name ?? ""));
      const keys = cells.flatMap((c, n) => (places.some((at, p) => p >= gone && at - gone === n) ? [] : (byCode.get(codeOf(c)) ?? [])));
      groups.forEach((g, n) => named[n] && keys.forEach((k) => g.set(named[n], (g.get(named[n]) ?? new Set()).add(k))));
    }
    const found = groups.flatMap((g) => [...g].map(([name, items]) => ({ name, items: [...items] })));
    axes.push(...found);
    const above = lines.slice(Math.max(0, start - 12), start).reverse().flatMap((l) => (l.includes(" | ") || CAPTION.test(l) ? [] : (headingOf(l) ?? [])))[0];
    if (above?.rank === 1 && above.name && groups.at(-1)?.size) axes.push({ name: above.name, items: [...new Set(found.flatMap((a) => a.items))] });
  }
  return axes;
}

/** The axes of these lines, for the items that no axis has yet. A dimension is an axis, and so is the whole that it is a part of. */
export function axesInText(lines: string[], data: DatasetSummary, taken: Set<string>): FoundAxis[] {
  const columns = itemColumns(data).filter((c) => !taken.has(c.key) && (isScale([c]) || isAlmostScale(c)));
  if (columns.length < 2) return [];
  let blocks = blocksOf(lines, matcher(data, columns));
  const order = blocks.every((b) => b.items.length < 2) ? numbered(data, columns) : null;
  if (order) {
    let n = 0;
    // The statements are counted. The numbers of the columns mean something only when there is one for each.
    const statement = (line: string, under: Heading | null) => (under && under.rank > 0 && !PERSONAL.test(under.name) && headingOf(line)?.rank !== 1 && headingOf(line)?.rank !== 2 && cellsOf(line).some((c) => count(c) >= 3 && !isUsualAnswer(c)) ? (order[n++] ?? `over${n}`) : null);
    const read = blocksOf(lines, statement);
    blocks = n === order.length ? read : [];
  }
  const found: FoundAxis[] = blocks.map((b) => ({ name: b.name, items: b.items }));
  for (const whole of blocks.filter((b) => b.rank === 1)) {
    const parts = blocks.filter((b) => b.parent === whole && b.items.length > 0);
    if (parts.length > 0) found.push({ name: whole.name, items: [...whole.items, ...parts.flatMap((p) => p.items)] });
  }
  const inside = (a: FoundAxis, b: FoundAxis) => a.items.every((k) => b.items.includes(k));
  const apart = (a: FoundAxis, b: FoundAxis) => !a.items.some((k) => b.items.includes(k));
  for (const axis of codedIn(lines, data, columns))
    if (found.every((o) => apart(axis, o) || (inside(axis, o) !== inside(o, axis)))) found.push(axis);
  const best = new Map<string, FoundAxis>();
  for (const axis of found) if (axis.items.length >= 2 && !PERSONAL.test(axis.name) && (best.get(plainText(axis.name))?.items.length ?? 0) < axis.items.length) best.set(plainText(axis.name), axis);
  const columnsOf = (a: FoundAxis) => data.columns.filter((c) => a.items.includes(c.key));
  // An axis whose items all wait is no axis yet, but the person hears of them.
  const scales = [...best.values()].map((a, _, all) => fitted(a, data, all)).filter((a) => (a.items.length < 2 ? a.unfit : isScale(columnsOf(a))));
  // An item has one range in every axis that it is in, or it could not be turned round in both.
  return scales.filter((a) => scales.every((part) => part === a || !inside(part, a) || widestRange(columnsOf(part)).join() === widestRange(columnsOf(a)).join()));
}

/** What a code such as "JS" stands for in the text: "Job satisfaction (JS)", or the cell beside it in a table. */
export function meaningOf(code: string, lines: string[]): string | null {
  if (!/^[A-Z][A-Z_]{1,7}$/.test(code)) return null;
  const found = new Set<string>();
  const add = (text: string) => {
    const name = text.replace(/[\s:：.,-]+$/, "").trim();
    if (count(name) > 0 && count(name) <= 6 && name.length > code.length && name.length <= MOST_LETTERS && !HEADS.test(plainText(name))) found.add(name);
  };
  const starts = (words: string[]) => words.map((w) => w[0]?.toUpperCase()).join("") === code;
  for (const line of lines) {
    const cells = line.split(" | ").map((c) => c.trim());
    const at = cells.length > 1 ? cells.indexOf(code) : -1;
    if (at >= 0) add([cells[at - 1], cells[at + 1]].find((c) => c !== undefined && /\p{L}{3}/u.test(c)) ?? "");
    for (const m of line.matchAll(new RegExp(`([\\p{L}'’ -]+?)\\s*\\(\\s*${code}\\s*\\)`, "gu"))) {
      const words = m[1].trim().split(/[\s-]+/);
      // In a sentence only the words whose first letters make the code are its name.
      if (starts(words.slice(-code.length))) add(words.slice(-code.length).join(" "));
      else if (count(line) <= 6) add(m[1]);
    }
    if (found.size > 0) break;
  }
  return [...found][0] ?? null;
}

/** A name that no column has, because two columns with one name cannot be told apart. */
export function freeName(name: string, data: DatasetSummary, axes: Pick<Axis, "name">[]): string {
  const taken = new Set([...data.columns.map((c) => c.name), ...axes.map((a) => a.name)]);
  let next = name;
  for (let n = 2; taken.has(next); n++) next = `${name} (${n})`;
  return next;
}
