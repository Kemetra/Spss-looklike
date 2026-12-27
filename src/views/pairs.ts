import type { DataAnalysisResult, ResultTable } from "../types/dataAnalysis";

/** One comparison of two groups, or of two measurements of the same people. */
export interface PairFound {
  /** The keys and the names of the one that is higher and the one that is lower. */
  higher: { key: string; name: string };
  lower: { key: string; name: string };
  /** How much higher, in the units of the outcome; null for a comparison of ranks. */
  by: number | null;
  range: [low: number, high: number] | null;
  p: number;
  clear: boolean;
  /** How far apart the two are, for sorting the pairs of one table. */
  apart: number;
}

const TABLES = ["games_howell", "dunn", "repeated_pairs", "signed_rank_pairs", "adjusted_pairs"] as const;

/** The table that compares every two groups, for a test of several groups. */
export const pairsTable = (result: DataAnalysisResult) => result.tables.find((t) => (TABLES as readonly string[]).includes(t.id));

/** Every pair of a table, with the higher one named first. The p-value adjusted for the number of pairs leads where there is one. */
export function pairsOf(t: ResultTable | undefined): PairFound[] {
  if (!t) return [];
  const at = (cells: (number | null)[], column: string) => {
    const c = t.columns.findIndex((x) => x.key === column);
    return c < 0 ? null : (cells[c] ?? null);
  };
  return t.rows.flatMap(({ label, cells }) => {
    const [a, b] = label.key.split("|");
    const [first, second] = label.names;
    const gap = at(cells, "diff") ?? at(cells, "rank_diff") ?? at(cells, "rank_r");
    const p = at(cells, "p_holm") ?? at(cells, "p");
    if (gap === null || p === null || second === undefined) return [];
    const up = gap >= 0;
    const [one, other] = [{ key: a, name: first }, { key: b, name: second }];
    const [low, high] = [at(cells, "ci_low"), at(cells, "ci_high")];
    return [{
      higher: up ? one : other,
      lower: up ? other : one,
      by: at(cells, "diff") === null ? null : Math.abs(gap),
      range: low === null || high === null ? null : up ? [low, high] : [-high, -low],
      p,
      clear: p < 0.05,
      apart: Math.abs(gap),
    }];
  });
}

/** The pairs that differ, with the widest gap first. */
export const clearest = (t: ResultTable | undefined) => pairsOf(t).filter((x) => x.clear).sort((a, b) => b.apart - a.apart);

interface Words {
  say: (en: string, ar: string) => void;
  num: (key: string, v: number | null) => string;
  pText: (p: number) => string;
  ltr: (s: string) => string;
}
const MOST = 6;

/** Which groups differ, in whose favour and by how much. The widest gaps stand first. Says nothing when no pair is clear. */
export function describePairs(t: ResultTable | undefined, { say, num, pText, ltr }: Words): boolean {
  const clear = clearest(t);
  if (clear.length === 0) return false;
  const plain = (v: number) => num("diff", v).replace(/\u200e/g, "");
  const texts = clear.slice(0, MOST).map(({ higher, lower, by, range, p }) => {
    const interval = range ? ltr(`[${plain(range[0])}, ${plain(range[1])}]`) : "";
    return {
      en: `“${higher.name}” ${by === null ? "tends to be" : "is"} higher than “${lower.name}”${by === null ? "" : ` by ${num("diff", by)}`} (${range ? `95% interval ${interval}, ` : ""}${pText(p)})`,
      ar: `«${higher.name}» أعلى${by === null ? " في الغالب" : ""} من «${lower.name}»${by === null ? "" : ` بمقدار ${num("diff", by)}`} (${range ? `فترة الثقة 95% ${interval}، ` : ""}${pText(p)})`,
    };
  });
  const more = clear.length > MOST ? [" The table shows the others.", " والباقي في الجدول."] : ["", ""];
  say(`The pairs that differ: ${texts.map((x) => x.en).join("; ")}.${more[0]}`, `الأزواج التي بينها فرق: ${texts.map((x) => x.ar).join("؛ ")}.${more[1]}`);
  return true;
}
