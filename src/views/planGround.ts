import { quoted } from "../i18n/mends";
import { analysisName } from "../i18n/dataAnalysis";
import { whoIsOut } from "../i18n/questionnaire";
import type { AnalysisKind, DatasetSummary } from "../types/dataAnalysis";
import { fitOf, sayDesign, sharedRows } from "./studyDesign";

/**
 * What an approved plan fixes besides its analyses: who is counted, who is left out, what happens to empty answers, the
 * level and the correction. It is written with the plan, before its analyses run, so that a later change can be told from it.
 */
export function groundOf(data: DatasetSummary, hypotheses: number, kinds: ReadonlySet<string>, locale: "ar" | "en", /** Of the intervals, in percent. */ levels: number[] = [95]): string[] {
  const L = (en: string, ar: string) => (locale === "ar" ? ar : en);
  const comma = L(", ", "، ");
  const { joined, excluded } = data;
  const n = locale === "ar" ? 1 : 0;
  const design = data.design ?? undefined;
  const unsuited = ([...kinds] as AnalysisKind[]).filter((kind) => fitOf(data, design, { kind }) === "unfit");
  const whoCounts = () => {
    if (joined)
      return L(
        `Who is counted: each row is one unit of ${quoted(joined.unit, locale)} with the answers of two people about it. Units: ${data.rows}.`,
        `من يُحسب: كل صف هو وحدة واحدة من ${quoted(joined.unit, locale)} ومعها إجابتا شخصين عنها. عدد الوحدات: ${data.rows}.`,
      );
    if (sharedRows(data)) return `${L(`Who is counted: each row of the file is one set of answers. Rows: ${data.rows}.`, `من يُحسب: كل صف في الملف مجموعة إجابات واحدة. عدد الصفوف: ${data.rows}.`)} ${sayDesign(design, false)![n]}`;
    if (kinds.has("nested")) return L(`Who is counted: each row of the file is one person, inside a place. Rows: ${data.rows}.`, `من يُحسب: كل صف في الملف شخص واحد داخل مكان. عدد الصفوف: ${data.rows}.`);
    const apart = L(`Who is counted: each row of the file is one person or one case, separate from the other rows. Rows: ${data.rows}.`, `من يُحسب: كل صف في الملف شخص واحد أو حالة واحدة، مستقلة عن باقي الصفوف. عدد الصفوف: ${data.rows}.`);
    // Without an answer the plan must not read as if somebody had confirmed it.
    return design ? apart : `${apart} ${L("Nobody has said yet how the answers were collected.", "ولم يُذكر بعد كيف جُمعت الإجابات.")}`;
  };
  const out = [
    ...(excluded?.answers ?? []).map((a) => `${whoIsOut(quoted(a.column, locale), a, locale)} (${a.count})`),
    ...(excluded?.rows.length ? [L(`rows chosen one by one (${excluded.rows.length})`, `صفوف محددة بأرقامها (${excluded.rows.length})`)] : []),
  ];
  return [
    L("Decided with this plan, before its analyses ran:", "قرارات اتُّخذت مع هذه الخطة، قبل تشغيل تحليلاتها:"),
    whoCounts(),
    ...(unsuited.length > 0
      ? [
          L(
            `Analyses whose tests do not suit such rows, so that their results will not count for or against a hypothesis: ${unsuited.map((k) => quoted(analysisName(k)[0], locale)).join(comma)}.`,
            `تحليلات لا تناسب اختباراتها هذه الصفوف، لذلك لن تُحسب نتائجها مع أي فرضية أو ضدها: ${unsuited.map((k) => quoted(analysisName(k)[1], locale)).join(comma)}.`,
          ),
        ]
      : []),
    excluded && excluded.total > 0
      ? L(`Left out of every analysis: ${excluded.total}. They are: ${out.join(comma)}.`, `المستبعدون من كل التحليلات: ${excluded.total}، وهم: ${out.join(comma)}.`)
      : L("Nobody is left out of the analyses.", "لا أحد مستبعد من التحليلات."),
    L("Empty answers: whoever left one is not counted in an analysis that needs it.", "الإجابات الفارغة: من ترك إجابة لا يُحسب في التحليل الذي يحتاجها.") +
      (kinds.has("missing_answers") ? L(" One analysis of this plan estimates them instead.", " ويقدّرها تحليل واحد في هذه الخطة بدلًا من ذلك.") : ""),
    L(`Level of significance: 0.05, with ${levels.map((l) => `${l}%`).join(" and ")} intervals.`, `مستوى الدلالة: \u200e0.05\u200e، مع فترات ثقة ${levels.map((l) => `${l}%`).join(" و")}.`),
    L("Several tests: inside one analysis, the p-values of several pairs of groups or several correlations are corrected for their number.", "الاختبارات المتعددة: داخل التحليل الواحد تُصحح القيم الاحتمالية لعدة أزواج من المجموعات أو عدة ارتباطات حسب عددها.") +
      (hypotheses > 1 ? L(` There is no correction for the number of hypotheses, which is ${hypotheses}.`, ` ولا يوجد تصحيح حسب عدد الفرضيات، وعددها ${hypotheses}.`) : ""),
  ].map((line, i) => (i === 0 ? line : `   ${line}`));
}
