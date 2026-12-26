/**
 * Answers such as 1 to 5 in a model of axes. The app takes them for numbers with equal steps, as AMOS does; it has no
 * method for ordered answers. The reader has to know that, and more so when an item has fewer than five answers
 * (docs/plans/2026-12-26-ordered-answers.md shows on made-up data what it does to the loadings and to the fit).
 */
import type { DataAnalysisResult } from "../types/dataAnalysis";

type Pair = readonly [en: string, ar: string];
const ENOUGH_ANSWERS = 5;

const fewest = ({ notes }: DataAnalysisResult) => Number(notes.find((n) => n.code === "answers_as_numbers")?.detail.key ?? 0);

/** For the method, under every model of axes with such items. */
export const answersAsNumbers = (result: DataAnalysisResult, ltr: (s: string) => string): Pair | null =>
  fewest(result) > 0
    ? [
        "The answers to the items are taken as numbers with equal steps between them, as AMOS does, and not as ordered answers (WLSMV).",
        `تُؤخذ إجابات الفقرات كأرقام المسافات بينها متساوية، كما في ${ltr("AMOS")}، وليس كإجابات مرتبة (${ltr("WLSMV")}).`,
      ]
    : null;

export function tooFewAnswers(result: DataAnalysisResult, ltr: (s: string) => string): Pair | null {
  const answers = fewest(result);
  if (answers === 0 || answers >= ENOUGH_ANSWERS) return null;
  return [
    `One item or more has only ${answers} different answers. With fewer than five, taking the answers as numbers makes the loadings too low, and the test of fit is less sure. A method for ordered answers, such as WLSMV, suits such items better. This app does not have it; lavaan (in R) and Mplus do.`,
    `توجد فقرة أو أكثر عدد إجاباتها المختلفة ${ltr(String(answers))} فقط. ومع أقل من خمس إجابات، فإن أخذ الإجابات كأرقام يجعل التشبعات أقل من حقيقتها، ويقلل الثقة في اختبار المطابقة. والأنسب لهذه الفقرات طريقة للإجابات المرتبة مثل ${ltr("WLSMV")}. وهي غير موجودة في هذا التطبيق، لكنها متاحة في ${ltr("lavaan")} (داخل ${ltr("R")}) و${ltr("Mplus")}.`,
  ];
}
