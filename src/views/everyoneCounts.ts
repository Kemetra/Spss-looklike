/**
 * People who skipped an item in a model of axes. The app leaves them out, unless the person asks to keep everybody who answered
 * at least one item (full information maximum likelihood, FIML). The reader has to know which of the two it was, whom it kept,
 * and what it takes for granted (docs/plans/2026-12-31-everybody-counts.md).
 */
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { isOrdered, isTurned } from "./orderedAnswers";

type Pair = readonly [en: string, ar: string];
type Ltr = (s: string) => string;
type Asked = Pick<DataAnalysisResult, "analysis" | "details">;

/** Whether a covariance model kept the people who skipped an item. */
export const keepsEveryone = ({ analysis, details }: Asked) => analysis === "sem" && details?.everyone === true;

/** Whether the intervals of a covariance model come from the formula: nobody was drawn again, and every route has a p. */
export const byFormula = (result: Asked) => isOrdered(result) || keepsEveryone(result);

/** The people of such a model: all, those who answered every item, and those who answered none. */
export function peopleKept({ tables, rowsUsed, rowsTotal }: Pick<DataAnalysisResult, "tables" | "rowsUsed" | "rowsTotal">) {
  const table = tables.find((t) => t.id === "sem_people");
  const count = (key: string) => table?.rows.find((r) => r.label.key === key)?.cells[table.columns.findIndex((c) => c.key === "n")] ?? 0;
  return { used: rowsUsed, whole: count("nothing_missing"), some: count("some_missing"), none: rowsTotal - rowsUsed };
}

/** Who counts, in the place of “left out for missing answers”. */
export function whoCounts(result: DataAnalysisResult, inAll: Pair): Pair {
  const { used, whole, some, none } = peopleKept(result);
  return [
    `${inAll[0]}: ${result.rowsTotal}. Answered at least one item of the model, and counted: ${used} (every item: ${whole}; some items: ${some}). Answered none of them, and not counted: ${none}.`,
    `${inAll[1]}: ${result.rowsTotal}. من أجاب عن فقرة واحدة على الأقل من النموذج، وهم داخل الحساب: ${used} (عن كل الفقرات: ${whole}، وعن بعضها: ${some}). ومن لم يجب عن أي فقرة منه، وهم خارج الحساب: ${none}.`,
  ];
}

/** The same as a row of facts under the result. */
export const KEPT: Pair = ["Everybody who answered at least one item is kept (FIML)", "يبقى كل من أجاب عن فقرة واحدة على الأقل (FIML)"];

/** What limits the numbers of a model that kept everybody. */
export function everyoneLimits(result: DataAnalysisResult, ltr: Ltr): Pair[] {
  const note = (code: string) => result.notes.find((n) => n.code === code)?.detail;
  const out: Pair[] = [];
  const { some } = peopleKept(result);
  if (some > 0) {
    out.push([
      "Keeping the people who skipped an item is right only when whether somebody skipped it depends on nothing but the answers that are in this model (missing at random). The data cannot show whether that is so. Think of a reason why people skipped these items: when those with low values skipped them more often because of the value itself, these numbers are off as well.",
      `إبقاء من ترك فقرة بدون إجابة صحيح فقط إذا كان تركها لا يعتمد إلا على الإجابات الموجودة في هذا النموذج (${ltr("Missing at random")}). ولا تستطيع البيانات أن تبيّن ذلك. فكّر في سبب ترك هذه الفقرات: إذا تركها أصحاب القيم المنخفضة أكثر من غيرهم بسبب القيمة نفسها، فهذه الأرقام غير دقيقة أيضًا.`,
    ]);
  }
  const few = note("few_together");
  if (few) {
    const [a, b] = few.names;
    const share = few.key.split("|").at(-1) ?? "";
    const none = share === "0";
    out.push([
      `Few people answered both “${a}” and “${b}”: ${none ? "less than 1" : share}% of those who count. What the model says about the two together rests on them alone, so it is uncertain.`,
      `عدد قليل أجاب عن «${a}» و«${b}» معًا: ${none ? "أقل من " : ""}${ltr(`${none ? 1 : share}%`)} ممن دخلوا الحساب. وما يقوله النموذج عن الفقرتين معًا يعتمد على هؤلاء وحدهم، فهو غير مؤكد.`,
    ]);
  }
  return out;
}

/** How the numbers were made, under the tables. */
export function everyoneMethod(result: DataAnalysisResult, ltr: Ltr): Pair[] {
  return [
    [
      "Method: maximum likelihood from every answer that is there (full information maximum likelihood, FIML), as AMOS does once means and intercepts are estimated. Nobody is left out for one missing answer, and no answer is made up. The means of the items are estimated too, and the first item of each axis has an estimate of 1.",
      `الطريقة: الأرجحية العظمى من كل الإجابات الموجودة (${ltr("Full information maximum likelihood, FIML")})، كما يفعل ${ltr("AMOS")} عند تقدير المتوسطات (${ltr("Estimate means and intercepts")}). لا يُستبعد أحد بسبب إجابة ناقصة، ولا تُكتب إجابة بدل الناقصة. وتُقدَّر متوسطات الفقرات أيضًا، وتقدير أول فقرة في كل محور يساوي 1.`,
    ],
    [
      "The standard errors and the intervals of the standardised values come from the formula and not from repeated samples. The formula treats an indirect value as normally distributed, which is only roughly true.",
      "الأخطاء المعيارية وفترات الثقة للقيم المعيارية من المعادلة، وليست من إعادة المعاينة. وتفترض المعادلة أن القيمة غير المباشرة تتبع التوزيع الطبيعي، وهذا صحيح تقريبًا فقط.",
    ],
    [
      "Chi-square compares this model with the means and covariances that fit all the answers best, and it uses the number of people itself. Without gaps it is the usual one times n / (n − 1). SRMR, alpha, HTMT and what is left over come from those best covariances. GFI, AGFI and the modification indices are not given, because they need everybody's answers.",
      `يقارن مربع كاي هذا النموذج بالمتوسطات والتغايرات الأنسب لكل الإجابات، ويستخدم عدد الأشخاص نفسه. وعندما لا يوجد نقص يساوي القيمة المعتادة مضروبة في ${ltr("n / (n − 1)")}. ومن هذه التغايرات تُحسب ${ltr("SRMR")} وألفا و${ltr("HTMT")} والبواقي. ولا تظهر ${ltr("GFI")} و${ltr("AGFI")} ومؤشرات التعديل، لأنها تحتاج إلى إجابات الجميع.`,
    ],
    [
      `For whoever wants to check it, this line of lavaan gives the same numbers in R${isTurned(result) ? ", when the item that took the place of the first one is written first" : ""}: ${FIML_LINE}`,
      `لمن يريد المراجعة، هذا السطر من ${ltr("lavaan")} يعطي نفس الأرقام في ${ltr("R")}${isTurned(result) ? "، بشرط كتابة الفقرة التي حلت محل الأولى في أول محورها" : ""}: ${ltr(FIML_LINE)}`,
    ],
  ];
}

/** The line of lavaan that gives the same numbers. Without the last words it joins results that no arrow connects. */
export const FIML_LINE = 'sem(model, data, missing = "fiml", auto.cov.y = FALSE)';
