import { describe, expect, it } from "vitest";
import { reasonOf } from "../i18n/thesisWording";
import type { Look } from "../look";
import type { DataAnalysisResult, PlanLine } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import { NEW_CHAPTER, type Chapter } from "./chapter";
import { buildChapter } from "./chapterReport";
import { findingsOf } from "./findings";
import { placesOf } from "./numberPlaces";
import type { AnalysisItem } from "./outputs";
import sample from "./testData/sampleResults.json";
import { checkWording } from "./thesisWording";

type Locale = "ar" | "en";
const RESULTS = sample as unknown as Record<string, DataAnalysisResult>;
/** Invented names for the columns of the invented answers. */
const NAMES: Record<Locale, Record<string, string>> = {
  en: { "Mean ease": "Trust", "Mean interaction": "Workload", "Mean satisfaction": "Commitment" },
  ar: { "Mean ease": "الثقة", "Mean interaction": "عبء العمل", "Mean satisfaction": "الالتزام", Male: "ذكر", Female: "أنثى", Gender: "النوع", Age: "العمر", "Study year": "السنة الدراسية", First: "الأولى", Second: "الثانية", Third: "الثالثة" },
};
const resultOf = (id: string, locale: Locale, names = NAMES[locale]) =>
  JSON.parse(Object.entries(names).reduce((text, [from, to]) => text.split(JSON.stringify(from)).join(JSON.stringify(to)), JSON.stringify(RESULTS[id]))) as DataAnalysisResult;
const itemOf = (id: string, result: DataAnalysisResult, earlier?: DataAnalysisResult) =>
  ({ id, kind: "analysis", title: null, addedAt: "", aiDraft: null, made: null, result, ...(earlier && { earlier: [{ result: earlier, made: null, aiDraft: null, replacedAt: "" }] }) }) as AnalysisItem;
const linesOf = (locale: Locale, text: string): PlanLine[] =>
  [`# ${locale === "ar" ? "نتائج الدراسة" : "Results"}`, ...text.split(" // ")].map((t) => {
    const [, marks, said] = /^(#*)\s*(.*)$/.exec(t)!;
    return { text: said, level: marks.length || null, bold: false, table: false };
  });
function check(locale: Locale, items: AnalysisItem[], lines: PlanLine[], chapter: Chapter | null = null, stale: string[] = []) {
  const { fits, remarks } = checkWording(lines, chapter, items, new Set(stale), locale);
  return { fits, remarks: remarks.filter((r) => r.about.kind === "number") };
}
const saved = new Map<string, AnalysisItem[]>();
/** The same saved results for every sentence. */
function savedOf(ids: string, locale: Locale) {
  const key = `${locale} ${ids}`;
  if (!saved.has(key)) saved.set(key, ids.split(",").map((id) => itemOf(id, resultOf(id, locale))));
  return saved.get(key)!;
}
function read(ids: string, text: string) {
  const locale = /[\u0600-\u06ff]/.test(text) ? "ar" : "en";
  const { fits, remarks } = check(locale, savedOf(ids, locale), linesOf(locale, text));
  return { fits, remarks, states: remarks.map((r) => r.state) };
}

/** How many numbers fit, the results, and what the thesis says. " // " starts a new paragraph, and "## " a heading. */
const FITTING: [number, string, string][] = [
  [1, "regression", "Trust had a strong effect (B = 0.476, p < .001)."],
  [1, "manova", "The multivariate test was significant by study year, F(6, 232) = 2.39, p = .029."],
  ...["two_way,manova", "two_way,manova_two"].map((ids): [number, string, string] => [1, ids, "Study year had an effect on commitment, F(2, 114) = 6.06, p = .003."]),
  [1, "ancova,manova", "With trust held constant, commitment differed by study year, F(2, 116) = 5.38, p = .006."],
  [1, "anova,manova", "There were significant differences in commitment by study year, F = 6.96, p = .002."],
  [1, "anova,manova_two", "توجد فروق ذات دلالة إحصائية في الالتزام تعزى للسنة الدراسية، ف = 6.96."],
  [1, "manova", "The study years differed on trust, workload and commitment together, Pillai's V = .116, F(6, 232) = 2.39, p = .029."],
  [1, "manova", "Wilks' lambda showed that the study years differed on trust, workload and commitment, F(6, 230) = 2.43, p = .027."],
  [1, "manova", "Commitment differed by study year, F(2, 117) = 5.89, p = .011."],
  [1, "manova", "تختلف السنة الدراسية في الثقة وعبء العمل والالتزام معًا حسب أثر بيلاي (ف(6, 232) = 2.39)."],
  [1, "manova_two", "The interaction of gender and study year on trust, workload and commitment was not significant, F(6, 218) = 0.711, p = .641."],
  [1, "regression", "Trust had a strong effect on commitment, B = .48, p = .000."],
  [1, "regression", "Workload had no effect on commitment (B = 0.137, p = .126)."],
  [2, "regression", "Trust predicted commitment (B = 0.476), but workload did not (B = 0.137)."],
  [2, "regression", "The effect on commitment was B = 0.476 for trust and B = 0.137 for workload."],
  [2, "regression", "Trust (B = .476) and workload (B = .137) predicted commitment."],
  [1, "regression", "Trust predicted commitment after controlling for workload (B = .476)."],
  [1, "regression", "Trust was a stronger predictor of commitment than workload (B = .476)."],
  [2, "regression", "Unlike trust (B = .476), workload had no effect on commitment (B = .137)."],
  [1, "regression", "The model explained 27.1% of the variance in commitment, F(3, 116) = 14.36, p < .001."],
  [1, "regression", "فسر النموذج 27.1% من التباين في الالتزام."],
  [1, "regression", "أثرت الثقة في الالتزام (ب = 0.476، ت = 5.93، مستوى الدلالة 0.000)."],
  [2, "regression", "أثرت الثقة في الالتزام (ب = 0.476)، بينما لم يؤثر عبء العمل فيه (ب = 0.137)."],
  [1, "correlation", "Trust was related to commitment, r = 0.505."],
  [1, "correlation", "توجد علاقة موجبة بين الثقة والالتزام، حيث بلغ معامل الارتباط (0.505) عند مستوى دلالة (0.01)."],
  [1, "correlation", "Trust was related to commitment. The correlation was strong, r(118) = .505."],
  [1, "correlation", "## Trust and commitment // The correlation was strong, r(118) = .505."],
  [1, "correlation", "The correlation was strong, r(118) = .505."],
  [1, "correlation", "r = .505 between trust and commitment."],
  [1, "correlation", "بلغت قيمة ر 0.505 بين الثقة والالتزام."],
  [1, "correlation", "The mean of trust was 3.43 (SD = 0.86)."],
  [1, "correlation", "بلغ المتوسط الحسابي للثقة (3.43) بانحراف معياري (0.86)."],
  [2, "correlation", "The means of trust and commitment were 3.43 and 3.46, respectively."],
  [3, "welch", "Women (M = 3.44, SD = 0.84) and men (M = 3.48, SD = 0.87) did not differ in commitment, t(111.71) = -0.21, p = .831."],
  [2, "welch", "Women scored lower (M = 3.44) in commitment than men (M = 3.48)."],
  [2, "welch", "بلغ متوسط الالتزام لدى الإناث (3.44) ولدى الذكور (3.48)، ولم توجد فروق بينهما، ت(111.71) = 0.21."],
  [1, "anova", "Commitment differed by study year, F(2, 76.77) = 6.96, p = .002."],
  [1, "anova", "Levene's test showed equal variances, F(2, 117) = 1.91, p = .15."],
  [1, "pls", "Ease had an effect on interaction (β = .255, p = .003)."],
  [1, "reliability", "Cronbach's alpha for Interaction was .754."],
  [1, "reliability", "بلغ معامل ألفا كرونباخ لمقياس Interaction (0.754)."],
  [1, "regression", "The regression showed that trust significantly predicted commitment (B = 0.476, β = 0.480, t = 5.933, p < .001), which supports the first hypothesis."],
  [1, "regression", "As can be seen in Table 4, trust had a positive and significant effect on commitment (B = .476)."],
  [1, "regression", "يتضح من الجدول السابق وجود أثر إيجابي ذي دلالة إحصائية للثقة في الالتزام، حيث بلغت قيمة ت (5.933) وهي دالة عند مستوى (0.01)."],
  [2, "regression", "بلغ معامل التحديد (0.271)، أي أن النموذج يفسر 27.1% من التباين في الالتزام."],
  [1, "regression", "تفسر المتغيرات المستقلة مجتمعة ما نسبته 27.1% من التباين في الالتزام."],
  [1, "correlation", "توجد علاقة ارتباطية موجبة دالة إحصائيًا عند مستوى دلالة (0.05) بين الثقة والالتزام لدى معلمي المدارس، إذ بلغ معامل ارتباط بيرسون (0.505)."],
  [2, "correlation,correlations", "Trust was related to commitment (r = .505). Trust and commitment were strongly related, r = .505."],
  [1, "correlation", "Trust and commitment were significantly and positively correlated, r(118) = .51, p < .001, 95% CI [.36, .63]."],
  [1, "correlation", "The correlation between trust and commitment was .505."],
  [1, "welch", "There was no significant difference between women and men in commitment, t(111.71) = -0.21, p = .83."],
  [1, "welch", "لا توجد فروق ذات دلالة إحصائية في الالتزام تعزى لمتغير النوع، حيث بلغت قيمة ت (0.21) ومستوى الدلالة (0.831)."],
  [1, "welch", "Commitment did not differ by gender, t(111.71) = .21, p > .05."],
  [1, "anova", "توجد فروق ذات دلالة إحصائية في الالتزام تعزى للسنة الدراسية، ف = 6.96، القيمة الاحتمالية = 0.002."],
  [1, "reliability", "The scale of interaction was reliable (α = .75)."],
  [1, "reliability", "The internal consistency of the interaction scale was good, Cronbach's α = .754."],
  [1, "reliability", "All reliabilities were above .70, and alpha of interaction was .754."],
  [1, "mediation", "The indirect effect of trust on commitment through workload was B = 0.025."],
  [1, "mediation", "The direct effect of trust on commitment was significant (B = 0.475, p < .001)."],
  [1, "sem", "Ease had a direct effect on satisfaction (β = .580, p < .001)."],
  [1, "partial", "Trust was related to commitment when workload was controlled for, r(117) = .482."],
  [1, "reliability", "Cronbach's alpha of interaction = .754."],
  [1, "reliability", "Interaction had good reliability (Cronbach's alpha = .754)."],
  [1, "reliability", "بلغ معامل الثبات لمقياس interaction (0.754)."],
  [1, "correlation", "معامل الارتباط (ر) بين الثقة والالتزام = 0.505."],
  [1, "correlation", "The correlation coefficient (r) = .505 between trust and commitment."],
  [1, "regression", "كانت قيمة بيتا للثقة (0.480) في نموذج الالتزام."],
  [1, "regression", "Trust predicted commitment (beta = .480, p < .001)."],
  [1, "correlations", "Trust and commitment were related (ρ = .453)."],
  [1, "correlation", "The mean of trust = 3.43."],
  [1, "correlation", "Trust correlated with commitment: r(118) = .505, p < .001."],
  [1, "correlation", "Trust correlated with commitment; the correlation was r(118) = .505, p < .001."],
  [1, "correlation", "Trust correlated with commitment - r(118) = .505, p < .001."],
  [1, "correlation", "Trust correlated with commitment [r(118) = .505, p < .001]."],
  [2, "correlation", "Trust (M = 3.43, SD = .86) correlated with commitment (M = 3.46, SD = .85)."],
  [1, "regression", "Trust was the only predictor of commitment, B = .476, whereas the others were not significant."],
  [2, "regression", "Of the two predictors, trust (B = .476, p < .001) mattered more than workload (B = .137, p = .126)."],
  [1, "regression", "Commitment rose by 0.476 for each point of trust (B = .476)."],
  [1, "regression", "H1 stated that trust predicts commitment, and the result supports it (B = .476, p < .001)."],
  [1, "correlation", "تبين وجود ارتباط طردي متوسط بين الثقة والالتزام (ر = 0.51، الدلالة = 0.000)."],
  [2, "welch", "بلغ متوسط الإناث في الالتزام (3.44) بينما بلغ متوسط الذكور (3.48)."],
  [1, "anova", "بلغ متوسط الالتزام لدى طلاب السنة «الثالثة» (3.82)."],
  [1, "regression", "Of the three predictors only trust made a significant contribution to commitment (β = .480, t = 5.93, p < .001)."],
  [2, "regression", "A one-point rise in trust went with a rise of B = 0.48 in commitment, while a one-point rise in workload went with B = 0.14."],
  [1, "regression", "The regression model was significant, F(3, 116) = 14.36, p < .001, with an R² of .271."],
  [1, "regression", "Commitment = 1.32 + 0.476 trust. The slope of trust was B = 0.476."],
  [1, "regression", "Holding workload and gender constant, trust still predicted commitment (B = 0.476, SE = 0.08, p < .001)."],
  [2, "regression", "H1 was supported: trust had a positive effect on commitment, β = .480, p < .001. H2 was not supported: workload had no effect, β = .125, p = .126."],
  [1, "regression", "Contrary to expectations, workload did not predict commitment, B = 0.137, 95% CI [-0.04, 0.31], p = .126."],
  [2, "regression", "Trust, which had the largest coefficient (B = 0.476), predicted commitment, but the coefficient of workload (B = 0.137) was small."],
  [2, "regression", "While workload was unrelated to commitment (p = .126), trust was a strong predictor (p < .001)."],
  [2, "regression", "كانت الثقة أقوى المتغيرات تأثيرًا في الالتزام (بيتا = 0.480، ت = 5.93، ودلالة إحصائية 0.000)، ثم عبء العمل (بيتا = 0.125، ت = 1.54) وهو غير دال."],
  [1, "regression", "لم يكن لعبء العمل تأثير دال إحصائيًا في الالتزام، إذ بلغت قيمة ت 1.54 عند مستوى دلالة 0.126، وهي أكبر من 0.05."],
  [2, "regression", "يفسر النموذج ما نسبته 27.1% من التباين في الالتزام، وكانت قيمة ف (14.36) دالة إحصائيًا."],
  [2, "regression", "بلغت قيمة معامل الانحدار للثقة ب = 0.476، ولعبء العمل ب = 0.137."],
  [1, "regression", "كلما زادت الثقة درجة واحدة زاد الالتزام بمقدار 0.476، بينما لا يزيد مع عبء العمل إلا بمقدار 0.137 وهو غير دال (ت = 1.54)."],
  [3, "correlations", "Commitment correlated with trust (r = .453, p < .001) but not with workload (r = .232, p = .054) or age (r = .024)."],
  [2, "correlations", "Trust correlated with commitment, r = .45, and workload correlated with commitment, r = .23."],
  [3, "correlations", "Age was not related to any of the scales (trust: r = .084; workload: r = -.067; commitment: r = .024)."],
  [1, "correlations", "Participants had a mean age of 21.26 years (SD = 1.75)."],
  [2, "correlations", "ارتبط الالتزام بالثقة (ر = 0.453) أكثر من ارتباطه بعبء العمل (ر = 0.232)."],
  [2, "correlations", "لم توجد علاقة بين العمر والالتزام (ر = 0.024)، ولا بين العمر والثقة (ر = 0.084)."],
  [2, "correlation", "Mean trust was 3.43 (SD = 0.86) and mean commitment was 3.46 (SD = 0.85)."],
  [2, "correlation", "Commitment had the higher average (M = 3.46), and trust the lower one (M = 3.43)."],
  [2, "correlation", "جاء متوسط الثقة 3.43 وانحرافها المعياري 0.86، وجاء متوسط الالتزام 3.46 وانحرافه المعياري 0.85."],
  [1, "anova", "The first year had a mean of 3.24, the second year 3.32 and the third year 3.82."],
  [3, "anova", "اختلف الالتزام باختلاف السنة الدراسية (ف = 6.96، د.ح = 2، 76.77)، وكان متوسط السنة الثالثة 3.82 أعلى من متوسط السنة الأولى 3.24."],
  [1, "two_way", "There was no interaction between study year and gender (F(2, 114) = 0.44, p = .643)."],
  [1, "two_way", "The effect of gender was not significant, F(1, 114) = 0.04, p = .841."],
  [1, "two_way", "لم يوجد تفاعل بين السنة الدراسية والنوع في الالتزام (ف = 0.44، الدلالة = 0.643)."],
  [1, "mediation", "Workload did not mediate the relationship between trust and commitment, indirect effect B = 0.025, 95% CI [-0.005, 0.073]."],
  [2, "mediation", "Trust predicted workload (B = 0.182, p = .027), but workload did not predict commitment (B = 0.137, p = .123)."],
  [1, "moderation", "Workload did not moderate the effect of trust on commitment (B = -0.011, p = .915)."],
  [1, "repeated", "Trust, workload and commitment did not differ, F(1.90, 225.74) = 0.08, p = .919."],
  [3, "paired", "Trust (M = 3.43) and workload (M = 3.43) were rated alike, t(119) = 0.03, p = .975."],
  [1, "kruskal", "A Kruskal-Wallis test showed that commitment differed by study year, H(2) = 11.01, p = .004."],
  [1, "mann_whitney", "Women and men did not differ in commitment (U = 1739.5, p = .826)."],
  [2, "welch", "Commitment was much the same for women (M = 3.44) and men (M = 3.48)."],
  [1, "welch", "Commitment did not depend on gender: t(111.71) = -0.21, p = .831, d = -0.04."],
  [1, "correlations", "The correlation between workload and age was -.067."],
  [1, "correlations", "The correlation between workload and age was –.067."],
  [1, "correlations", "بلغ معامل الارتباط بين عبء العمل والعمر -0.067."],
  [1, "correlations", "لا توجد علاقة بين عبء العمل والعمر (ر = 0.067-)."],
  [1, "regression", "Beyond trust, workload added little to the prediction of commitment (B = .137, p = .126)."],
  [1, "regression", "Given trust, workload had no effect on commitment (B = .137, p = .126)."],
  [2, "welch", "The score of women on commitment was close to that of men (M = 3.44 and M = 3.48)."],
  [2, "regression", "The effect of workload on commitment was weak and that of trust was strong (B = 0.137 and B = 0.476)."],
  [1, "mediation", "Workload was not related to commitment when trust was controlled for (B = 0.137, p = .123)."],
  [2, "anova", "Levene's test was not significant, F(2, 117) = 1.91, p = .153, and commitment differed by study year, F(2, 117) = 5.89, p = .004."],
  [1, "regression", "Trust predicted commitment (B = 0.476, Sig. = 0.000)."],
  [1, "correlation", "The results support the first hypothesis: trust was related to commitment (r = .505)."],
  [1, "correlation", "There was support for H1, as trust and commitment were related (r = .505, p < .001)."],
  [1, "partial", "After controlling for workload, trust was still related to commitment (r = .482)."],
  [1, "correlations", "العلاقة بين الثقة والالتزام: ر = 0.453- وهي علاقة متوسطة."],
  [1, "correlations", "Trust had the highest correlation with commitment —.453— of all scales."],
  [1, "correlations", "The correlation between trust and commitment – .453 – was moderate."],
  [1, "correlations", "لا يرتبط العمر بعبء العمل (ر = 0.067 -)."],
  [1, "correlations", "لا يرتبط العمر بعبء العمل (ر = 0.067–)."],
  [1, "correlations", "The correlation between workload and age was minus .067."],
  [1, "correlations", "بلغ معامل الارتباط بين العمر وعبء العمل سالب 0.067."],
  [1, "regression", "Trust predicted commitment (B = .476, p-value: .000)."],
  [1, "regression", "Workload did not predict commitment (B = .137, Sig. (2-tailed) = .126)."],
  [2, "welch", "With a mean of 3.48, men did not score higher on commitment than women with a mean of 3.44."],
  [1, "correlations", "The correlation between commitment and the remaining variables was low except for trust (r = .453)."],
  [1, "correlations", "There is a moderate relation between trust and the commitment of the employees (r = .453)."],
  [1, "correlations", "توجد علاقة بين الثقة ومستوى التزام العاملين (ر = 0.453)."],
  [1, "regression", "Trust remained significant after controlling for workload, with a coefficient of B = .476 (p < .001)."],
  [1, "welch", "Commitment was compared by gender. For women it was 0.03 lower than for men (M = 3.44)."],
];
/** How many places are marked: the number is in the results, but for another variable, or the test of these variables gives another one. */
const MARKED: [number, string, string][] = [
  [1, "two_way,manova", "Study year had an effect on commitment, F(2, 114) = 6.60, p = .003."],
  [1, "regression", "Workload had a strong effect on commitment (B = 0.476, p < .001)."],
  [1, "regression", "كان لعبء العمل أثر قوي في الالتزام (ب = 0.476)."],
  [1, "regression", "Workload had a strong effect (B = 0.476, p < .001)."],
  [1, "regression", "Trust had a strong effect on commitment, B = .48, p = .126."],
  [2, "regression", "Trust predicted commitment (B = 0.137), but workload did not (B = 0.476)."],
  [2, "regression", "The effect on commitment was B = 0.137 for trust and B = 0.476 for workload."],
  [2, "regression", "أثرت الثقة في الالتزام (ب = 0.137)، بينما لم يؤثر عبء العمل فيه (ب = 0.476)."],
  [1, "regression", "أما عبء العمل، فقد أثر في الالتزام (ب = 0.476)."],
  [1, "correlation", "Trust was related to commitment, r = -.505."],
  [1, "correlation", "Trust was related to commitment, r = .505, p = .271."],
  [1, "correlations,correlation", "Workload was related to age, r = .505."],
  [1, "correlation", "The mean of trust was 3.46."],
  [1, "correlation", "بلغ المتوسط الحسابي للثقة (3.46)."],
  [1, "correlation", "بلغ المتوسط الحسابي للثقة (3.43) بانحراف معياري (0.85)."],
  [2, "correlation", "The means of trust and commitment were 3.46 and 3.43, respectively."],
  [1, "welch", "بلغ متوسط الالتزام لدى الإناث (3.48) ولدى الذكور (3.44)."],
  [1, "regression", "The regression showed that workload significantly predicted commitment (B = 0.476, β = 0.480, t = 5.933, p < .001), which supports the first hypothesis."],
  [1, "regression", "Workload significantly predicted commitment (β = 0.480)."],
  [1, "regression", "Workload significantly predicted commitment (t = 5.93)."],
  [1, "regression", "يتضح من الجدول السابق وجود أثر إيجابي ذي دلالة إحصائية لعبء العمل في الالتزام، حيث بلغت قيمة ت (5.933) وهي دالة عند مستوى (0.01)."],
  [1, "sem", "Interaction had a direct effect on satisfaction (β = .580, p < .001)."],
  [1, "pls", "Ease had an effect on interaction (β = .474)."],
  [1, "regression", "كانت قيمة بيتا لعبء العمل (0.480) في نموذج الالتزام."],
  [2, "correlation", "Trust (M = 3.46, SD = .85) correlated with commitment (M = 3.43, SD = .86)."],
  [1, "correlation", "تبين وجود ارتباط بين الثقة والالتزام (ر = 0.51، القيمة الاحتمالية = 0.27)."],
  [2, "welch", "بلغ متوسط الإناث في الالتزام (3.48) بينما بلغ متوسط الذكور (3.44)."],
  [1, "regression", "Of the three predictors only workload made a significant contribution to commitment (β = .480, t = 5.93, p < .001)."],
  [1, "regression", "The strongest predictor was workload (β = .480)."],
  [2, "regression", "The strongest predictor was workload (β = .480), followed by trust (β = .125)."],
  [1, "regression", "كان عبء العمل أقوى المتغيرات تأثيرًا في الالتزام (بيتا = 0.480، ت = 5.93)."],
  [1, "regression", "لم تؤثر الثقة في الالتزام (ب = 0.137)."],
  [1, "correlations", "Commitment correlated with workload (r = .453)."],
  [1, "correlations", "Age was related to commitment, r = .453."],
  [1, "correlations", "لم توجد علاقة بين العمر والالتزام (ر = 0.084)."],
  [1, "correlations", "ارتبط العمر بالالتزام (ر = 0.453)."],
  [1, "correlation", "The correlation between trust and commitment was -.505."],
  [1, "regression", "أثر عبء العمل في الالتزام (ب = 0.137، الدلالة = 0.000)."],
  [1, "regression", "أثر عبء العمل في الالتزام (ب = 0.137) عند مستوى المعنوية (0.000)."],
  [1, "regression", "أثر عبء العمل في الالتزام (ب = 0.137) بدلالة إحصائية 0.000."],
  [1, "regression", "أثر عبء العمل في الالتزام (ب = 0.137، الاحتمال = 0.000)."],
  [1, "regression", "Workload predicted commitment (B = 0.137, Sig. = 0.000)."],
  [1, "regression", "Workload predicted commitment, B = .137, with p < .001."],
  [1, "regression", "عبء العمل يؤثر في الالتزام تأثيرًا دالًا (ب = 0.137، بدلالة 0.001)."],
  [1, "regression", "Trust was related to commitment. Workload had a strong effect on commitment (B = .476)."],
  [1, "regression", "أثرت الثقة في الالتزام. كما أثر عبء العمل في الالتزام (ب = 0.476)."],
  [1, "regression", "Trust was tested first. The coefficient for workload was large (B = .476)."],
  [1, "regression", "## Trust and commitment // Workload was a strong predictor of commitment (B = .476)."],
  [1, "correlations", "Trust correlated with commitment. Workload correlated with commitment as well (r = .453)."],
  [1, "correlations", "ارتبطت الثقة بالالتزام. وارتبط عبء العمل بالالتزام أيضًا (ر = 0.453)."],
  [1, "regression", "Workload was significant (B = .137, p < .001)."],
  [1, "regression", "Trust predicted commitment. Workload had a significant positive effect on commitment, B = .476, t(116) = 5.93, p < .001."],
  [1, "regression", "تنبأت الثقة بالالتزام. وكان لعبء العمل أثر دال في الالتزام (ب = 0.476، ت = 5.933)."],
];
/** It stays open whose number it is, or the results do not know a name of the sentence. */
const OPEN: [string, string][] = [
  ["regression", "Workload had an effect on commitment (p = .003)."],
  ["regression", "Workload had an effect on commitment (p < .05)."],
  ["regression", "Trust predicted motivation (B = .476)."],
  ["regression", "Trust (B = .476) predicted motivation."],
  ["regression", "Trust explained 27.1% of the variance in commitment."],
  ["correlation", "Trust was related to motivation, r = 0.505."],
  ["correlation", "Motivation was related to trust and commitment, r = 0.505."],
  ["correlation", "Trust was related to commitment and motivation, r = .505."],
  ["correlation", "ارتبطت الثقة بالدافعية، ر = 0.505."],
  ["correlation", "Trust and motivation were studied. The correlation was strong, r = .505."],
  ["correlation", "Workload was related to commitment, r = .505."],
  ["anova", "Commitment differed by study year, F(2, 117) = 1.91, p = .15."],
  ["anova", "Levene's test showed equal variances, F(2, 117) = 5.89."],
  ["reliability", "Cronbach's alpha for the motivation scale was .754."],
  ["regression", "تفسر الثقة ما نسبته 27.1% من التباين في الالتزام."],
  ["regression", "Together, the factors explained 27.1% of the variance in motivation."],
  ["correlation", "There was a significant relationship between trust and job stress (r = .505, p < .001)."],
  ["correlation", "توجد علاقة دالة إحصائيًا بين الثقة والضغوط المهنية (ر = 0.505)."],
  ["correlation", "توجد علاقة دالة إحصائيًا بين القلق والالتزام (ر = 0.505)."],
  ["correlation", "توجد علاقة دالة إحصائيًا بين التمكين والعدالة (ر = 0.505)."],
  ["correlation", "Leadership was related to achievement (r = .505)."],
  ["correlation", "Trust predicted commitment and performance (r = .505)."],
  ["correlation", "The correlation between trust and motivation was .505."],
  ["welch", "There was no significant difference between women and men in motivation, t(111) = -0.21, p = .83."],
  ["anova", "توجد فروق ذات دلالة إحصائية في الالتزام تعزى للخبرة، ف = 6.96، القيمة الاحتمالية = 0.002."],
  ["reliability", "The internal consistency of the trust scale was good, Cronbach's α = .754."],
  ["reliability", "Cronbach's alpha was .754 for trust and .81 for commitment."],
  ["mediation", "The indirect effect of trust on commitment through workload was B = 0.475."],
  ["mediation", "The total effect of trust on commitment was significant (B = 0.475, p < .001)."],
  ["correlations", "Trust was related to workload (r = .60); trust was related to age (r = .60)."],
  ["regression", "Workload was linked to commitment (χ² = 5.3, p = .741)."],
  ["regression", "Trust predicted commitment in a simple regression (B = .500)."],
  ["correlation", "As trust fell, motivation rose (r = .505)."],
  ["regression", "ساهم عبء العمل والدافعية في الالتزام (ب = 0.476)."],
  ["regression", "Gender predicted commitment (B = 0.476)."],
  ["anova", "First-year students had the highest mean (M = 3.82)."],
  ["anova", "بلغ متوسط السنة الثالثة 3.24 ومتوسط السنة الأولى 3.82."],
  ["two_way", "Gender had a main effect on commitment, F(2, 114) = 6.06, p = .003."],
  ["two_way", "The interaction of study year and gender was significant, F(2, 114) = 6.06, p = .003."],
  ["mediation", "Workload predicted commitment (B = 0.475, p < .001)."],
  ["mediation", "The indirect effect was significant (B = 0.475)."],
  ["paired", "Trust and commitment differed, t(119) = 0.03, p = .975."],
  ["welch", "Commitment differed by study year, t(111.71) = -0.21, p = .831."],
  ["pls", "Interaction had an effect on ease (β = .255)."],
  ["regression", "Workload, and not trust, predicted commitment (B = .476)."],
  ["welch", "Commitment did not differ between public and private schools, t(118) = -0.21, p = .831."],
  ["welch", "Teachers and managers did not differ in commitment, t(118) = -0.21, p = .831."],
  ["anova", "Commitment differed between small, medium and large companies, F(2, 117) = 5.89, p = .004."],
  ["welch", "لا توجد فروق في الالتزام بين المعلمين والمديرين، حيث بلغت قيمة ت (0.213)."],
  ["welch", "لا توجد فروق في الالتزام بين المدارس الحكومية والأهلية، ت = 0.213."],
  ["correlation", "## Motivation and performance // The correlation was strong, r(118) = .505."],
  ["correlation", "Trust was related to commitment. // Motivation was studied next. // The correlation was strong, r = .505."],
  ["correlation", "ارتبطت الثقة بالالتزام. // ثم درسنا الدافعية. // وكان الارتباط قويًا، ر = 0.505."],
  ["correlation", "Support was related to commitment (r = .505)."],
  ["correlation", "Customer trust was related to control (r = .505)."],
  ["correlation", "توجد علاقة بين الثقة والالتزام (ر = 0.505-)."],
  ["correlation", "Structural support was related to commitment (r = .505)."],
  ["correlation", "Principal trust was related to commitment (r = .505)."],
  ["correlation", "توجد علاقة بين الثقة النفسية والالتزام (ر = 0.505)."],
  ["correlation", "توجد علاقة بين الثقة والالتزام الزوجي (ر = 0.505)."],
  ["welch", "Commitment did not differ between new and old members, t(118) = -0.21, p = .831."],
  ["welch", "Commitment did not differ before and after the change, t(118) = -0.21, p = .831."],
  ["anova", "Commitment differed between small, medium and large groups, F(2, 117) = 5.89, p = .004."],
  ["anova", "Commitment differed between the three classes, F(2, 117) = 5.89, p = .004."],
  ["welch", "لا توجد فروق في الالتزام بين القياسين القبلي والبعدي (ت = 0.21)."],
  ["welch", "With a mean of 3.44, men did not score higher on commitment than women with a mean of 3.48."],
  ["regression", "Trust was tested first. Workload then turned out to be the better predictor of commitment (B = .476)."],
  ["correlations", "Workload and age were related (r = .067)."],
  ["correlation", "توجد علاقة بين التوافق والالتزام (ر = 0.505)."],
  ["correlation", "There was a relation between relatedness and commitment (r = .505)."],
  ["correlation", "The correlation between rejection and commitment was r = .505."],
  ["correlation", "توجد علاقة بين الالتزام والاتجاه نحو المهنة (ر = 0.505)."],
  ["correlation", "Role commitment was related to trust (r = .505)."],
  ["correlation", "Commitment to change was related to trust (r = .505)."],
  ["correlation", "توجد علاقة بين الثقة والالتزام المعياري (ر = 0.505)."],
  ["correlation", "ارتبط عدم الالتزام بالثقة (ر = 0.505)."],
  ["correlation", "ارتبط الالتزام بالوقت بالثقة (ر = 0.505)."],
];

/** Right, but told in a way that leaves the app in doubt. It may say so, and must never call them wrong. */
const RIGHT_BUT_OPEN: [string, string][] = [
  ["regression", "In the model with trust and workload, workload did not predict commitment (B = .137, p = .126)."],
  ["regression", "Trust and workload were entered together; the latter was not significant (B = .137, p = .126)."],
  ["regression", "Together with trust, workload was entered in the model, but it did not predict commitment (B = .137, p = .126)."],
  ["regression", "Taking trust into account, workload did not predict commitment (B = .137, p = .126)."],
  ["regression", "إلى جانب الثقة لم يسهم عبء العمل في التنبؤ بالالتزام (ب = 0.137، الدلالة = 0.126)."],
  ["regression", "عند إدخال الثقة وعبء العمل معًا لم يكن أثر عبء العمل في الالتزام دالًا (ب = 0.137، الدلالة = 0.126)."],
  ["regression", "Workload mattered less than trust did (B = .476)."],
  ["correlations", "Trust was related to commitment, Pearson r(118) = .505, p < .001."],
  ["correlations", "ارتبطت الثقة بالالتزام وفق معامل بيرسون (ر = 0.505)."],
  ["moderation", "At high workload the slope of trust on commitment was B = 0.466."],
  ["regression", "Workload had a small coefficient (B = .137), although the overall model was significant (p < .001)."],
  ["regression", "Workload had a β of .125 in a significant model, F(3, 116) = 14.36, p < .001."],
  ["regression", "لم يكن لعبء العمل أثر دال في الالتزام (ب = 0.137)، وكان النموذج ككل دالًا (الدلالة = 0.000)."],
  ["regression", "كان معامل عبء العمل (ب = 0.137) ضعيفًا رغم معنوية معادلة الانحدار (الدلالة = 0.000)."],
  ["regression", "The coefficient of workload (B = .137) was insignificant at p < .05."],
  ["regression", "The coefficient of workload, B = .137, was non-significant at p = .05."],
  ["regression", "Workload (B = .137) lacked significance at p < .05."],
  ["regression", "معامل عبء العمل (ب = 0.137) غير دال عند p = 0.05."],
  ["regression", "Trust remained important. Its coefficient was three times that of workload (B = .476)."],
  ["regression", "Trust predicted commitment, and this did not change after workload was added (B = .476, p < .001)."],
  ["regression", "Trust was the first variable in the model. When workload entered in the second step, it kept its strong effect (B = .476)."],
  ["regression", "For trust the picture was clear. With workload in the equation the coefficient remained B = .476."],
  ["regression", "كانت الثقة أقوى المتغيرات. وبعد إضافة عبء العمل إلى النموذج ظل أثرها في الالتزام دالًا (ب = 0.476)."],
  ["regression", "كان للثقة أثر واضح. ولم يتغير هذا الأثر حين أضيف عبء العمل (ب = 0.476)."],
  ["correlations", "ارتبطت الثقة بالالتزام، وكان ارتباطها به أقوى من ارتباط عبء العمل به (ر = 0.453)."],
  ["correlations", "ارتبط الالتزام بالثقة أكثر مما ارتبط بعبء العمل (ر = 0.453 و ر = 0.232 على التوالي)."],
  ["correlations", "Trust and commitment were related (Pearson r(118) = .505, Spearman ρ(118) = .453)."],
  ["welch", "For commitment, the mean of the women lay 0.03 below that of the men, t(118) = -0.21, p = .831."],
  ["anova", "توجد فروق في الالتزام بين السنوات الدراسية الثلاث (ف = 5.889)."],
  ["regression", "The first hypothesis stated that trust predicts commitment. When controlling for workload, the hypothesis was supported (B = .476, p < .001)."],
  ["regression", "## Trust and commitment // Controlling for workload, the effect was positive and significant (B = .476, p < .001)."],
  ["regression", "Trust was a strong predictor of commitment. The coefficient was larger than the one for workload (B = .476)."],
  ["regression", "Trust was the stronger of the two predictors. The difference from workload was clear (β = .480 against β = .125)."],
  ["regression", "Among the predictors trust stands out. Next to workload, whose effect was weak, the coefficient is large (β = .480)."],
  ["regression", "Trust predicted commitment (B = .476, p < .001) better than workload, with a coefficient of β = .480."],
  ["regression", "Trust drives commitment. Workload did not explain the effect away (B = .476, p < .001)."],
  ["regression", "تؤثر الثقة في الالتزام أكثر من غيرها. ومقارنة بعبء العمل كان المعامل أعلى (ب = 0.476)."],
  ["regression", "تؤثر الثقة في الالتزام. وعند تثبيت عبء العمل كانت قيمة بيتا 0.480 وقيمة ت 5.933."],
  ["regression", "الثقة هي أقوى المتغيرات في التنبؤ بالالتزام. وهي أقوى من عبء العمل (بيتا = 0.480)."],
  ["regression", "تؤثر الثقة في الالتزام. ولم يغير عبء العمل من قيمة المعامل (ب = 0.476)."],
  ["regression", "كان للثقة الأثر الأكبر، إذ فاق معاملها معامل عبء العمل (ب = 0.476)."],
  ["welch", "Men were slightly more committed. Compared with women, the mean was a little higher (M = 3.48)."],
  ["regression", "The regression model that included workload (B = .137) was significant (p < .001)."],
  ["regression", "رفضنا الفرضية بأن لعبء العمل أثرًا في الالتزام (ب = 0.137) عند مستوى الدلالة p < 0.05."],
  ["regression", "توقعت الفرضية الثانية أثرًا لعبء العمل في الالتزام (ب = 0.137) بدلالة 0.05، وقد رُفضت."],
  ["mediation", "Trust affects commitment in total by B = 0.500. Workload takes little of it, so the direct effect is B = 0.475."],
  ["partial", "Trust and commitment were related. Workload did not account for that relation (r = .482)."],
  ["ancova", "The adjusted means of commitment differed by study year. Trust was used as a covariate, F(2, 116) = 5.38, p = .006."],
  ["ancova", "The years differed in commitment. Trust had been held constant, F(2, 116) = 5.38, p = .006."],
  ["regression", "The effect of trust on commitment was tested. Workload did not change the result (B = .476, p < .001)."],
  ["regression", "Trust predicted commitment. Workload was in the same model (B = .476, p < .001)."],
  ["regression", "تؤثر الثقة في الالتزام. ولم يؤثر عبء العمل في النتيجة (ب = 0.476، الدلالة = 0.000)."],
  ["regression", "تنبأت الثقة بالالتزام. وكان عبء العمل متغيرًا ضابطًا (ب = 0.476)."],
];
/** The results of a whole study, saved side by side. */
const STUDY = ["descriptives", "welch", "anova", "kruskal", "mann_whitney", "correlation", "correlations", "partial", "regression", "mediation", "moderation", "two_way", "ancova", "paired", "repeated", "before_after_groups", "steps"].join(",");

describe("a number and the variable it is said of", () => {
  it.each(FITTING)("fits %i: %s, %s", (fits, ids, text) => {
    expect(read(ids, text)).toMatchObject({ fits, states: [] });
  });
  it.each(MARKED)("marks %i: %s, %s", (count, ids, text) => {
    expect(read(ids, text)).toMatchObject({ fits: 0, states: Array(count).fill("differs") });
  });
  it.each(OPEN)("leaves open: %s, %s", (ids, text) => {
    expect(read(ids, text)).toMatchObject({ fits: 0, states: ["unknown"] });
  });
  it.each(RIGHT_BUT_OPEN)("never calls wrong what may be right: %s, %s", (ids, text) => {
    expect(read(ids, text).states).not.toContain("differs");
  });
  describe.each<[string, RegExp]>([["English", /^[^\u0600-\u06ff]*$/], ["Arabic", /[\u0600-\u06ff]/]])("with the results of a whole study beside it, %s", (_, language) => {
    const says = (rows: [string, string][]) => rows.filter(([ids, text]) => STUDY.split(",").includes(ids) && language.test(text)).map(([, text]) => ({ text, ...read(STUDY, text) }));
    it("still calls no right sentence wrong", () => {
      const right = says(FITTING.map(([, ids, text]): [string, string] => [ids, text]));
      expect([...right, ...says(RIGHT_BUT_OPEN)].filter((r) => r.states.includes("differs")).map((r) => r.text)).toEqual([]);
      expect(right.filter((r) => r.fits > 0).length).toBeGreaterThan(right.length * 0.8);
    });
    it("still counts no number of another variable", () => {
      const wrong = says([...MARKED.map(([, ids, text]): [string, string] => [ids, text]), ...OPEN]);
      // True in the study: the correlation has a p below .05, and 0.500 is the total effect.
      const alsoTrue = ["Workload had an effect on commitment (p < .05).", "Trust predicted commitment in a simple regression (B = .500)."];
      expect(wrong.filter((r) => r.fits > 0).map((r) => r.text)).toEqual(alsoTrue.filter((text) => language.test(text)));
    });
  });
  it("tells right and wrong numbers of one sentence apart", () => {
    expect(read("welch", "Women (M = 3.48, SD = 0.87) and men (M = 3.44, SD = 0.84) did not differ in commitment, t(111.71) = -0.21, p = .831.")).toMatchObject({ fits: 1, states: ["differs", "differs"] });
    expect(read("correlation", "The correlation between trust and commitment was r = .47, p = .271 and r(118) = .60.")).toMatchObject({ fits: 0, states: ["differs", "unknown"] });
  });
  it("marks the first of two swapped numbers when the second name is only compared with", () => {
    expect(read("regression", "Of the two predictors, workload (B = .476, p < .001) mattered more than trust (B = .137, p = .126).")).toMatchObject({ fits: 0, states: ["differs", "unknown"] });
    expect(read("correlations", "Commitment correlated with workload (r = .453) more than with trust (r = .232).")).toMatchObject({ fits: 0, states: ["differs", "unknown"] });
  });
  it("leaves the sentences about other studies alone", () => {
    expect(read("regression", "Smith (2019) found an effect of workload on commitment (B = 0.476).")).toMatchObject({ fits: 0, states: [] });
  });
});

describe("names that share their words", () => {
  const say = (id: string, names: [ease: string, interaction: string, satisfaction: string], text: string) => {
    const locale = /[\u0600-\u06ff]/.test(text) ? "ar" : "en";
    const own = { "Mean ease": names[0], "Mean interaction": names[1], "Mean satisfaction": names[2] };
    const { fits, remarks } = check(locale, [itemOf(id, resultOf(id, locale, own))], linesOf(locale, text));
    return { fits, states: remarks.map((r) => r.state) };
  };
  const SHARED: [string, string, string] = ["Satisfaction", "Life satisfaction", "Satisfaction with work"];
  const TWO: [string, string, string] = ["Organizational support", "Workload", "Job satisfaction"];
  const TWO_AR: [string, string, string] = ["الدعم التنظيمي", "عبء العمل", "الرضا الوظيفي"];
  it.each<[string, [string, string, string], string, number, string[]]>([
    ["regression", SHARED, "Satisfaction predicted Satisfaction with work (B = .476), but Life satisfaction did not (B = .137).", 2, []],
    ["regression", SHARED, "Life satisfaction predicted Satisfaction with work (B = .476).", 0, ["differs"]],
    ["correlation", TWO, "Job satisfaction was related to organizational support (r = .505).", 1, []],
    ["correlation", TWO, "Satisfaction was related to support (r = .505).", 1, []],
    ["correlation", TWO, "Customer satisfaction was related to organizational support (r = .505).", 0, ["unknown"]],
    ["correlation", TWO, "Job satisfaction was related to support from the family (r = .505).", 0, ["unknown"]],
    ["correlation", TWO_AR, "ارتبط الرضا الوظيفي بالدعم التنظيمي (ر = 0.505).", 1, []],
    ["correlation", TWO_AR, "ارتبط رضا العملاء بالدعم التنظيمي (ر = 0.505).", 0, ["unknown"]],
    ["correlation", TWO_AR, "ارتبط الرضا الوظيفي بالدعم الحكومي (ر = 0.505).", 0, ["unknown"]],
    ["correlation", TWO_AR, "ارتبط الرضا الوظيفي بالدعم الأسري (ر = 0.505).", 0, ["unknown"]],
    ["welch", TWO, "Job satisfaction did not differ between public and private schools, t(111.71) = -0.21, p = .831.", 0, ["unknown"]],
    ["welch", TWO_AR, "لا توجد فروق في الرضا الوظيفي بين المعلمين والمديرين، حيث بلغت قيمة ت (0.213).", 0, ["unknown"]],
  ])("%s, %s: %s", (id, names, text, fits, states) => {
    expect(say(id, names, text)).toEqual({ fits, states });
  });
});

describe("what is said of a number", () => {
  const why = (ids: string, text: string) => read(ids, text).remarks.map((r) => (["en", "ar"] as const).map((l) => reasonOf(r.state, r.about, true, l).replace(/[\u2066\u2069]/g, "")));
  it("names whose number it is and gives the right one", () => {
    expect(why("regression", "Workload had a strong effect on commitment (B = 0.476, p < .001).")).toEqual([
      [
        "Your results have B = 0.476, p < .001 for “Trust” and “Commitment”, and not for “Workload” and “Commitment”. For “Workload” and “Commitment” your results give: B = 0.137, t(116) = 1.541, p = .126.",
        "B = 0.476, p < .001 في نتائجك خاص بـ«Trust» و«Commitment»، وليس بـ«Workload» و«Commitment». وتعطي نتائجك لـ«Workload» و«Commitment»: B = 0.137, t(116) = 1.541, p = .126.",
      ],
    ]);
    expect(why("regression", "كان لعبء العمل أثر قوي في الالتزام (ب = 0.476).")[0][1]).toBe("ب = 0.476 في نتائجك خاص بـ«الثقة» و«الالتزام»، وليس بـ«عبء العمل» و«الالتزام». وتعطي نتائجك لـ«عبء العمل» و«الالتزام»: B = 0.137, t(116) = 1.541, p = .126.");
  });
  it("says what stays open", () => {
    expect(why("correlation", "Trust was related to motivation, r = 0.505.")[0][0]).toBe("Your results have r = 0.505 for “Trust” and “Commitment”. The sentence does not say clearly that it means this.");
    expect(why("regression", "Trust explained 27.1% of the variance in commitment.")[0][0]).toMatch(/^Your results have 27\.1% for all factors of the model of “Commitment” together\./);
    expect(why("regression", "Workload had an effect on commitment (p < .05).")[0][0]).toMatch(/^The app cannot tell which of your results this belongs to: p < \.05\. For “Workload”/);
    expect(why("regression", "Workload had an effect on commitment (B = 0.777).")[0][0]).toMatch(/^No saved result gives B = 0\.777\..* For “Workload” and “Commitment” your results give: B = 0\.137/);
  });
  it("writes every reason in both languages", () => {
    for (const [ids, text] of [...MARKED.map(([, ids, text]) => [ids, text]), ...OPEN]) for (const both of why(ids, text)) for (const reason of both) expect(reason).toMatch(/^(?!.*(undefined|null|\[object)).{20,}$/);
  });
});

describe("numbers of data that has changed", () => {
  const now = resultOf("regression", "en");
  const before = structuredClone(now);
  const table = before.tables.find((t) => t.id === "coefficients")!;
  table.rows.find((r) => r.label.names[0] === "Trust")!.cells[table.columns.findIndex((c) => c.key === "b")] = 0.3912;
  const say = (text: string, stale: string[] = []) => check("en", [itemOf("m", now, before)], linesOf("en", text), null, stale).remarks;
  it("knows a number from before, and only for its own variable", () => {
    expect(say("Trust predicted commitment (B = 0.391).")).toMatchObject([{ state: "old", itemId: "m", about: { said: "B = 0.391", now: expect.stringContaining("0.476") } }]);
    expect(say("Workload predicted commitment (B = 0.391).").map((r) => r.state)).not.toContain("old");
    expect(say("Trust predicted commitment (B = 0.476).", ["m"])).toMatchObject([{ state: "old", about: { now: null } }]);
  });
});

describe("long and damaged files", () => {
  const item = itemOf("m", resultOf("regression", "en"));
  it("shows the place of the number in a long sentence", () => {
    const [remark] = check("en", [item], linesOf("en", `${"Before all of this a lot was said about the study, its aim and its method, ".repeat(6)}and workload had a strong effect on commitment (B = 0.476).`)).remarks;
    expect(remark.text).toContain("B = 0.476");
  });
  it("reads a chapter of thousands of sentences without a stop", () => {
    const lines = linesOf("en", Array.from({ length: 2000 }, (_, i) => (i % 2 ? `This was said of case ${i} by the participants.` : `Trust predicted commitment (B = 0.476), and this was number ${i}.`)).join(" // "));
    const start = performance.now();
    expect(check("en", [item], lines).fits).toBe(1000);
    expect(performance.now() - start).toBeLessThan(5000);
  });
  it("reads a result with a line that is cut short", () => {
    const cut = resultOf("regression", "en");
    for (const t of cut.tables) for (const r of t.rows) r.cells.length = Math.min(r.cells.length, 1);
    expect(() => check("en", [itemOf("m", cut)], linesOf("en", "Trust predicted commitment (B = 0.476, p < .001)."))).not.toThrow();
  });
});

/** Every result that has tables, with the sentences that the app itself writes about it. */
const ALL = Object.entries(RESULTS).filter(([, r]) => r.tables);
describe("the results of every analysis", () => {
  it.each(["en", "ar"] as const)("finds no fault in the texts that the app writes itself (%s)", (locale) => {
    const faults: string[] = [];
    const fits = { report: 0, chapter: 0 };
    for (const [id, result] of ALL) {
      const item = itemOf(id, result);
      const hypotheses = [{ id: "h", text: findingsOf(result, locale)[0]?.label ?? id, kind: "research" as const, comment: "", results: [{ itemId: id, findings: null, expected: null, skip: [] }] }];
      const chapter: Chapter = { ...NEW_CHAPTER, hypotheses };
      const { blocks = [] } = buildChapter(chapter, [item], {} as Look, locale);
      const texts = { report: buildReport(result, locale).paragraphs, chapter: blocks.flatMap((b) => (b.type === "heading" ? [`${"#".repeat(b.level + 1)} ${b.text}`] : b.type === "text" ? [b.text] : [])) };
      for (const kind of ["report", "chapter"] as const) {
        const found = check(locale, [item], linesOf(locale, texts[kind].join(" // ")), chapter);
        fits[kind] += found.fits;
        faults.push(...found.remarks.filter((r) => r.state !== "unknown").map((r) => `${id}: ${r.text}`));
      }
    }
    expect(faults).toEqual([]);
    // Not by leaving everything open.
    expect(fits.report).toBeGreaterThan(100);
    expect(fits.chapter).toBeGreaterThan(280);
  });

  it.each(["en", "ar"] as const)("never lets a number fit that is put on another variable (%s)", (locale) => {
    const wrong: string[] = [];
    let [right, tried] = [0, 0];
    for (const [id, result] of ALL) {
      const item = itemOf(id, result);
      const places = placesOf(item, result).filter((p) => ["r", "b", "beta"].includes(p.statistic) && p.kind !== "indirect" && p.kind !== "total" && new Set([...p.names[0], ...p.implied]).size === 2);
      const columns = [...new Set(places.flatMap((p) => [...p.names[0], ...p.implied]))];
      const isOf = (x: string, y: string, number: string) => places.some((p) => [...p.names[0], ...p.implied].includes(x) && [...p.names[0], ...p.implied].includes(y) && p.value.toFixed(3) === number);
      for (const p of places) {
        const [x, y] = [...p.names[0], ...p.implied];
        const number = p.value.toFixed(3);
        const letter = { r: "r", b: "B", beta: "β" }[p.statistic as "r" | "b" | "beta"];
        const say = (name: string) => check(locale, [item], linesOf(locale, locale === "en" ? `“${name}” was related to “${y}” (${letter} = ${number}).` : `ارتبط «${name}» مع «${y}» (${letter} = ${number}).`));
        const own = say(x);
        right += own.fits;
        if (own.remarks.some((r) => r.state !== "unknown")) wrong.push(`${id}: false alarm for ${x}, ${y}, ${letter} = ${number}`);
        for (const other of [...columns, locale === "en" ? "Curiosity" : "الفضول"].filter((n) => n !== y && !isOf(n, y, number))) {
          tried++;
          if (say(other).fits > 0) wrong.push(`${id}: ${other} instead of ${x}, ${y}, ${letter} = ${number}`);
        }
      }
    }
    expect(wrong).toEqual([]);
    expect(right).toBeGreaterThan(140);
    expect(tried).toBeGreaterThan(380);
  });
});
