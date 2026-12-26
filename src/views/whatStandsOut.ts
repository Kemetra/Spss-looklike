import type { DataCheck, DatasetSummary, Mend, Preparation } from "../types/dataAnalysis";
import { canJoin, strayWords, withMend } from "./mends";

/** What in the open file would change the results, said before a map is drawn. The page of the data has all that was found. */

type OddAnswer = Preparation["missing"][number];
export type Finding =
  /** Rows at the end that are no people, and rows that Excel hides. */
  | { what: "below" | "hidden"; rows: number[] }
  /** The later rows of people who surely stand there already. */
  | { what: "twice"; rows: number[] }
  /** Rows with the same choices. They can be two people who agree, so they are looked at first. */
  | { what: "copies"; groups: number }
  /** One number such as 99, in every column that has it. */
  | { what: "code"; value: number; answers: OddAnswer[]; cells: number }
  /** A number that no other item has as an answer. */
  | { what: "beyond"; value: number; answers: [OddAnswer]; cells: number }
  | { what: "spelling"; mend: Extract<Mend, { type: "same" }> }
  /** Words in a column of numbers, and several answers in one cell: the person looks at them on the other page. */
  | { what: "words"; column: string; cells: number }
  | { what: "several"; column: string };

export function findingsOf(check: DataCheck, data: DatasetSummary, preparation: Preparation): Finding[] {
  const extra = [...new Set(check.twice.flatMap((t) => t.rows.slice(1)))].sort((a, b) => a - b);
  const codes = check.odd.filter((o) => o.reason === "code");
  return [
    ...(["below", "hidden"] as const).flatMap((what): Finding[] => (check[what].length > 0 ? [{ what, rows: check[what] }] : [])),
    ...(extra.length > 0 ? [{ what: "twice" as const, rows: extra }] : []),
    ...(check.repeatedTotal > 0 ? [{ what: "copies" as const, groups: check.repeatedTotal }] : []),
    ...[...new Set(codes.map((o) => o.value))].map((value): Finding => {
      const same = codes.filter((o) => o.value === value);
      return { what: "code", value, answers: same.map(({ column }) => ({ column, value })), cells: same.reduce((n, o) => n + o.count, 0) };
    }),
    ...check.odd.filter((o) => o.reason === "scale").map(({ column, value, count }): Finding => ({ what: "beyond", value, answers: [{ column, value }], cells: count })),
    ...check.spellings.filter((s) => canJoin(s.column, preparation)).map(({ column, texts, counts }): Finding => ({ what: "spelling", mend: { type: "same", column, texts, to: texts[counts.indexOf(Math.max(...counts))] } })),
    ...data.columns.flatMap((c): Finding[] => {
      const words = c.origin ? [] : strayWords(c, preparation);
      return words.length > 0 ? [{ what: "words", column: c.key, cells: words.reduce((n, w) => n + w.count, 0) }] : [];
    }),
    ...check.several.map(({ column }): Finding => ({ what: "several", column })),
  ];
}

/** The preparation after the person agreed; null when they have to look at the answers first. */
export function settled(preparation: Preparation, finding: Finding): Preparation | null {
  switch (finding.what) {
    case "below":
    case "hidden":
    case "twice":
      return { ...preparation, excluded: [...(preparation.excluded ?? []), { type: "rows", rows: finding.rows }] };
    case "code":
    case "beyond":
      return { ...preparation, missing: [...preparation.missing, ...finding.answers] };
    case "spelling":
      return withMend(preparation, finding.mend);
    default:
      return null;
  }
}
