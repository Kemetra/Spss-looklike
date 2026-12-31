/** A result that is about one group of the people alone, and what such a result cannot say. */
import type { AnalysisKind, DataAnalysisResult } from "../types/dataAnalysis";

type Pair = readonly [en: string, ar: string];
type Ltr = (s: string) => string;

/** Which question about the groups together an analysis leaves open, and what answers it. */
const TOGETHER: { kinds: AnalysisKind[]; says: (ltr: Ltr) => Pair }[] = [
  {
    kinds: ["correlation", "partial", "regression", "blocks", "mediation", "moderation", "importance", "turning", "missing_answers"],
    says: () => ["Moderation tests whether a relationship differs between groups.", "واختبار اختلاف العلاقة بين المجموعات يكون بتحليل التعديل (Moderation)."],
  },
  {
    kinds: ["compare_groups", "factorial", "manova"],
    says: () => ["A two-way analysis of variance tests whether a difference is itself different from group to group.", "واختبار اختلاف الفرق نفسه من مجموعة إلى أخرى يكون بتحليل التباين الثنائي."],
  },
  {
    kinds: ["repeated", "mixed_design", "growth"],
    says: () => ["A mixed design tests whether one group changed more than another.", "واختبار ما إذا كانت مجموعة تغيرت أكثر من أخرى يكون بالتصميم المختلط."],
  },
  {
    kinds: ["descriptives", "item_table", "known_number", "outcomes"],
    says: () => ["A comparison of the groups in one analysis tests whether their averages differ.", "واختبار اختلاف المتوسطات يكون بمقارنة المجموعات في تحليل واحد."],
  },
  {
    kinds: ["pls"],
    says: (ltr) => [
      "The comparison of two groups inside the PLS-SEM model tests whether the paths differ.",
      `واختبار اختلاف المسارات يكون بمقارنة المجموعتين داخل نموذج ${ltr("PLS-SEM")}.`,
    ],
  },
  {
    kinds: ["sem", "fairness"],
    says: (ltr) => [
      "Measurement invariance tests whether the items mean the same in the groups, and the comparison of the groups inside the CB-SEM model tests whether a relationship differs.",
      `واختبار ما إذا كانت الفقرات تعني الشيء نفسه في المجموعات يكون بتكافؤ القياس (${ltr("Measurement invariance")})، واختبار اختلاف العلاقة يكون بمقارنة المجموعات داخل نموذج ${ltr("CB-SEM")}.`,
    ],
  },
];
const ANY: Pair = ["Only a test with all the groups in one analysis can show that.", "ولا يُظهر ذلك إلا اختبار فيه كل المجموعات في تحليل واحد."];

/** What stands behind the title. */
export const apartName = ({ only }: DataAnalysisResult) => (only ? ` (${only.column}: ${only.text})` : "");

/** Everybody whose answers the study has: a result of one group knows the rows of the others. */
export const peopleOfStudy = ({ rowsTotal, only, leftOut }: DataAnalysisResult) => rowsTotal + (only ? (leftOut?.length ?? 0) : 0);

/** It stays with the result in everything that is handed in. */
export function apartLimit({ only, analysis }: DataAnalysisResult, ltr: Ltr): Pair | null {
  if (!only) return null;
  const [en, ar] = TOGETHER.find((t) => t.kinds.includes(analysis))?.says(ltr) ?? ANY;
  const count = only.groups > 1;
  return [
    `This result is about “${only.text}” in “${only.column}” alone${count ? `, one of ${only.groups} groups for which the same analysis was asked, each apart` : ""}. A clear result in one group and none in another does not show that the groups differ. ${en}`,
    `هذه النتيجة عن «${only.text}» في «${only.column}» وحدها${count ? `، وقد طُلب التحليل نفسه لكل مجموعة على حدة، وعدد المجموعات ${ltr(String(only.groups))}` : ""}. ووضوح النتيجة في مجموعة وعدم وضوحها في أخرى لا يعني أن المجموعتين مختلفتان. ${ar}`,
  ];
}
