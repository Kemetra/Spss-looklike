import type { AnalysisReport, AxisMade, CellSource, DataAnalysisResult, JoinedPick, JoinedRecord, ReportTable } from "../types/dataAnalysis";

type Locale = "ar" | "en";
type Digits = JoinedRecord["digits"];
/** How a result becomes a report. A joined table is made of the reports of its results, so that words, digits and stars are theirs. */
export type Build = (result: DataAnalysisResult, locale: Locale, all?: boolean, digits?: Digits) => AnalysisReport;

/** One of the results that share a table. */
export interface Source {
  /** Its entry in the list. */
  id: string;
  name: string;
  result: DataAnalysisResult;
  report: AnalysisReport;
  axes?: AxisMade[];
}

/** The place of one cell in a report: its table, its row, and its column after the row's name. */
interface Spot {
  table: number;
  row: number;
  column: number;
}
/** Something that can stand as a row or a column. `at`: its place in each result, or null where a result does not have it. */
export interface Choice {
  key: string;
  text: string;
  /** The title of the table that it is from. */
  group: string;
  at: (Spot | null)[];
}
export interface TableChoice {
  key: string;
  title: string;
  /** Its place in each report. */
  at: number[];
}

/** Rows that are other ways to do the same test. The row that was taken is said under the table, and not in every heading. */
const WAYS = ["t_test", "repeated_anova", "chi_square", "anova", "robust_test", "icc", "twice_icc", "kappa"];

/** People never go into a table that is made to be handed in. Rows with one name, as in a matrix, could not be told apart away from their table. */
const canJoin = (t: ReportTable) => Boolean(t.of && t.numbers && !t.people && !t.onePerRow && new Set(t.rows.map((r) => r[0])).size === t.rows.length);

/** Whether a table is about one axis that is made of axes, so that its rows are those. */
export const isOfAxes = ({ structure }: DataAnalysisResult, about?: string): boolean => Boolean(about && structure?.constructs.some((c) => c.parts && c.name === about));

const plain = (t: ReportTable) => (t.term ? t.title.replace(` (${t.term})`, "") : t.title);

/** The tables that all these results have. One of several of a kind is found by what it is about, such as the axis of its items. */
export function tablesShared(sources: Source[]): TableChoice[] {
  const [first, ...others] = sources;
  if (!first) return [];
  const ofKind = (s: Source, id: string) => s.report.tables.flatMap((t, i) => (canJoin(t) && t.of!.id === id ? [{ t, i }] : []));
  const seen = new Map<string, number>();
  return first.report.tables.flatMap((t, i): TableChoice[] => {
    if (!canJoin(t)) return [];
    const id = t.of!.id;
    const n = seen.get(id) ?? 0;
    seen.set(id, n + 1);
    const alone = ofKind(first, id).length === 1;
    const at = others.map((s) => {
      const same = ofKind(s, id);
      // What one axis is made of is never put beside what another one is made of.
      const any = alone && same.length === 1 && !isOfAxes(first.result, t.about) && !isOfAxes(s.result, same[0].t.about);
      return (any ? same[0] : same.find((x) => x.t.about === t.about))?.i ?? -1;
    });
    return at.includes(-1) ? [] : [{ key: alone ? id : `${id}#${n}`, title: plain(t), at: [i, ...at] }];
  });
}

/** Keys that are used twice get a number, so that each choice can be found again. */
function unique() {
  const used = new Map<string, number>();
  return (key: string) => {
    const n = (used.get(key) ?? 0) + 1;
    used.set(key, n);
    return n === 1 ? key : `${key}~${n}`;
  };
}

/** The columns of one table that all results have, by their meaning and their heading: an interval of 90% is not one of 95%. */
function columnsShared(sources: Source[], table: TableChoice): Choice[] {
  const tables = sources.map((s, i) => s.report.tables[table.at[i]]);
  const key = unique();
  return tables[0].of!.columns.flatMap((id, column): Choice[] => {
    const text = tables[0].headers[column + 1];
    const at = tables.map((t) => t.of!.columns.findIndex((x, i) => x === id && t.headers[i + 1] === text));
    // A column of words, such as the names of the factors, holds no number to put beside others.
    const told = tables.every((t, s) => at[s] < 0 || t.numbers!.every((r) => r[at[s]] === null));
    return at.includes(-1) || told ? [] : [{ key: key(id), text, group: table.title, at: at.map((c, i) => ({ table: table.at[i], row: -1, column: c })) }];
  });
}

/** Every row that one of the results has in this table, by its name. */
function rowsOfAll(sources: Source[], table: TableChoice): Choice[] {
  const key = unique();
  const found = new Map<string, Choice>();
  sources.forEach((s, i) => {
    const t = s.report.tables[table.at[i]];
    t.rows.forEach(([text], row) => {
      const choice = found.get(text) ?? { key: key(t.of!.rows[row]), text, group: table.title, at: sources.map(() => null) };
      choice.at[i] = { table: table.at[i], row, column: -1 };
      found.set(text, choice);
    });
  });
  return [...found.values()];
}

/** The single numbers that all results have. Each can be a column where a result takes one row. */
function numbersShared(sources: Source[], tables: TableChoice[]): Choice[] {
  return tables.flatMap((table) => {
    const all = sources.map((s, i) => s.report.tables[table.at[i]]);
    const alone = all.every((t) => t.rows.length === 1);
    const rows = alone ? [{ key: all[0].of!.rows[0], text: all[0].rows[0][0], at: all.map((_, i) => ({ table: table.at[i], row: 0, column: -1 })) }] : rowsOfAll(sources, table).filter((r) => r.at.every(Boolean));
    const columns = columnsShared(sources, table);
    // A row named "Cohen's d" says more than its heading "Value".
    const named = columns.some((c) => c.key === "value");
    return rows.flatMap((r) =>
      columns.flatMap((c): Choice[] => {
        const at = r.at.map((spot, i) => ({ ...spot!, column: c.at[i]!.column }));
        if (at.every((spot, i) => all[i].numbers![spot.row][spot.column] === null)) return [];
        const text = c.key === "value" ? r.text : alone && !named ? c.text : `${r.text}: ${c.text}`;
        return [{ key: `${table.key}/${r.key}/${c.key}`, text, group: table.title, at }];
      }),
    );
  });
}

/** What can stand as a column and as a row of such a table. */
export function offered(sources: Source[], { layout, table }: Pick<JoinedPick, "layout" | "table">): { tables: TableChoice[]; columns: Choice[]; rows: Choice[] } {
  const tables = tablesShared(sources);
  if (layout === "lines") return { tables, columns: numbersShared(sources, tables), rows: [] };
  const chosen = tables.find((t) => t.key === table) ?? tables[0];
  return chosen ? { tables, columns: columnsShared(sources, chosen), rows: rowsOfAll(sources, chosen) } : { tables, columns: [], rows: [] };
}

const inOrder = (all: Choice[], keys: string[]) => keys.flatMap((k) => all.find((c) => c.key === k) ?? []);

/** Without a pick, or after results were added or taken out: what is still there, by its text. */
export function carried(before: Choice[], now: Choice[], keys: string[]): string[] {
  return inOrder(before, keys).flatMap((old) => now.find((c) => c.text === old.text && c.group === old.group)?.key ?? []);
}

interface Cell extends Spot {
  source: number;
}
export interface Arranged {
  table: ReportTable;
  /** Every cell with its place, for what has to be said about them. */
  cells: (Cell | null)[][];
  kindOf: (c: Cell) => string;
  columnOf: (c: Cell) => string;
  /** The rows that were taken of tests that can be done in several ways, with the headings of their columns. */
  ways: { row: string; columns: string[] }[];
}

/** The table that was picked. Every cell is a cell of one of the results, with its text, its full number and its marks. */
export function arrange(sources: Source[], picked: JoinedPick, title: string): Arranged {
  const { columns, rows } = offered(sources, picked);
  const [across, down] = [inOrder(columns, picked.columns), inOrder(rows, picked.rows)];
  const tableOf = (c: Cell) => sources[c.source].report.tables[c.table];
  const ways: Arranged["ways"] = [];
  let headers: string[] = [];
  let lines: { name: string; cells: (Cell | null)[] }[] = [];

  if (picked.layout === "lines") {
    const idOf = (c: Choice) => sources[0].report.tables[c.at[0]!.table].of!.id;
    const rowOf = (c: Choice) => sources[0].report.tables[c.at[0]!.table].rows[c.at[0]!.row][0];
    const short = across.map((c) => {
      const same = across.filter((x) => x.group === c.group);
      const oneWay = WAYS.includes(idOf(c)) && same.every((x) => rowOf(x) === rowOf(c));
      const text = oneWay && c.text.startsWith(`${rowOf(c)}: `) ? c.text.slice(rowOf(c).length + 2) : c.text;
      if (oneWay && text !== c.text) {
        const way = ways.find((w) => w.row === rowOf(c)) ?? { row: rowOf(c), columns: [] };
        if (way.columns.length === 0) ways.push(way);
        way.columns.push(text);
      }
      return text;
    });
    // Two columns never have one heading: such a one gets the name of its row or of its table back.
    const longer = [(c: Choice) => c.text, (c: Choice) => `${c.group}: ${c.text}`, (c: Choice) => `${c.group}: ${rowOf(c)}: ${c.text}`];
    headers = longer.reduce((names, longerName) => names.map((text, i) => (names.filter((x) => x === text).length === 1 ? text : longerName(across[i]))), short);
    lines = sources.map((s, source) => ({ name: s.name, cells: across.map((c) => ({ source, ...c.at[source]! })) }));
  } else if (picked.layout === "under") {
    headers = across.map((c) => c.text);
    // A row that only one of them has needs no name of its result before it, and neither does the only row of each.
    const clear = down.every((r) => r.at.filter(Boolean).length === 1);
    const alone = sources.every((_, i) => down.filter((r) => r.at[i]).length <= 1);
    lines = sources.flatMap((s, source) =>
      down.flatMap((r) => {
        const spot = r.at[source];
        if (!spot) return [];
        const name = clear && !alone ? r.text : alone || r.text === s.name ? s.name : `${s.name}: ${r.text}`;
        return [{ name, cells: across.map((c) => ({ source, table: spot.table, row: spot.row, column: c.at[source]!.column })) }];
      }),
    );
  } else {
    headers = sources.flatMap((s) => across.map((c) => (across.length === 1 ? s.name : `${s.name}: ${c.text}`)));
    lines = down.map((r) => ({
      name: r.text,
      cells: sources.flatMap((_, source) => across.map((c) => (r.at[source] ? { source, table: r.at[source]!.table, row: r.at[source]!.row, column: c.at[source]!.column } : null))),
    }));
  }

  const cells = lines.map((l) => l.cells);
  const each = <T>(of: (c: Cell, t: ReportTable) => T): (T | null)[][] => cells.map((r) => r.map((c) => (c ? of(c, tableOf(c)) : null)));
  const marks = each((c, t) => t.marks?.[c.row]?.[c.column] ?? null);
  const legends = [...new Set(cells.flat().flatMap((c) => (c && tableOf(c).legend) || []))].join(" ");
  const from = each((c, t): CellSource => ({ item: sources[c.source].id, table: t.title, row: t.rows[c.row][0], column: t.headers[c.column + 1] }));
  return {
    table: {
      title,
      headers: ["", ...headers],
      rows: lines.map((l, i) => [l.name, ...each((c, t) => t.rows[c.row][c.column + 1])[i].map((text) => text ?? "")]),
      numbers: each((c, t) => t.numbers![c.row][c.column]),
      ...(marks.flat().some(Boolean) ? { marks } : {}),
      ...(marks.flat().some(Boolean) && legends ? { legend: legends } : {}),
      from,
    },
    cells,
    kindOf: (c) => tableOf(c).of!.kinds?.[c.row]?.[c.column] ?? "",
    columnOf: (c) => tableOf(c).of!.columns[c.column],
    ways,
  };
}
