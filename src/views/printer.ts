import { KEPT, keepsEveryone } from "./everyoneCounts";
import type { DataAnalysisResult, ReportFigure, ReportTable, ResultLabel, ResultTable } from "../types/dataAnalysis";

/** What the printed reports of all models share: squares, lists, settings and drawings built from the numbers of R. */
export type Pair = readonly [en: string, ar: string];

/** A whole matrix of numbers. */
export interface Grid {
  title: Pair;
  /** The word above its first column. */
  corner?: Pair;
  /** A row for each person. */
  people?: true;
  /** The start of the keys of its rows, which stand for a number only. */
  counted?: string;
  /** Zeros are cells that the model does not have. */
  blank?: true;
  legend?: Pair;
}

export interface Tools {
  locale: "ar" | "en";
  label: (l: ResultLabel) => string;
  format: (key: string, v: number | null) => string;
  /** The drawing of the whole model with the loadings, when the model is small enough to be drawn. */
  whole: Extract<ReportFigure, { type: "structure" }> | undefined;
}
export type Made = Pick<ReportTable, "title" | "headers" | "rows" | "numbers" | "grid" | "onePerRow" | "people" | "legend"> & {
  id: string;
  /** The kind of number in its cells, for the marks: one for the whole table, or one for each cell. */
  kind?: string | string[][];
};
export interface Printed {
  tables: Made[];
  figures: { id: string; about?: string; figure: ReportFigure }[];
  notes: string[];
}
export interface NamedRow {
  key: string;
  name: string;
}

/** A square with more columns than this is set in the small type of a matrix, which can be moved sideways. */
const MOST_WIDE = 10;
/** More rows than this make a drawing of points too long. */
const MOST_POINTS = 45;

export const RANGE: Pair = ["The circle is the value, and the line around it is its 95% interval. Filled circles are clear results.", "الدائرة هي القيمة، والخط حولها هو فترة الثقة 95%. والدائرة الممتلئة نتيجة واضحة."];
export const REACHED: Pair = ["The circle is the value, and the line around it is its 95% interval. Filled circles meet the usual guide.", "الدائرة هي القيمة، والخط حولها هو فترة الثقة 95%. والدائرة الممتلئة تحقق الحد المعتاد."];
export const MEETS: Pair = ["Bars that reach the dashed line meet the usual guide.", "الأعمدة التي تصل إلى الخط المتقطع تحقق الحد المعتاد."];
export const LOADING_GUIDE: Pair = ["The dashed line at 0.70 is the usual guide.", "الخط المتقطع عند 0.70 هو الحد المعتاد."];
export const HTMT_GUIDE: Pair = [
  "The dashed line at 0.90 is the usual guide: a pair to the right of it may be one axis, not two.",
  "الخط المتقطع عند 0.90 هو الحد المعتاد: الزوج الذي يقع على يمينه قد يكون محورًا واحدًا لا محورين.",
];
const EACH_PERSON: Pair = ["Each row is one person, with the number of the row in the data file.", "كل صف هو شخص واحد، ورقمه هو رقم صفه في ملف البيانات."];
const ANSWERS = new Set(["pls_answers", "sem_answers", "pls_answers_100"]);

export function printer(result: DataAnalysisResult, { locale, label, format }: Tools, isPair: (table: string) => boolean) {
  const L = ([en, ar]: Pair) => (locale === "ar" ? ar : en);
  const made: Printed = { tables: [], figures: [], notes: [] };
  const { tables, figures } = made;
  const printed = result.printout ?? [];
  const of = (id: string) => [...result.tables, ...printed].filter((t) => t.id === id);
  /** The numbers of one column by the key of their row, also where each axis has a table of its own. */
  const column = (id: string, col: string) =>
    new Map(of(id).flatMap((t) => ((c) => (c < 0 ? [] : t.rows.map((r): [string, number | null] => [r.label.key, r.cells[c] ?? null])))(t.columns.findIndex((x) => x.key === col))));
  const route = (names: string[]) => L(["\u200e", "\u200f"]) + names.join(L([" \u200e→\u200e ", " \u200f←\u200f "]));
  /** The axes with the keys that R knows them by. */
  const axes: NamedRow[] = (result.structure?.constructs ?? []).map((c, i) => ({ key: `L${i + 1}`, name: c.name }));

  /** A square with a column for each axis, or for each of `across`. */
  const matrix = (id: string, title: Pair, kind: string, down: NamedRow[], value: (row: string, col: string) => number | null | undefined, look = "bias", legend?: Pair, across: NamedRow[] = axes) => {
    const numbers = down.map((r) => across.map((c) => value(r.key, c.key) ?? null));
    if (numbers.every((row) => row.every((v) => v === null))) return;
    tables.push({ id, kind, title: L(title), ...(across.length > MOST_WIDE ? { grid: true } : {}), headers: ["", ...across.map((a) => a.name)], rows: down.map((r, i) => [r.name, ...numbers[i].map((v) => format(look, v))]), numbers, ...(legend ? { legend: L(legend) } : {}) });
  };
  /** One column of a table as a list of its own. */
  const list = (id: string, title: Pair, kind: string, from: ResultTable[], col: string, heading: Pair) => {
    const rows = from.flatMap((t) => {
      const c = t.columns.findIndex((x) => x.key === col);
      return c < 0 ? [] : t.rows.map((r) => ({ name: r.label.names.length > 1 ? route(r.label.names) : label(r.label), value: r.cells[c] ?? null }));
    });
    if (rows.some((r) => r.value !== null)) tables.push({ id, kind, title: L(title), headers: ["", L(heading)], rows: rows.map((r) => [r.name, format(kind, r.value)]), numbers: rows.map((r) => [r.value]) });
  };
  /** The matrices that R wrote, as they are. */
  const grids = (known: Record<string, Grid>) => {
    for (const t of printed) {
      const grid = known[t.id];
      if (!grid) continue;
      const start = grid.people ? "row" : grid.counted;
      // Whole answers are written as they are in the file.
      const whole = ANSWERS.has(t.id) ? t.columns.map((_, c) => t.rows.every((r) => r.cells[c] === null || Number.isInteger(r.cells[c]))) : [];
      const legend = grid.people ? EACH_PERSON : grid.legend;
      tables.push({
        id: t.id,
        title: L(grid.title),
        grid: true,
        headers: [L(grid.corner ?? (grid.people ? ["Row", "الصف"] : ["", ""])), ...t.columns.map(label)],
        rows: t.rows.map((r) => [start ? r.label.key.replace(start, "") : label(r.label), ...r.cells.map((v, c) => (whole[c] && v !== null ? String(v) : grid.blank && v === 0 ? "" : format("bias", v)))]),
        ...(grid.people ? { onePerRow: true, people: true } : {}),
        ...(legend ? { legend: L(legend) } : {}),
      });
    }
  };

  const set = new Map((printed.find((t) => t.id === `${result.analysis}_settings`)?.rows ?? []).map((r) => [r.label.key, r.cells[0] ?? null]));
  /** One of the settings that R wrote. */
  const value = (key: string) => format("n", set.get(key) ?? null);
  const settings = (id: string, title: Pair, rows: [Pair, string][]) =>
    tables.push({ id, title: L(title), headers: [L(["Setting", "الإعداد"]), L(["Value", "القيمة"])], rows: rows.map(([name, text]) => [L(name), text]) });
  const dataSettings = () =>
    settings("data_settings", ["Settings of the data", "إعدادات البيانات"], [
      ...(result.fileName ? [[["Data file", "ملف البيانات"], result.fileName] as [Pair, string]] : []),
      [result.only ? ["People in this group", "عدد الأشخاص في هذه المجموعة"] : ["Rows in the file", "عدد الصفوف في الملف"], String(result.rowsTotal)],
      [["People used", "عدد الأشخاص المستخدم"], String(result.rowsUsed)],
      [["Missing answers", "الإجابات الناقصة"], L(keepsEveryone(result) ? KEPT : result.details?.fillMeans ? ["The mean of the column (mean replacement)", "متوسط العمود (Mean replacement)"] : ["People without a missing answer (casewise deletion)", "من أجاب عن كل الفقرات فقط (Casewise deletion)"])],
    ]);

  const forest = (id: string, from: ResultTable[], col: string, title: Pair, none: number, caption: Pair, guide?: Pair) => {
    const rows = from.flatMap((table) => {
      // The interval of repeated samples, or that of the formula where nobody was drawn again.
      const kind = table.columns.some((c) => c.key === "boot_low") ? "boot" : "ci";
      const at = ["low", "high"].map((end) => table.columns.findIndex((c) => c.key === `${kind}_${end}`));
      const [v, p] = [col, "p"].map((k) => table.columns.findIndex((c) => c.key === k));
      return table.rows.flatMap((r) => {
        const [value, low, high] = [v, ...at].map((i) => r.cells[i] ?? null);
        if (value === null) return [];
        const { names } = r.label;
        const clear = guide ? (none === 0.9 ? value <= none : value >= none) : (r.cells[p] ?? 1) < 0.05;
        const range = low === null || high === null ? "" : ` [${format("bias", low)}, ${format("bias", high)}]`;
        return [{ name: names.length < 2 ? label(r.label) : isPair(table.id) ? names.join(" ↔ ") : route(names), value, low, high, text: format("bias", value) + range, clear }];
      });
    });
    if (rows.length > 1 && rows.length <= MOST_POINTS) figures.push({ id, figure: { type: "forest", title: L(title), caption: L(caption), x: L(title), none, ...(guide ? { guide: L(guide) } : {}), rows } });
  };
  const bars = (id: string, from: string, col: string, title: Pair, caption: Pair, guide?: number) => {
    const rows = of(from).flatMap((table) => {
      const c = table.columns.findIndex((x) => x.key === col);
      return table.rows.flatMap((r) => ((v) => (v === null ? [] : [{ name: label(r.label), value: v, text: format(col, v), low: guide !== undefined && v < guide }]))(r.cells[c] ?? null));
    });
    const guides = guide === undefined ? [] : [{ value: guide, name: L([`usual guide ${guide.toFixed(2)}`, `الحد المعتاد ${guide.toFixed(2)}`]) }];
    if (rows.length > 1) figures.push({ id, figure: { type: "levels", caption: L(caption), x: L(title), guides, rows } });
  };
  const note = (en: string, ar: string) => made.notes.push(L([en, ar]));
  const leftOut = () => {
    if (!set.has("people_left_out")) return;
    const n = value("people_left_out");
    note(
      `The tables with a row for each person are left out, because the file has many people (${n}).`,
      `الجداول التي فيها صف لكل شخص غير موجودة هنا، لأن عدد الأشخاص كبير (${n}).`,
    );
  };
  return { made, L, of, column, route, axes, matrix, list, grids, set, value, settings, dataSettings, forest, bars, note, leftOut };
}
