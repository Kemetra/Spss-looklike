import type { Construct, DataAnalysisResult, ResultTable } from "../types/dataAnalysis";
import type { SemTools } from "./semReport";

/** An axis that is made of axes (a factor of the second order): its arrows in a drawing, and what its numbers say. */
type Made = Pick<Construct, "parts" | "formative">[];
export interface PartArrow {
  from: number;
  to: number;
  text: string;
  clear: boolean;
  part: true;
}

/** From an axis to one that it is made of, or the other way where these make it up (formative). */
const arrowOf = (c: Made[number], made: number, inner: number): PartArrow => ({ ...(c.formative ? { from: inner, to: made } : { from: made, to: inner }), text: "", clear: true, part: true });

/** The arrows of every axis that is made of axes. Without numbers, for the form. */
export const partArrows = (constructs: Made): PartArrow[] => constructs.flatMap((c, made) => (c.parts ?? []).map((inner) => arrowOf(c, made, inner)));

/** What a caption adds where such arrows are drawn: they are thinner than those of the hypotheses. */
export function thinArrows(constructs: Made): readonly [en: string, ar: string] {
  const made = constructs.filter((c) => c.parts);
  const [holds, makes] = [made.some((c) => !c.formative), made.some((c) => c.formative)];
  return [
    `${holds ? " A thin arrow goes from an axis to one that it is made of, with its loading." : ""}${makes ? " A thin arrow goes from an axis to the one that it helps to make up, with its weight." : ""}`,
    `${holds ? " والسهم الرفيع يخرج من محور إلى أحد المحاور التي يتكوّن منها، وعليه تشبعه." : ""}${makes ? " والسهم الرفيع يخرج من محور إلى المحور الذي يساهم في تكوينه، وعليه وزنه." : ""}`,
  ];
}

const cell = (t: ResultTable, row: number, column: string) => t.rows[row]?.cells[t.columns.findIndex((c) => c.key === column)] ?? null;

/** Where R wrote how strongly an axis and its parts belong together. */
export const partTable = (analysis: string, formative: boolean): readonly [table: string, column: string] =>
  analysis === "sem" ? ["sem_parts", "beta"] : formative ? ["pls_weights", "weight_b"] : ["pls_loadings", "loading"];

/** Everything that R found about one part: the arrow, its standardised loading (or its weight) and whether that is above or below zero. */
export function partsOf(result: DataAnalysisResult, format: SemTools["format"]) {
  return (result.structure?.constructs ?? []).flatMap((c, made) =>
    (c.parts ?? []).flatMap((inner) => {
      const [id, column] = partTable(result.analysis, c.formative);
      const table = result.tables.find((t) => t.id === id && t.subject?.key === `L${made + 1}`);
      const row = table?.rows.findIndex((r) => r.label.key === `L${inner + 1}`) ?? -1;
      if (!table || row < 0) return [];
      const [value, p, low, high] = [column, "p", "boot_low", "boot_high"].map((name) => cell(table, row, name));
      // The first arrow of CB-SEM is fixed at 1, so it has no p, and only an interval can say something about it.
      const clear = low !== null && high !== null ? low > 0 || high < 0 : p === null || p < 0.05;
      return [{ ...arrowOf(c, made, inner), made, inner, text: format("loading", value), clear }];
    }),
  );
}

/** What each axis of axes and its parts have to do with one another, and in CB-SEM against the same guides as for items: PLS-SEM has these in its list of all axes. */
export function madeSentences(result: DataAnalysisResult, { locale, format, ltr }: SemTools): string[] {
  const { constructs } = result.structure ?? { constructs: [] };
  const ar = locale === "ar";
  const quote = (i: number) => (ar ? `«${constructs[i].name}»` : `“${constructs[i].name}”`);
  const comma = ar ? "، " : ", ";
  const say = (en: string, arabic: string) => (ar ? arabic : en);
  const quality = result.tables.find((t) => t.id === "sem_made");
  const parts = partsOf(result, format);
  return constructs.flatMap((c, made) => {
    const own = parts.filter((p) => p.made === made);
    if (own.length === 0) return [];
    const name = quote(made);
    const list = own.map((p) => `${quote(p.inner)} ${ltr(p.text)}`).join(comma);
    const out = [
      c.formative
        ? say(`${name} is made up by its axes. The weight of each, which is what it adds beside the others: ${list}.`, `${name} تكوّنه محاوره، ووزن كل محور هو ما يضيفه بجانب الباقي: ${list}.`)
        : say(`${name} is what its axes have in common. The loading of each axis on it: ${list}.`, `${name} هو ما تشترك فيه محاوره، وتشبع كل محور عليه: ${list}.`),
    ];
    const row = quality?.rows.findIndex((r) => r.label.key === `L${made + 1}`) ?? -1;
    if (quality && row >= 0) {
      const [rho, ave] = ["rho_c", "ave"].map((column) => cell(quality, row, column));
      const [first, second] = [ltr(format("rho_c", rho)), ltr(format("ave", ave))];
      out.push(
        (rho ?? 0) >= 0.7 && (ave ?? 0) >= 0.5
          ? say(
              `${name} shows clearly in its axes: composite reliability ${first} and AVE ${second}, against the usual guides of 0.70 and 0.50.`,
              `يظهر ${name} بوضوح في محاوره: الثبات المركب ${first}، ومتوسط التباين المستخلص (AVE) ${second}، والحدود المعتادة ${ltr("0.70")} و${ltr("0.50")}.`,
            )
          : say(
              `The axes of ${name} have little in common: composite reliability ${first} and AVE ${second}, against the usual guides of 0.70 and 0.50. Think again about whether they belong in one axis.`,
              `محاور ${name} لا تشترك في الكثير: الثبات المركب ${first}، ومتوسط التباين المستخلص (AVE) ${second}، والحدود المعتادة ${ltr("0.70")} و${ltr("0.50")}. راجع هل من المناسب جمعها في محور واحد.`,
            ),
      );
    }
    const unsure = own.filter((p) => !p.clear).map((p) => quote(p.inner)).join(comma);
    if (unsure) {
      out.push(
        c.formative
          ? say(`There is not enough evidence that these axes add something of their own to ${name}: ${unsure}.`, `لا توجد أدلة كافية على أن هذه المحاور تضيف شيئًا خاصًا بها إلى ${name}: ${unsure}.`)
          : say(`There is not enough evidence that these axes belong to ${name}: ${unsure}.`, `لا توجد أدلة كافية على أن هذه المحاور تنتمي إلى ${name}: ${unsure}.`),
      );
    }
    return out;
  });
}

/** How PLS-SEM works out such an axis, where its numbers come from, and what the app leaves out. */
export function stagesFootnotes({ locale }: Pick<SemTools, "locale">): string[] {
  return (
    [
      [
        "An axis that is made of axes is calculated in two stages (disjoint two-stage approach, Sarstedt and others, 2019). First its axes stand in its place, with all of its arrows. Then their scores stand as its items, and every other axis keeps its own.",
        "المحور الذي يتكوّن من محاور يُحسب على مرحلتين (Disjoint two-stage approach, Sarstedt وآخرون، 2019): في الأولى تحل محاوره محله بكل أسهمه، وفي الثانية تحل درجاتها محل فقراته، ويبقى كل محور آخر بفقراته.",
      ],
      [
        "The loadings and the reliability of the axes inside it are from the first stage, and everything else is from the second. Every sample goes through both stages, so the standard errors can differ a little from a program that keeps the scores of the first stage.",
        "تشبعات المحاور التي بداخله وثباتها من المرحلة الأولى، وكل ما عداها من الثانية. وتمر كل عينة بالمرحلتين، فقد يختلف الخطأ المعياري قليلًا عن برنامج يثبّت درجات المرحلة الأولى.",
      ],
      [
        "Not calculated for a model with such an axis: predicting new people, importance and performance, two groups, and the samples of the fit.",
        "لا يُحسب لنموذج فيه مثل هذا المحور: توقع أشخاص جدد، والأهمية والأداء، والمقارنة بين مجموعتين، وعينات المطابقة.",
      ],
    ] as const
  ).map(([en, ar]) => (locale === "ar" ? ar : en));
}
