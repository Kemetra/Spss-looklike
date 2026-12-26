import type { Construct, DataAnalysisResult, ResultTable } from "../types/dataAnalysis";
import type { SemTools } from "./semReport";

/** An axis that is made of axes (a factor of the second order): its arrows in a drawing, and what its numbers say. */
type Made = Pick<Construct, "parts">[];
export interface PartArrow {
  from: number;
  to: number;
  text: string;
  clear: boolean;
  part: true;
}

/** From each axis that is made of axes to those. Without numbers, for the form. */
export const partArrows = (constructs: Made): PartArrow[] => constructs.flatMap((c, from) => (c.parts ?? []).map((to) => ({ from, to, text: "", clear: true, part: true as const })));

/** What a caption adds where such arrows are drawn: they are thinner than those of the hypotheses. */
export const thinArrows = (paths: { part?: true }[]): readonly [en: string, ar: string] =>
  paths.some((p) => p.part)
    ? [" A thin arrow goes from an axis to one that it is made of, with its loading.", " والسهم الرفيع يخرج من محور إلى أحد المحاور التي يتكوّن منها، وعليه تشبعه."]
    : ["", ""];

const cell = (t: ResultTable, row: number, column: string) => t.rows[row]?.cells[t.columns.findIndex((c) => c.key === column)] ?? null;

/** Everything that R found about one part: the arrow, its standardised loading and whether that is above or below zero. */
export function partsOf(result: DataAnalysisResult, format: SemTools["format"]) {
  return partArrows(result.structure?.constructs ?? []).flatMap((arrow) => {
    const table = result.tables.find((t) => t.id === "sem_parts" && t.subject?.key === `L${arrow.from + 1}`);
    const row = table?.rows.findIndex((r) => r.label.key === `L${arrow.to + 1}`) ?? -1;
    if (!table || row < 0) return [];
    const [value, p, low, high] = ["beta", "p", "boot_low", "boot_high"].map((column) => cell(table, row, column));
    // The first arrow is fixed at 1, so it has no p, and only an interval can say something about it.
    const clear = low !== null && high !== null ? low > 0 || high < 0 : p === null || p < 0.05;
    return [{ ...arrow, row, text: format("loading", value), clear }];
  });
}

/** How much of each axis of axes is seen in its parts, against the same guides as for items. */
export function madeSentences(result: DataAnalysisResult, { locale, format, ltr }: SemTools): string[] {
  const { constructs } = result.structure ?? { constructs: [] };
  const ar = locale === "ar";
  const quote = (i: number) => (ar ? `«${constructs[i].name}»` : `“${constructs[i].name}”`);
  const comma = ar ? "، " : ", ";
  const quality = result.tables.find((t) => t.id === "sem_made");
  const parts = partsOf(result, format);
  return (quality?.rows ?? []).flatMap((r, i) => {
    const made = Number(r.label.key.slice(1)) - 1;
    const own = parts.filter((p) => p.from === made);
    if (!constructs[made] || own.length === 0) return [];
    const [rho, ave] = ["rho_c", "ave"].map((column) => cell(quality!, i, column));
    const good = (rho ?? 0) >= 0.7 && (ave ?? 0) >= 0.5;
    const list = own.map((p) => `${quote(p.to)} ${ltr(p.text)}`).join(comma);
    const [first, second] = [ltr(format("rho_c", rho)), ltr(format("ave", ave))];
    const out = [
      ar
        ? `${quote(made)} هو ما تشترك فيه محاوره، وتشبع كل محور عليه: ${list}.`
        : `${quote(made)} is what its axes have in common. The loading of each axis on it: ${list}.`,
      good
        ? ar
          ? `يظهر ${quote(made)} بوضوح في محاوره: الثبات المركب ${first}، ومتوسط التباين المستخلص (AVE) ${second}، والحدود المعتادة ${ltr("0.70")} و${ltr("0.50")}.`
          : `${quote(made)} shows clearly in its axes: composite reliability ${first} and AVE ${second}, against the usual guides of 0.70 and 0.50.`
        : ar
          ? `محاور ${quote(made)} لا تشترك في الكثير: الثبات المركب ${first}، ومتوسط التباين المستخلص (AVE) ${second}، والحدود المعتادة ${ltr("0.70")} و${ltr("0.50")}. راجع هل من المناسب جمعها في محور واحد.`
          : `The axes of ${quote(made)} have little in common: composite reliability ${first} and AVE ${second}, against the usual guides of 0.70 and 0.50. Think again about whether they belong in one axis.`,
    ];
    const unsure = own.filter((p) => !p.clear).map((p) => quote(p.to)).join(comma);
    if (unsure) {
      out.push(
        ar
          ? `لا توجد أدلة كافية على أن هذه المحاور تنتمي إلى ${quote(made)}: ${unsure}.`
          : `There is not enough evidence that these axes belong to ${quote(made)}: ${unsure}.`,
      );
    }
    return out;
  });
}
