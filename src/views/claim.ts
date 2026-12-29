import type { AnalysisReport, DataAnalysisResult, ResultTable } from "../types/dataAnalysis";
import { isClear, sayLevel } from "./chosenSettings";
import { clearest } from "./pairs";
import { findingsOf } from "./findings";
import { cellOf } from "./presentation";
import { isWithheld, placeColumns } from "./studyDesign";

/** The one estimate behind the first sentence of a result, with its 95% interval, to draw under that sentence. */
export interface Claim {
  value: number;
  low: number;
  high: number;
  /** Where the estimate would stand if there were nothing to report. */
  none: number;
  /** Whether there is evidence. Left out, the interval tells it. */
  clear?: boolean;
  /** The same in words, with the digits of the table. */
  text: string;
}

const digits = (cell: string) => cell.replace(/[\u200e\u200f]/g, "");
/** The same digits with the other sign, for a pair that is named with the higher one first. */
const turned = (cell: string) => (/^[-−]/.test(cell) ? cell.slice(1) : /[1-9]/.test(cell) ? `-${cell}` : cell);

/** Picks a row that the tables hold already. Null where the first sentence has no single estimate with an interval behind it. */
export function claimInterval(result: DataAnalysisResult, report: AnalysisReport): Claim | null {
  const ar = report.locale === "ar";
  const L = (en: string, arabic: string) => (ar ? arabic : en);
  const quote = (name: string) => L(`“${name}”`, `«${name}»`);
  const ltr = (s: string) => (ar ? `\u200e${s}\u200e` : s);
  const find = (id: string) => result.tables.find((t) => t.id === id);

  /** `key` and `shown` name the same row in the result and in the report. */
  const read = (t: ResultTable | undefined, column: string, name: string, key?: string, shown = key, turn = false): Claim | null => {
    const row = key === undefined ? t?.rows[0] : t?.rows.find((r) => r.label.key === key);
    if (!t || !row) return null;
    const number = (k: string) => row.cells[t.columns.findIndex((c) => c.key === k)];
    const [value, low, high] = [column, "ci_low", "ci_high"].map(number);
    const cells = [column, "ci_low", "ci_high"].map((k) => cellOf(report, t.id, k, shown ?? row.label.key));
    const known = (v: number | null | undefined): v is number => typeof v === "number" && Number.isFinite(v);
    if (!known(value) || !known(low) || !known(high) || !cells.every((c): c is string => c !== null)) return null;
    const [v, from, to] = turn ? [cells[0], cells[2], cells[1]].map((c) => turned(digits(c))) : cells.map(digits);
    return {
      ...(turn ? { value: -value, low: -high, high: -low } : { value, low, high }),
      none: 0,
      clear: isClear(result, low, high, number("p") ?? null),
      text: sayLevel(L(`${name}: ${v}, 95% CI [${from}, ${to}]`, `${name}: ${ltr(v)}، فترة الثقة 95% ${ltr(`[${from}, ${to}]`)}`), result),
    };
  };
  // An interval that does not hold is not drawn under the sentence that says so.
  if (isWithheld(result) || placeColumns(result).length > 0 || findingsOf(result, report.locale).some((f) => f.main && f.withheld === "unsettled")) return null;
  const less = (first: string | undefined, second: string | undefined) =>
    first && second ? L(`${quote(first)} minus ${quote(second)}`, `${quote(first)} ناقص ${quote(second)}`) : L("Difference", "الفرق");

  switch (result.analysis) {
    case "compare_groups": {
      if (find("t_test")) {
        const names = find("group_stats")?.rows.map((r) => r.label.names[0]) ?? [];
        return read(find("t_test"), "diff", less(names[0], names[1]), "welch", "unequal");
      }
      // The sentences name a pair only where the groups as a whole differ.
      const t = find("welch_anova");
      const p = t?.rows[0]?.cells[t.columns.findIndex((c) => c.key === "p")];
      if (typeof p === "number" && p >= 0.05) return null;
      const pairs = find("games_howell");
      const pair = clearest(pairs)[0];
      if (!pair) return null;
      const same = `${pair.higher.key}|${pair.lower.key}`;
      const straight = pairs?.rows.some((r) => r.label.key === same);
      return read(pairs, "diff", less(pair.higher.name, pair.lower.name), straight ? same : `${pair.lower.key}|${pair.higher.key}`, undefined, !straight);
    }
    case "correlation":
      return find("correlation_pairs")?.rows.length === 1 ? read(find("correlation_pairs"), "r", L("Correlation", "معامل الارتباط")) : null;
    case "regression": {
      const factors = find("coefficients")?.rows.filter((r) => r.label.key !== "constant") ?? [];
      return factors.length === 1 ? read(find("coefficients"), "b", L("Slope (B)", "معامل الانحدار (B)"), factors[0].label.key) : null;
    }
    case "repeated": {
      const names = find("paired_test")?.rows[0]?.label.names ?? [];
      return read(find("paired_test"), "diff", less(names[0], names[1]));
    }
    case "known_number": {
      const t = find("known_tests");
      return t?.rows.length === 1 ? read(t, "diff", L(`${quote(t.rows[0].label.names[0])} minus the known number`, `${quote(t.rows[0].label.names[0])} ناقص الرقم المعروف`)) : null;
    }
    default:
      return null;
  }
}
