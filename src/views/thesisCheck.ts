import { PLS_DRAWN_ONLY } from "./plsDetailReport";
import { LATER_TITLES } from "./laterReport";
import { MORE_TITLES } from "./moreReport";
import { DRAWN_ONLY, STRONGER_TITLES } from "./strongerReport";
import { SURVEY_POINTS, SURVEY_TITLES } from "./surveyReport";
import { withoutEmptyIntervals } from "./emptyInterval";
import { ownTables, sameText, type OwnTable } from "./ownTables";
import { NO_WORDS, type ThesisWords } from "./thesisWords";
import type { DataAnalysisResult, ResultLabel, ThesisCell, ThesisFile, ThesisTable } from "../types/dataAnalysis";
import type { AnalysisItem, OutputItem } from "./outputs";
import { renamed } from "./repeat";
import { doubtOf } from "./textEvidence";
import { P_KEYS, rewrite } from "./thesisUpdate";
import { agrees, hasWords, isPlainHeading, isSerial, namesOrdinaryErrors, namesOtherErrors, namesRobustErrors, plain, readNumbers, statistics, usesDecimalComma, weight, words, type ThesisNumber } from "./thesisNumbers";

/**
 * match: the saved result has this number.
 * differs: the place is known, and the saved result has another number there.
 * old: it was right, but the data, a decision about them or the rules of the calculation changed since.
 * unknown: no saved result was found for it. This does not mean that it is wrong.
 */
export type NumberState = "match" | "differs" | "old" | "unknown";

export type Doubted = ReturnType<typeof doubtOf>[number];
export interface CheckedNumber {
  text: string;
  state: NumberState;
  /** The saved values at this place, or the newer value of an old number. */
  saved: number[];
  /** Name of the statistic, for writing the saved value. */
  key: string | null;
  itemId: string | null;
  tableId: string | null;
  /** For an unknown number: a saved result that holds the same digits somewhere. */
  hintItemId: string | null;
  /** The new number, written as the thesis writes the old one, and where it goes in the cell; null when that is not certain. */
  change: { start: number; end: number; text: string } | null;
  /** The number is right, and no sound result has it at the same place. */
  doubts?: Doubted[];
}
export interface CheckedCell extends ThesisCell {
  numbers: CheckedNumber[];
  /** Headings of the row and the column, to say where the number stands. */
  rowName: string;
  columnName: string;
}
export interface CheckedTable {
  title: string;
  rows: CheckedCell[][];
  counts: Record<NumberState, number>;
  /** The names fit a saved result, but not one number does. */
  allDiffer: boolean;
}

/** One row of a saved table. */
interface Line {
  item: AnalysisItem;
  /** The result of the entry, or one that it held before its data changed. */
  result: DataAnalysisResult;
  isEarlier: boolean;
  /** The same row of the same table in another version of this entry. */
  place: string;
  tableKey: string;
  tableId: string;
  rowKey: string;
  /** What the row is called, each name with its other spellings. */
  names: string[][][];
  /** Names that must be near the row, such as the outcome of a comparison. */
  about: string[][];
  group: string[];
  cells: Map<string, number>;
  signature: string;
}
interface Slot {
  cell: CheckedCell;
  index: number;
  number: ThesisNumber;
  keys: string[] | null;
  /** The heading is the plain name of a statistic, so another number under it is a difference. */
  sure: boolean;
  /** The method that the heading, or else the table, names for the errors. */
  errors: "ordinary" | "robust" | "other";
  /** Whether it can only be of the errors that are named: no other column has the same number with the errors of the model. */
  promised: boolean;
  /** The most stars that this table puts after a number under the same heading. */
  stars: number;
  done: boolean;
}
/** Numbers of one thesis row that stand under the same heading, so they come from the same place. */
interface Unit {
  row: number;
  own: string[][];
  near: string[][];
  /** Saved names that the row carries. */
  known: string[][];
  slots: Slot[];
}
interface Fit {
  line: Line;
  hits: { slot: Slot; key: string }[];
  misses: { slot: Slot; key: string }[];
  evidence: number;
  named: boolean;
  rowNamed: boolean;
  /** The row itself names the outcome, not only the title of the table. */
  placed: boolean;
}

const ROW_WORDS: Record<string, string[]> = {
  total: ["المجموع", "الكلي", "الإجمالي", "total"],
  valid_total: ["مجموع المجيبين", "total valid"],
  constant: ["الثابت", "constant"],
  between: ["بين المجموعات", "between groups"],
  within: ["داخل المجموعات", "within groups"],
  regression: ["الانحدار", "regression"],
  residual: ["البواقي", "الخطأ", "residual"],
};
/** The group that is subtracted from the other is a matter of order, so the sign may be turned round. */
const EITHER_SIGN = new Set(["t_test", "effect_size", "games_howell", "tukey", "scheffe", "paired_test", "repeated_pairs"]);
/** Tables that repeat numbers of others, or hold points of a drawing. */
const NOT_A_SOURCE = new Set(["correlation_matrix", "lines", "regions", "prediction", "prediction_range", "prediction_groups", "theory_support", "theory_ratio", "theory_factors", "theory_prior", "surface", "shake_choices", "waiting_curve", "group_ranges", "group_dots", ...SURVEY_POINTS, ...DRAWN_ONLY, ...PLS_DRAWN_ONLY]);
/** Results whose tables a thesis may lay out in ways these rules were not tried on: a number can match them, never differ from them. */
const ONLY_MATCHES = new Set<string>([...Object.keys(MORE_TITLES), ...Object.keys(LATER_TITLES), ...Object.keys(SURVEY_TITLES), ...Object.keys(STRONGER_TITLES), "repeated", "association", "pls", "sem", "method_bias", "fairness", "cause_map", "logistic", "factorial", "find_factors", "raters", "outcomes", "checkup", "agreement", "importance", "turning", "answer_signs", "nested", "growth", "missing_answers", "profiles", "readers", "theme_counts", "published", "shake", "group_ranks", "mann_whitney", "kruskal", "dunn"]);
/** Tables that look like a table of another analysis, with other numbers in it: only their own title tells them apart. */
const ANOTHER_QUESTION = new Set(["axis_overlap", "axis_bias"]);
/** Where the test of a whole table is looked for, once its result is known. */
const MAIN_TEST = new Set(["t_test", "welch_anova", "anova", "robust_test", "effect_size", "model", "reliability"]);
/** Numbers that several tables of one result share say little about which table is meant. */
const COUNT_KEYS = new Set(["n", "count", "missing", "items", "rank", "df", "df1", "df2"]);

/** Numbers that depend on how the errors were calculated. */
const ERROR_KEYS = new Set(["p", "p_holm", "p_bonferroni", "se", "t", "f", "ci_low", "ci_high"]);

const labelNames = (l: ResultLabel): string[][][] =>
  l.names.length > 0 ? l.names.map((n) => [words(n)]).filter(([w]) => w.length > 0) : ROW_WORDS[l.key] ? [ROW_WORDS[l.key].map(words)] : [];

/** Every version of every entry; `later` is the same version with the names of today. */
function versionsOf(items: OutputItem[]): { item: AnalysisItem; result: DataAnalysisResult; version: number; later: DataAnalysisResult }[] {
  const analyses = items.filter((i): i is AnalysisItem => i.kind === "analysis");
  return [
    ...analyses.map((item) => ({ item, result: item.result, version: 0, later: item.result })),
    // The thesis has the names of that time; the newer result has those of today.
    ...analyses.flatMap((item) => (item.earlier ?? []).map((e, i, all) => ({ item, result: e.result, version: i + 1, later: all.slice(i).reduce((r, x) => renamed(r, x.names ?? {}), e.result) }))),
  ];
}

function savedLines(items: OutputItem[]): Line[] {
  const lines: Line[] = [];
  for (const { item, result, version, later } of versionsOf(items)) {
    // An interval that the page leaves out, because it cannot be right, confirms nothing. One of an
    // earlier time never confirms, and is recognised so that its number is called old.
    (version > 0 ? result : withoutEmptyIntervals(result)).tables.forEach((table, t) => {
      if (NOT_A_SOURCE.has(table.id)) return;
      const outcome = table.id === "group_stats" || !["descriptives", "correlation", "reliability", "item_table"].includes(result.analysis) ? result.outcome : null;
      // Which axis an item belongs to is not needed to recognise the item.
      const subject = table.id === "frequencies" ? (table.subject?.names ?? []) : [];
      const about = [...(outcome ? [outcome] : []), ...subject].map(words).filter((w) => w.length > 0);
      const place = JSON.stringify([result.analysis, result.method, result.outcome, result.group, result.robust === true, result.completeRows, table.id, table.subject, table.rows.map((r) => r.label)]);
      const renewed = later.tables[t];
      const calls = (l: ResultLabel) => (l.names.length > 0 ? l.names : l.key);
      table.rows.forEach((row, r) => {
        // "count|V4=5" and "percent|V4=5" belong together: how many gave this answer.
        const groups = new Map<string, { names: string[][][]; called: unknown; cells: Map<string, number> }>();
        row.cells.forEach((value, c) => {
          const column = table.columns[c];
          const [key, answer = ""] = column.key.split("|");
          if (value === null) return;
          const group = groups.get(answer) ?? { names: answer ? labelNames(column) : [], called: answer ? calls(renewed.columns[c]) : "", cells: new Map() };
          group.cells.set(key === "value" ? row.label.key : key, value);
          groups.set(answer, group);
        });
        for (const [answer, group] of groups) {
          const rowKey = `${row.label.key}|${answer}`;
          lines.push({
            item,
            result,
            isEarlier: version > 0,
            place: JSON.stringify([item.id, table.id, renewed.subject && calls(renewed.subject), calls(renewed.rows[r].label), group.called]),
            tableKey: `${item.id}/${t}/${version}`,
            tableId: table.id,
            rowKey,
            names: [...labelNames(row.label), ...group.names],
            about,
            group: words(result.group ?? ""),
            cells: group.cells,
            signature: `${place}/${rowKey}`,
          });
        }
      });
    });
  }
  return lines;
}

/** A table that the app writes, with a line of saved numbers for each of its rows. A row that has one statistic twice has two lines. */
interface Written {
  own: OwnTable;
  lines: Line[][];
}
function writtenTables(items: OutputItem[], names: ThesisWords): Written[] {
  return versionsOf(items).flatMap(({ item, result, version, later }) => {
    const today = later === result ? null : ownTables(later, names);
    return ownTables(result, names).map((own, t): Written => {
      const now = today?.[t]?.names.length === own.names.length ? today[t] : own;
      const what = JSON.stringify([result.analysis, result.method, result.outcome, result.group, result.robust === true, result.completeRows, own.id, own.titles[0], own.names]);
      const lines = own.cells.map((row, r) => {
        const cells: Map<string, number>[] = [];
        for (const n of row.flat()) (cells[n.at] ??= new Map()).set(n.key, n.value);
        return cells.map((c, at): Line => ({
          item,
          result,
          isEarlier: version > 0,
          place: JSON.stringify([item.id, own.id, now.titles[0], now.names[r], r, at]),
          tableKey: `${item.id}/${own.id}/${version}`,
          tableId: own.id,
          rowKey: `${r}|${at}`,
          names: [],
          about: own.about,
          group: [],
          cells: c,
          signature: `${what}/${r}/${at}`,
        }));
      });
      return { own, lines };
    });
  });
}

/** Whether a text of the thesis carries this name, whole or shortened. */
function carries(text: string[], name: string[]): boolean {
  if (hasWords(text, name) || (text.length >= 3 && hasWords(name, text))) return true;
  if (name.length < 4) return false;
  const present = name.filter((w) => text.includes(w)).length;
  return present / name.length >= 0.8;
}

const holds = (texts: string[][], name: string[]) => texts.some((t) => carries(t, name));

/** The same factors stand in such a result twice: with the errors of the model, and with errors that take each place as one piece. */
const BY_PLACE = ["nested_by_place", "nested_place_tests"];
/** Under a heading that names errors by place, a number of the model's own errors is not the number that the heading promises. */
const isOfOtherErrors = (slot: Slot, line: Line, key: string) =>
  slot.errors === "robust" && slot.promised && ERROR_KEYS.has(key) && line.result.analysis === "nested" && !BY_PLACE.includes(line.tableId) && line.result.tables.some((t) => BY_PLACE.includes(t.id));

function agreesAt(slot: Slot, line: Line, key: string): boolean {
  if (isOfOtherErrors(slot, line, key)) return false;
  const saved = line.cells.get(key)!;
  if (agrees(slot.number, saved)) return true;
  if (slot.number.percent && ["r2", "adj_r2", "r2_change"].includes(key)) return agrees(slot.number, saved * 100);
  if (!EITHER_SIGN.has(line.tableId)) return false;
  if (["t", "diff", "cohen_d"].includes(key)) return agrees(slot.number, -saved);
  const other = key === "ci_low" ? line.cells.get("ci_high") : key === "ci_high" ? line.cells.get("ci_low") : undefined;
  return other !== undefined && agrees(slot.number, -other);
}

const UNNAMED = { named: false, rowNamed: false, placed: false };

function fit(unit: Unit, line: Line): Fit {
  const hits: Fit["hits"] = [];
  const misses: Fit["misses"] = [];
  let evidence = 0;
  for (const slot of unit.slots) {
    const keys = slot.done ? [] : (slot.keys ?? []).filter((k) => line.cells.has(k));
    if (keys.length === 0) continue;
    const key = keys.find((k) => agreesAt(slot, line, k));
    if (key) {
      hits.push({ slot, key });
      evidence += weight(slot.number, key);
      // "ت" is short for the t value and for the count, so it can agree with a count but not differ from it.
    } else if (!mayDiffer(slot, line, keys[0]) || (slot.keys!.includes("t") && !line.cells.has("t"))) continue;
    else if (keys.length === 1 || keys[0] === "p" || keys[0] === "percent") misses.push({ slot, key: keys[0] });
  }
  if (hits.length + misses.length === 0) return { line, hits, misses, evidence, ...UNNAMED };
  const rowText = line.names.length > 0 && line.names.every((n) => n.some((w) => holds(unit.own, w)));
  const context = line.about.every((n) => holds(unit.own, n) || holds(unit.near, n));
  // A row that also names another saved variable or group is about something else: another outcome, or only the men.
  const mine = [...line.names.flat(), ...line.about, line.group];
  const foreign = unit.known.some((n) => !mine.some((m) => hasWords(m, n)));
  // Two variables in a row may also stand for their difference.
  const pair = line.tableId !== "correlation_pairs" || unit.slots.some((s) => s.keys?.includes("r"));
  const rowNamed = rowText && !foreign && pair;
  const named = context && !foreign && pair && (rowNamed || (line.names.length === 0 && line.about.length > 0));
  return { line, hits, misses, evidence, named, rowNamed, placed: rowNamed && line.about.length > 0 && line.about.every((n) => holds(unit.own, n)) };
}

/** Whether another number at this place is a difference, or may come from another way to calculate the errors. */
const mayDiffer = (slot: Slot, line: Line, key: string) => {
  if (ONLY_MATCHES.has(line.result.analysis) || ONLY_MATCHES.has(line.tableId)) return false;
  // Below .001 the exact value depends on the program and says nothing more to the reader.
  if (key.startsWith("p") && !key.startsWith("percent") && slot.number.value < 0.001 && line.cells.get(key)! < 0.001) return false;
  return slot.sure && (!ERROR_KEYS.has(key) || slot.errors === (line.result.robust ? "robust" : "ordinary"));
};

const score = (f: Fit) => f.evidence + (f.named ? 2 : 0) - 0.5 * f.misses.length;
const rowOf = (l: Line) => `${l.tableKey}/${l.rowKey}`;
const isNewer = (a: Line, b: Line) => a.result.ranAt > b.result.ranAt;

const emptyCheck = (text: string): CheckedNumber => ({ text, state: "unknown", saved: [], key: null, itemId: null, tableId: null, hintItemId: null, change: null });

const isLetters = (s: string) => /\p{L}/u.test(s);

/** The table as text by row and column; a merged cell repeats its text, and so does an empty name before the next answer to the same question. */
interface Grid {
  cells: (CheckedCell | null)[][];
  text: string[][];
}

function toGrid(rows: CheckedCell[][]): Grid {
  const width = Math.max(0, ...rows.flat().map((c) => c.column + c.span));
  const cells: Grid["cells"] = [];
  const text: string[][] = [];
  rows.forEach((row, r) => {
    cells.push(Array<CheckedCell | null>(width).fill(null));
    text.push(Array<string>(width).fill(""));
    for (const cell of row) {
      cells[r][cell.column] = cell;
      const shown = cell.merged && r > 0 ? text[r - 1][cell.column] : cell.text;
      for (let c = cell.column; c < cell.column + cell.span; c++) text[r][c] = shown;
    }
    const [name, answer] = text[r];
    if (r > 0 && name === "" && answer && isLetters(answer) && isLetters(text[r - 1][0]) && isLetters(text[r - 1][1] ?? "")) text[r][0] = text[r - 1][0];
  });
  return { cells, text };
}

/** Whether these cells only count their columns: 1, 2, 3. */
const countsColumns = (found: CheckedCell[], numbersOf: Map<CheckedCell, ThesisNumber[]>) =>
  found.length > 1 && found.every((c, i) => c.text.trim() === numbersOf.get(c)![0].text && numbersOf.get(c)![0].value === i + 1);

/** A wide table has numbers for its headings and says under it what they stand for: "1 = N, 2 = Mean". The names then take their places. */
function nameColumns({ cells, text }: Grid, numbersOf: Map<CheckedCell, ThesisNumber[]>, after: string | null) {
  const key = new Map([...plain(after ?? "").matchAll(/(\d+) = (.+?)(?=[،,] \d+ = |\.?$)/g)].map((m) => [Number(m[1]), m[2]]));
  const head = cells.map((row) => row.filter((c): c is CheckedCell => c !== null && numbersOf.has(c))).find((row) => row.length > 0);
  if (!head || !countsColumns(head, numbersOf) || head.some((_, i) => !key.has(i + 1))) return;
  const r = cells.findIndex((row) => row.includes(head[0]));
  head.forEach((c, i) => {
    text[r][c.column] = key.get(i + 1)!;
    numbersOf.delete(c);
  });
}

const headingParts = (heading: string) => heading.split(/[()[\]±/]+/).filter((p) => p.trim());

/** The statistics of a heading such as "M (SD)", one for each number in the cell. */
function headingKeys(heading: string, count: number): (string[] | null)[] {
  if (count > 1) {
    if (count === 2 && statistics(heading)?.includes("ci")) return [["ci_low", "boot_low"], ["ci_high", "boot_high"]];
    const parts = headingParts(heading);
    if (parts.length === count && parts.every((p) => statistics(p))) return parts.map(statistics);
    return Array<null>(count).fill(null);
  }
  return [statistics(heading)];
}

/** The two ends of an interval, where they stand as "from" and "to" under its heading. */
const ENDS: Record<string, string> = { من: "ci lower", الي: "ci upper", from: "ci lower", to: "ci upper" };

const isPlain = (heading: string) => isPlainHeading(heading) || (!statistics(heading)?.includes("ci") && headingParts(heading).every(isPlainHeading));

/** Splits the table into units and gives every number its heading. */
function toUnits(grid: Grid, near: string[], numbersOf: Map<CheckedCell, ThesisNumber[]>): Unit[] {
  const units: Unit[] = [];
  const { cells, text } = grid;
  const width = text[0]?.length ?? 0;
  const isNumber = (r: number, c: number) => numbersOf.has(cells[r][c]!);
  const startsPart = (r: number) => {
    const shown = cells[r].filter((c): c is CheckedCell => c !== null && c.text !== "");
    return shown.length > 1 && !shown.some((c) => numbersOf.has(c)) && shown.filter((c) => statistics(c.text)).length > 1;
  };
  let head: number[] = [];
  let section = "";
  let inHead = true;
  /** The first row below the headings. */
  let start = 0;
  let serial = new Set<number>();
  let order: number[] | null = null;
  /** Units whose statistics stand below each other, so they run over several rows. */
  const upright = new Map<string, Unit>();

  for (let r = 0; r < cells.length; r++) {
    const shown = cells[r].filter((c): c is CheckedCell => c !== null && c.text !== "");
    if (shown.length === 0) continue;
    const found = shown.filter((c) => numbersOf.has(c));
    // Correlation tables often number their columns 1, 2, 3 instead of naming them again.
    const counted = countsColumns(found, numbersOf);
    if (!inHead && startsPart(r)) {
      head = [];
      order = null;
      inHead = true;
    }
    // The answers 5, 4, 3, 2 and 1 over "number" and "%" are headings too.
    const answers = inHead && found.length > 0 && r + 1 < cells.length && startsPart(r + 1);
    if (inHead && (found.length === 0 || answers || (counted && order === null))) {
      if (shown.length === 1 && head.length > 0) section = shown[0].text;
      else head.push(r);
      if (counted && !answers) order = found.map((c) => c.column);
      continue;
    }
    if (inHead) {
      inHead = false;
      start = r;
      serial = new Set();
      for (let c = 0; c < width; c++) {
        const below = cells.slice(r).flatMap((row) => (row[c] && numbersOf.has(row[c]!) ? numbersOf.get(row[c]!)!.map((n) => n.value) : []));
        if (isSerial(head.map((h) => text[h][c]).filter(Boolean).pop() ?? "", below)) serial.add(c);
      }
    }
    if (found.length === 0) {
      if (shown.length === 1) section = shown[0].text;
      continue;
    }

    const headings = (c: number) => {
      const at = order?.indexOf(c) ?? -1;
      // The k-th numbered column stands for the k-th row.
      if (at >= 0) return [text[start + at]?.find(isLetters) ?? ""];
      return [...new Set(head.map((h) => text[h][c]).filter(Boolean))];
    };
    const rowTexts = [...new Set(text[r].filter((t, c) => t && isLetters(t) && !isNumber(r, c)))];
    // Categories such as 18-25 have no letters but are names too.
    const rowNames = [...new Set(text[r].filter((t, c) => t && !(cells[r][c] && isNumber(r, c)) && !readNumbers(t)))];
    const rowStatistic = rowTexts.length > 1 || head.length > 0 ? ([...rowTexts].reverse().find((t) => statistics(t)) ?? null) : null;
    // "HC3 Wald F" makes the plain "p" beside it a robust one too.
    const around = [...new Set(head.flatMap((h) => text[h])), ...rowTexts, ...near.slice(0, 1)];
    const methodOf = (texts: string[]): Slot["errors"] => (texts.some(namesRobustErrors) ? "robust" : texts.some(namesOtherErrors) ? "other" : "ordinary");
    const methodOfTable = methodOf(around);
    // "SE" beside "CR2 SE" is of the model, and then a plain "p" can be of either.
    const kinds = (robust: boolean) => text[r].flatMap((_, column) => {
      const own = headings(column);
      if (own.some(namesRobustErrors) !== robust) return [];
      // "B (SE)" and "95% CI" stand over two numbers each.
      const keys = own.flatMap((t) => [t, ...headingParts(t)]).flatMap((t) => statistics(t) ?? []);
      return keys.map((k) => (k.startsWith("ci") ? "ci" : k)).filter((k) => k === "ci" || ERROR_KEYS.has(k));
    });
    const hasBoth = kinds(true).some((k) => kinds(false).includes(k));
    const byGroup = new Map<string, Unit>();

    for (const cell of found) {
      if (serial.has(cell.column) || cell.merged) continue;
      const titles = headings(cell.column);
      const numbers = numbersOf.get(cell)!;
      const joined = titles.join(" ");
      const several = numbers.length > 1 ? titles.find((t) => headingKeys(t, numbers.length).every(Boolean)) : undefined;
      const interval = numbers.length === 1 ? titles.find((t) => statistics(t)?.[0] === "ci") : undefined;
      const end = interval && titles.map((t) => ENDS[words(t).join(" ")]).find(Boolean);
      const ownHeading = several ?? end ?? (statistics(joined) && titles.length > 1 && !titles.some((t) => statistics(t)) ? joined : [...titles].reverse().find((t) => statistics(t)));
      let keys = headingKeys(ownHeading ?? "", numbers.length);
      let groupTitles = titles.filter((t) => t !== ownHeading && t !== interval && !(ownHeading === joined || (end && ENDS[words(t).join(" ")])));
      let names = rowNames;
      let group = groupTitles.join("|");
      if (!ownHeading && rowStatistic) {
        keys = headingKeys(rowStatistic, numbers.length);
        names = rowNames.filter((t) => t !== rowStatistic);
        group = `${names.join("|")}|${cell.column}`;
        groupTitles = titles;
      }
      cell.rowName = names.find(isLetters) ?? names[0] ?? "";
      cell.columnName = titles.join(" - ");
      cell.numbers = numbers.map((n) => emptyCheck(n.text));
      // Ordinary and robust errors can stand side by side, and each comes from its own result.
      const errors = titles.some(namesOrdinaryErrors) ? "ordinary" : titles.some(namesOtherErrors) ? methodOf(titles) : methodOfTable;
      if (errors !== methodOfTable) group += `|${errors}`;
      const slots = numbers.map((number, index) => ({ cell, index, number, keys: keys[index] ?? null, sure: isPlain(ownHeading ?? rowStatistic ?? ""), errors, promised: !hasBoth || titles.some(namesRobustErrors), stars: 0, done: false }));
      // A variable against itself.
      const itself = titles.length > 0 && names.some((n) => titles.some((t) => words(t).join(" ") === words(n).join(" ")));
      if (itself && slots.every((s) => Math.abs(s.number.value) === 1)) {
        cell.numbers = [];
        continue;
      }
      const place = !ownHeading && rowStatistic ? upright : byGroup;
      const unit = place.get(group) ?? {
        row: r,
        own: [...names, ...groupTitles].map(words).filter((w) => w.length > 0),
        near: [section, ...near].map(words).filter((w) => w.length > 0),
        known: [],
        slots: [],
      };
      unit.slots.push(...slots);
      place.set(group, unit);
    }
    units.push(...byGroup.values());
  }
  units.push(...upright.values());
  return units;
}

type Saved = { names: string[][]; lines: Line[]; written: Written[]; newer: Map<Line, Line>; pairs: Line[]; stale: ReadonlySet<string> };

/** For a line of an earlier time: the same line of today. */
function newerOf(lines: Line[]): Map<Line, Line> {
  const latest = new Map<string, Line>();
  for (const line of lines) {
    if (line.isEarlier) continue;
    const known = latest.get(line.signature);
    if (!known || isNewer(line, known)) latest.set(line.signature, line);
  }
  const newer = new Map<Line, Line>();
  const today = new Map(lines.filter((l) => !l.isEarlier).map((l) => [l.place, l]));
  for (const line of lines) {
    if (line.isEarlier) {
      const now = today.get(line.place);
      if (now) newer.set(line, newer.get(now) ?? now);
      continue;
    }
    const last = latest.get(line.signature)!;
    const [a, b] = [last.result, line.result];
    if (a.fileSha256 !== b.fileSha256 && a.fileName === b.fileName && a.sheet === b.sheet) newer.set(line, last);
  }
  return newer;
}

function prepare(items: OutputItem[], stale: ReadonlySet<string>, thesisNames: ThesisWords): Saved {
  const lines = savedLines(items);
  const written = writtenTables(items, thesisNames);
  const newer = new Map([...newerOf(lines), ...newerOf(written.flatMap((w) => w.lines.flat()))]);
  const names = new Map(lines.flatMap((l) => [...l.names.filter((n) => n.length === 1).flat(), ...l.about]).map((n) => [n.join(" "), n]));
  return { names: [...names.values()], lines, written, newer, pairs: lines.filter((l) => l.tableId === "correlation_pairs"), stale };
}

const SIGNED = new Set(["t", "diff", "cohen_d", "ci_low", "ci_high"]);
/** The two groups in the order in which they were compared. */
const orderOf = (r: DataAnalysisResult) => JSON.stringify(r.tables.find((t) => ["group_stats", "group_ranks", "repeated_stats", "repeated_medians"].includes(t.id))?.rows.map((row) => row.label.names));

/** Whether the thesis subtracted the groups the other way round; null when its numbers do not show it. */
function isTurned({ line, hits }: Pick<Fit, "line" | "hits">): boolean | null {
  const seen = new Set<boolean>();
  for (const { slot, key } of hits) {
    if (!SIGNED.has(key)) continue;
    const as = agrees(slot.number, line.cells.get(key)!);
    const other = key === "ci_low" ? line.cells.get("ci_high") : key === "ci_high" ? line.cells.get("ci_low") : line.cells.get(key);
    const turned = other !== undefined && agrees(slot.number, -other);
    if (as !== turned) seen.add(turned);
  }
  return seen.size === 1 ? [...seen][0] : null;
}

/** The saved value of today in the way this place of the thesis writes it. */
function change(f: Fit, slot: Slot, from: Line, key: string): CheckedNumber["change"] {
  const { number, cell } = slot;
  let value = from.cells.get(key)!;
  if (number.percent && ["r2", "adj_r2", "r2_change"].includes(key)) value *= 100;
  if (EITHER_SIGN.has(f.line.tableId) && SIGNED.has(key)) {
    const turned = isTurned({ line: f.line, hits: f.hits.filter((h) => h.slot === slot) }) ?? isTurned(f);
    if (turned === null || orderOf(f.line.result) !== orderOf(from.result)) return null;
    if (turned) {
      const other = key === "ci_low" ? from.cells.get("ci_high") : key === "ci_high" ? from.cells.get("ci_low") : value;
      if (other === undefined) return null;
      value = -other;
    }
  }
  if (!number.span || (number.bound && !["p", "p_holm", "p_exact"].includes(key))) return null;
  const [start, end] = number.span;
  const text = rewrite(cell.text.slice(start, end), number.decimals, value, key);
  if (text === null) return null;
  const [, between, raised, old] = STARS_AFTER.exec(cell.text.slice(end))!;
  const stars = newStars(f.line, slot, from, key, value, old.length);
  if (stars === old.length) return { start, end, text };
  // Raised stars are apart from their number, and stars that say something else are the person's to change.
  return stars === null || raised ? null : { start, end: end + between.length + old.length, text: `${text}${between}${"*".repeat(stars)}` };
}

const STARS_AFTER = /^([\s\u200e\u200f]*?)(\^?)(\**)/;
/** The usual stars; three of them only where the table has three. */
const starsOf = (p: number, most: number) => (p < 0.001 && most > 2 ? 3 : p < 0.01 ? 2 : p < 0.05 ? 1 : 0);
/** How many stars belong after the new number. Null when the old ones do not follow the usual rule. */
function newStars(line: Line, slot: Slot, from: Line, key: string, value: number, old: number): number | null {
  if (slot.stars === 0) return 0;
  const { number } = slot;
  if (P_KEYS.has(key)) return starsOf(number.bound === "<" ? number.value / 2 : number.value, slot.stars) === old ? starsOf(value, slot.stars) : null;
  const known = [...P_KEYS].filter((k) => from.cells.has(k));
  if (known.length === 0) return old;
  // What an earlier version of the result had shows which probability the stars stand for.
  const meant = line === from ? known[0] : known.find((k) => line.cells.has(k) && starsOf(line.cells.get(k)!, slot.stars) === old);
  return meant === undefined ? null : starsOf(from.cells.get(meant)!, slot.stars);
}

function settle(f: Fit, saved: Saved) {
  const { line } = f;
  const newer = saved.newer.get(line);
  const put = ({ slot, key }: { slot: Slot; key: string }, hit: boolean) => {
    slot.done = true;
    const from = newer?.cells.has(key) ? newer : line;
    const right = from === line ? hit : agreesAt(slot, from, key);
    // An earlier number whose place is not in the result of today has no new value, also when that result came from a newer file.
    const lost = from === line && (line.isEarlier || newer !== undefined);
    const old = lost || (hit && (from === line ? saved.stale.has(line.item.id) : !right));
    slot.cell.numbers[slot.index] = {
      ...slot.cell.numbers[slot.index],
      state: old ? "old" : right ? "match" : "differs",
      // An old number has a new value only when the analysis was run again.
      saved: old && from === line ? [] : [from.cells.get(key)!],
      key,
      itemId: from.item.id,
      tableId: line.tableId,
      change: right || (old && from === line) ? null : change(f, slot, from, key),
    };
    const doubts = right && !old ? doubtOf(from.result, from.tableId, key, from.cells.get(key)!) : [];
    // As in a sentence: a sound result with the same number makes it count.
    const isSound = (l: Line) => l.signature === from.signature && !l.isEarlier && l.cells.get(key) === from.cells.get(key) && !saved.stale.has(l.item.id) && doubtOf(l.result, l.tableId, key, l.cells.get(key)!).length === 0;
    if (doubts.length > 0 && !saved.lines.some(isSound) && !saved.written.some((w) => w.own.id === from.tableId && w.lines.flat().some(isSound))) slot.cell.numbers[slot.index].doubts = doubts;
  };
  f.hits.forEach((h) => put(h, true));
  f.misses.forEach((m) => put(m, false));
}

/** A table of the thesis laid over one that the app writes. */
interface Overlay {
  hits: { slot: Slot; key: string; line: Line }[];
  misses: Overlay["hits"];
  evidence: number;
  /** The title is that of the app's table, and it says what the table is about. */
  called: boolean;
  titled: boolean;
  /** Numbers that name a row or a column, such as the answer 5. */
  labels: CheckedCell[];
  newest: string;
}

/** For each row of the thesis, the row of the app's table with the same name. A name that comes again, such as "N", goes on from the row before. */
function rowsAt(names: string[], own: string[]): number[] {
  let last = -1;
  return names.map((name) => {
    const next = own.indexOf(name, last + 1);
    const at = next >= 0 ? next : own.indexOf(name) === own.lastIndexOf(name) ? own.indexOf(name) : -1;
    if (at >= 0) last = at;
    return at;
  });
}

/** What a table of the thesis is compared by; read once, because a long thesis is laid over many saved tables. */
interface Laid {
  grid: Grid;
  slotsOf: Map<CheckedCell, Slot[]>;
  /** The first row, after a title inside the table. */
  top: number;
  /** The headings when one row of them stands above the numbers, and when two do. */
  heads: [string[], string[]];
  names: string[];
  /** The columns with numbers under one row of headings, and under two. */
  filled: [number[], number[]];
  /** The words around the table. */
  said: string[];
}

function layOut(grid: Grid, units: Unit[], around: string[]): Laid {
  const slotsOf = new Map<CheckedCell, Slot[]>();
  for (const slot of units.flatMap((u) => u.slots)) slotsOf.set(slot.cell, [...(slotsOf.get(slot.cell) ?? []), slot]);
  const { cells, text } = grid;
  const top = Math.max(0, text.findIndex((r) => new Set(r).size > 1));
  const columns = (text[0] ?? []).map((_, c) => c);
  const heads = (tall: number) => columns.map((c) => sameText([...new Set(text.slice(top, top + tall).map((r) => r[c]))].join(" ")));
  const filled = (tall: number) => columns.filter((c) => c > 0 && cells.slice(top + tall).some((r) => r[c] && slotsOf.has(r[c])));
  return { grid, slotsOf, top, heads: [heads(1), heads(2)], names: text.map((r) => sameText(r[0])), filled: [filled(1), filled(2)], said: words(around.join(" ")) };
}

function overlay({ grid, slotsOf, top, heads, names, filled, said }: Laid, { own, lines }: Written): Overlay | null {
  const [head, start] = [heads[own.tall - 1], top + own.tall];
  const columns: [here: number, there: number][] = [];
  for (const c of filled[own.tall - 1]) {
    const at = own.heads.findIndex((h, i) => i > 0 && h === head[c] && !columns.some(([, there]) => there === i));
    if (at > 0) columns.push([c, at]);
  }
  const unknown = filled[own.tall - 1].length - columns.length;
  // A table such as that of the factors in a model has no numbers but the name of its row.
  const onlyNames = columns.length === 0 && own.cells.every((row) => row.every((c) => c.length === 0));
  if (onlyNames ? unknown > 0 : unknown >= columns.length) return null;
  const rows = rowsAt(names.slice(start), own.names);
  const called = own.titles.some((t) => hasWords(said, t));
  const found: Overlay = { hits: [], misses: [], evidence: 0, called, titled: called && (!own.vague || (own.about.length > 0 && own.about.every((n) => hasWords(said, n)))), labels: [], newest: "" };
  const label = (cell: CheckedCell | null) => cell && slotsOf.has(cell) && found.labels.push(cell);
  rows.forEach((there, i) => {
    if (there < 0) return;
    const row = grid.cells[start + i];
    label(row[0]);
    for (const [c, at] of columns) {
      const slots = row[c] ? slotsOf.get(row[c]) : undefined;
      const numbers = own.cells[there][at];
      if (slots?.length !== numbers.length) continue;
      slots.forEach((slot, k) => {
        const { key, at: which } = numbers[k];
        const line = lines[there][which];
        found.newest = line.result.ranAt;
        const hit = agreesAt(slot, line, key);
        (hit ? found.hits : found.misses).push({ slot, key, line });
        if (hit) found.evidence += weight(slot.number, key);
      });
    }
  });
  if (onlyNames) return called && rows.every((r) => r >= 0) ? { ...found, titled: true } : null;
  if (found.hits.length === 0) return null;
  grid.cells.slice(0, start).flat().forEach(label);
  return found;
}

/** Whether the numbers show that the table is this one. Without its title it takes more of them, because another study can have the same rows and columns. */
const isWritten = ({ hits, misses, evidence, called, titled }: Overlay) =>
  !called && misses.some((m) => ANOTHER_QUESTION.has(m.line.tableId)) ? false : misses.length === 0 ? titled || evidence >= 2 || (called && hits.length >= 2) : titled ? hits.length >= misses.length : evidence >= 6 && hits.length >= 2 * misses.length;

/** A table that the app wrote is known by its headings and the names of its rows, so each of its numbers has its place, whatever the analysis. */
function checkWritten(laid: Laid, saved: Saved) {
  const worth = (o: Overlay) => o.evidence + (o.titled ? 4 : 0) - 2 * o.misses.length;
  let best: Overlay | null = null;
  for (const w of saved.written) {
    const found = overlay(laid, w);
    if (found && isWritten(found) && (!best || worth(found) > worth(best) || (worth(found) === worth(best) && found.newest > best.newest))) best = found;
  }
  if (!best) return;
  for (const cell of best.labels) {
    laid.slotsOf.get(cell)!.forEach((s) => (s.done = true));
    cell.numbers = [];
  }
  for (const h of best.hits) settle({ line: h.line, hits: [h], misses: [], evidence: 0, ...UNNAMED }, saved);
  for (const m of best.misses) settle({ line: m.line, hits: [], misses: [m], evidence: 0, ...UNNAMED }, saved);
}

function checkUnits(units: Unit[], saved: Saved): boolean {
  // Correlation tables name two variables and no statistic.
  for (const unit of units) {
    const bare = unit.slots.filter((s) => s.keys === null && Math.abs(s.number.value) <= 1 && s.number.decimals > 1);
    if (bare.length > 0 && saved.pairs.some((l) => l.names.every((n) => n.some((w) => holds(unit.own, w))))) for (const slot of bare) [slot.keys, slot.sure] = [["r"], true];
  }
  const starred = new Map<string, number>();
  const all = units.flatMap((u) => u.slots);
  const heading = (s: Slot) => s.keys?.join("|") ?? "";
  for (const s of all) starred.set(heading(s), Math.max(starred.get(heading(s)) ?? 0, /\*+/.exec(s.cell.text)?.[0].length ?? 0));
  for (const s of all) s.stars = starred.get(heading(s))!;

  const byWord = new Map<string, string[][]>();
  for (const n of saved.names) byWord.set(n[0], [...(byWord.get(n[0]) ?? []), n]);
  for (const unit of units) unit.known = unit.own.flatMap((t) => t.flatMap((w) => (byWord.get(w) ?? []).filter((n) => hasWords(t, n))));

  const fits = units.map((unit) => saved.lines.map((line) => fit(unit, line)).filter((f) => f.hits.length + f.misses.length > 0));
  // The number of one row can equal that of another row of the same saved table; the name decides.
  fits.forEach((all, u) => {
    const named = new Set(all.filter((f) => f.rowNamed).map((f) => f.line.tableKey));
    fits[u] = all.filter((f) => f.rowNamed || !named.has(f.line.tableKey));
  });
  const accepted = new Map<number, Fit>();
  const real = (f: Fit) => f.hits.filter((h) => !COUNT_KEYS.has(h.key)).length;
  const best = (all: Fit[]) => all.reduce<Fit | null>((a, b) => (!a || score(b) > score(a) || (score(b) === score(a) && isNewer(b.line, a.line)) ? b : a), null);

  const strong = (f: Fit) => (f.named && f.evidence >= (f.placed ? 1 : 2)) || (f.evidence >= 6 && real(f) >= 2 && f.hits.length > f.misses.length);
  units.forEach((_, u) => {
    const f = best(fits[u].filter(strong));
    if (f) accepted.set(u, f);
  });

  // Rows of one thesis table usually come from one saved table.
  const support = (enough: (f: Fit) => boolean) => {
    const rows = new Map<string, Set<string>>();
    units.forEach((_, u) => {
      const tops = accepted.has(u) ? [accepted.get(u)!] : fits[u].filter(enough);
      for (const f of tops) rows.set(f.line.tableKey, (rows.get(f.line.tableKey) ?? new Set()).add(f.line.rowKey));
    });
    return rows;
  };
  const alike = support((f) => f.evidence >= 4 && f.hits.length > f.misses.length);
  units.forEach((_, u) => {
    if (accepted.has(u)) return;
    const f = best(fits[u].filter((x) => x.evidence >= 4 && x.hits.length > x.misses.length && (alike.get(x.line.tableKey)?.size ?? 0) >= 3));
    if (f) accepted.set(u, f);
  });
  // A row with new numbers is known by its name, unless another row of the thesis is that saved row already:
  // "male" and "female" return for every outcome, and the next outcome may not be saved.
  const linked = support(() => false);
  const taken = new Set([...accepted.values()].filter((f) => f.line.tableId !== "correlation_pairs").map((f) => rowOf(f.line)));
  units.forEach((_, u) => {
    if (accepted.has(u)) return;
    // Three rows of a table are proof enough without the name of the outcome.
    const f = best(fits[u].filter((x) => x.rowNamed && !taken.has(rowOf(x.line)) && (linked.get(x.line.tableKey)?.size ?? 0) >= (x.named ? 2 : 3)));
    if (f) accepted.set(u, f);
  });

  // Every number changed: only the names are left to recognise the table by.
  let allDiffer = false;
  if (accepted.size === 0) {
    const rows = new Map<string, Set<string>>();
    const uses = new Map<string, number>();
    const clear = (f: Fit) => f.named && f.rowNamed && f.misses.filter((m) => !COUNT_KEYS.has(m.key)).length >= 2;
    for (const f of fits.flat().filter(clear)) {
      rows.set(f.line.tableKey, (rows.get(f.line.tableKey) ?? new Set()).add(f.line.rowKey));
      uses.set(rowOf(f.line), (uses.get(rowOf(f.line)) ?? 0) + 1);
    }
    units.forEach((_, u) => {
      const f = best(fits[u].filter((x) => clear(x) && uses.get(rowOf(x.line)) === 1 && rows.get(x.line.tableKey)!.size >= 2));
      if (f) accepted.set(u, f);
    });
    allDiffer = accepted.size > 0;
  }
  accepted.forEach((f) => settle(f, saved));

  // What is left in a row, such as the test beside the means of its groups, comes from the same result.
  const itemsOfRow = new Map<number, Set<string>>();
  accepted.forEach((f, u) => itemsOfRow.set(units[u].row, (itemsOfRow.get(units[u].row) ?? new Set()).add(f.line.item.id)));
  for (const unit of units) {
    const near = itemsOfRow.get(unit.row);
    if (!near) continue;
    const lines = saved.lines.filter((l) => near.has(l.item.id));
    for (;;) {
      const f = best(lines.map((l) => fit(unit, l)).filter((x) => x.evidence >= 2));
      if (!f) break;
      settle(f, saved);
    }
    for (const slot of unit.slots) {
      const keys = slot.keys;
      if (slot.done || !keys || keys.every((k) => COUNT_KEYS.has(k))) continue;
      const here = lines.flatMap((l) => (MAIN_TEST.has(l.tableId) ? keys.filter((k) => l.cells.has(k)).map((key) => ({ line: l, key })) : []));
      const same = here.find(({ line, key }) => agreesAt(slot, line, key));
      // What no version has is compared with the one of today.
      const today = here.filter(({ line }) => !line.isEarlier);
      const values = [...new Set(today.map(({ line, key }) => line.cells.get(key)!))];
      if (same) settle({ line: same.line, hits: [{ slot, key: same.key }], misses: [], evidence: 0, ...UNNAMED }, saved);
      // The R of a model is not the r of one of its factors.
      else if (today.length > 0 && values.length <= 2 && mayDiffer(slot, today[0].line, today[0].key) && !keys.includes("r")) {
        settle({ line: today[0].line, hits: [], misses: [{ slot, key: today[0].key }], evidence: 0, ...UNNAMED }, saved);
        if (!saved.newer.has(today[0].line)) {
          slot.cell.numbers[slot.index].saved = values;
          if (values.length > 1) slot.cell.numbers[slot.index].change = null;
        }
      }
    }
  }

  for (const unit of units) {
    for (const slot of unit.slots) {
      if (slot.done) continue;
      const line = saved.lines.find((l) =>
        [...l.cells].some(([key]) => (slot.keys ? slot.keys.includes(key) : true) && weight(slot.number, key) >= 3 && agreesAt(slot, l, key)),
      );
      if (line) slot.cell.numbers[slot.index].hintItemId = line.item.id;
    }
  }
  return allDiffer;
}

const isTitle = (p: string) => /^(جدول|الجدول|table)(?!\p{L})/iu.test(p.trim());

function titleOf(table: ThesisTable): string {
  const before = [...table.before].reverse();
  return before.find(isTitle) ?? (table.after && isTitle(table.after) ? table.after : (before[0] ?? ""));
}

function checkTable(table: ThesisTable, saved: Saved): CheckedTable {
  const rows = table.rows.map((row) => row.map((cell): CheckedCell => ({ ...cell, numbers: [], rowName: "", columnName: "" })));
  const comma = usesDecimalComma(rows.flat().map((c) => c.text));
  const numbersOf = new Map<CheckedCell, ThesisNumber[]>();
  for (const cell of rows.flat()) {
    const numbers = cell.merged ? null : readNumbers(cell.text, comma);
    if (numbers) numbersOf.set(cell, numbers);
  }
  const title = titleOf(table);
  const grid = toGrid(rows);
  nameColumns(grid, numbersOf, table.after);
  const units = toUnits(grid, isTitle(title) ? [title] : table.before, numbersOf);
  checkWritten(layOut(grid, units, [...table.before, table.after ?? ""]), saved);
  const allDiffer = checkUnits(units, saved);
  const counts = { match: 0, differs: 0, old: 0, unknown: 0 };
  for (const n of rows.flat().flatMap((c) => c.numbers)) counts[n.state]++;
  return { title, rows, counts, allDiffer };
}

/** Compares every number in the tables of a thesis with the saved results. */
export function checkThesis(thesis: ThesisFile, items: OutputItem[], /** The entries with old numbers. */ stale: ReadonlySet<string>, names: ThesisWords = NO_WORDS): CheckedTable[] {
  const saved = prepare(items, stale, names);
  return thesis.tables.map((t) => checkTable(t, saved));
}

/** Results of which something is no evidence, once for each reason, with the places of the tables in the thesis that hold right numbers of them. */
export function doubtsIn(tables: CheckedTable[]): { itemId: string; doubt: Doubted; tables: number[] }[] {
  const found = new Map<string, { itemId: string; doubt: Doubted; tables: number[] }>();
  tables.forEach((table, index) =>
    table.rows.flat().flatMap((c) => c.numbers).forEach(({ itemId, doubts = [] }) => {
      if (!itemId) return;
      for (const doubt of doubts) {
        const one = found.get(`${itemId}|${doubt}`) ?? { itemId, doubt, tables: [] };
        if (one.tables.at(-1) !== index) one.tables.push(index);
        found.set(`${itemId}|${doubt}`, one);
      }
    }),
  );
  return [...found.values()];
}
