import { describe, expect, it } from "vitest";
import { reasonOf } from "../i18n/thesisWording";
import { savedOf, type Locale } from "./testData/sentences";
import { checkWording } from "./thesisWording";

const localeOf = (text: string): Locale => (/[\u0600-\u06ff]/.test(text) ? "ar" : "en");
function read(ids: string, text: string) {
  const locale = localeOf(text);
  const lines = [locale === "ar" ? "نتائج الدراسة" : "Results", text].map((t, i) => ({ text: t, level: i === 0 ? 1 : null, bold: false, table: false }));
  return checkWording(lines, null, savedOf(ids, locale), new Set(), locale).remarks.filter((r) => r.about.kind === "number");
}

describe("what a sentence says of a right number", () => {
  it.each([
    ["not", "correlation", "لا توجد علاقة ذات دلالة إحصائية بين الثقة والالتزام، حيث بلغ معامل الارتباط (0.505)."],
    ["not", "correlation", "Trust was not significantly related to commitment, r(118) = .505."],
    ["not", "regression", "لا يوجد أثر دال إحصائيا للثقة في الالتزام (ب = 0.476)."],
    ["significant", "regression", "يؤثر عبء العمل في الالتزام تأثيرا دالا إحصائيا (ب = 0.137، الدلالة = 0.126)."],
    ["significant", "regression", "Workload was a significant predictor of commitment (B = 0.137)."],
    ["significant", "welch", "توجد فروق ذات دلالة إحصائية في الالتزام تعزى لمتغير النوع، حيث بلغت قيمة ت (0.21) ومستوى الدلالة (0.831)."],
    ["negative", "correlation", "توجد علاقة سالبة (عكسية) بين الثقة والالتزام، حيث بلغ معامل الارتباط (0.505)."],
    ["negative", "regression", "Trust had a significant negative effect on commitment (B = 0.476, p < .001)."],
    ["negative", "correlation", "Trust was negatively correlated with commitment, r(118) = .505."],
    ["not", "regression", "لم يكن أثر الثقة في الالتزام دالا إحصائيا عند مستوى دلالة (0.05) (ب = 0.476)."],
    ["not", "regression", "Trust did not have a statistically significant effect on commitment at the .05 level (B = 0.476)."],
    ["higher", "welch", "كان متوسط الالتزام لدى الإناث (3.44) أعلى من الذكور (3.48)."],
    ["higher", "welch", "Women (M = 3.44, SD = 0.84) scored higher in commitment than men (M = 3.48, SD = 0.87)."],
  ])("goes against it (%s), %s: %s", (claim, ids, text) => {
    const [remark, ...more] = read(ids, text);
    expect(more).toEqual([]);
    expect(remark).toMatchObject({ state: "differs", about: { claim } });
    expect(reasonOf(remark.state, remark.about, false, localeOf(text))).toMatch(localeOf(text) === "ar" ? /الرقم صحيح.*ونتائجك تعطي/ : /number is right.*Your results give/);
  });

  it.each([
    ["welch", "Women and men did not differ in commitment, t(84) = -0.21.", "t(84) = -0.21"],
    ["anova", "Commitment differed by study year, F(2, 90) = 6.96.", "F(2, 90) = 6.96"],
    ["regression", "The model explained 27.1% of the variance in commitment, F(3, 216) = 14.36.", "F(3, 216) = 14.36"],
    ["regression", "Trust predicted commitment (B = 0.476, 95% CI [0.05, 0.20]).", "95% CI [0.05, 0.20]"],
    ["regression", "أثرت الثقة في الالتزام (ب = 0.476، فترة الثقة 95% [0.05، 0.20]).", "95% CI [0.05, 0.20]"],
  ])("finds other degrees of freedom and another interval, %s: %s", (ids, text, said) => {
    expect(read(ids, text)).toMatchObject([{ state: "differs", about: { said } }]);
  });

  it.each([
    ["welch", "Women (M = 3.44, SD = 0.84) scored lower in commitment than men (M = 3.48, SD = 0.87)."],
    ["welch", "كان متوسط الالتزام لدى الذكور (3.48) أعلى من الإناث (3.44)."],
    ["welch", "Male participants (M = 3.48) did not score significantly higher in commitment than female participants (M = 3.44)."],
    ["welch", "لا توجد فروق ذات دلالة إحصائية في الالتزام تعزى لمتغير النوع، حيث بلغت قيمة ت (0.21) ومستوى الدلالة (0.831)، وهي أكبر من 0.05."],
    ["correlation", "نرفض الفرضية الصفرية التي تنص على عدم وجود علاقة ذات دلالة إحصائية بين الثقة والالتزام (ر = 0.505)."],
    ["correlation", "The null hypothesis of no significant relationship between trust and commitment was rejected (r = .505)."],
    ["correlation", "توجد علاقة طردية ذات دلالة إحصائية بين الثقة والالتزام (ر = 0.505)."],
    ["correlation", "The relationship between trust and commitment was not only positive, it was significant (r = .505)."],
    ["correlation", "There is no doubt that trust and commitment are significantly related (r = .505)."],
    ["correlation", "The higher the trust, the higher the commitment (r = .505)."],
    ["correlation", "Trust and commitment were related, r(120) = .505."],
    ["regression", "لم يكن أثر عبء العمل في الالتزام دالا إحصائيا (ب = 0.137، الدلالة = 0.126)."],
    ["regression", "The effect of trust on commitment was not negative (B = 0.476)."],
    ["regression", "Trust was the only predictor of commitment, B = .476, whereas the others were not significant."],
    // One strange word can turn a sentence round.
    // Another level can be named elsewhere in the thesis.
    ["anova", "لا توجد فروق ذات دلالة إحصائية في الالتزام تعزى للسنة الدراسية، ف = 6.96، القيمة الاحتمالية = 0.002."],
    ["mediation", "The effect of trust on workload was not significant (B = 0.182, p > .01)."],
    ["steps", "Workload was a significant predictor of commitment (B = 0.160, p < .10)."],
    ["regression", "لم يكن أثر الثقة في الالتزام غير دال إحصائيا (ب = 0.476)."],
    ["regression", "“Low trust” had a negative effect on commitment (B = 0.476)."],
    ["regression", "Trust predicted commitment (B = 0.476, 95% CI [0.31, 0.63])."],
    // What is said belongs to the whole model, to a direction, to another level or to a question.
    ["regression", "The regression analysis was significant, and workload had a coefficient of B = 0.137, p = .126."],
    ["regression", "كان الانحدار دالا إحصائيا، وبلغ معامل عبء العمل (ب = 0.137)."],
    ["regression", "Trust did not have a significant negative effect on commitment (B = 0.476, p < .001)."],
    ["correlation", "لا توجد علاقة ذات دلالة إحصائية سالبة بين الثقة والالتزام (ر = 0.505)."],
    ["mediation", "The effect of trust on workload was not highly significant (B = 0.182, p = .027)."],
    ["mediation", "لا يوجد أثر دال إحصائيا للثقة في عبء العمل في مستوى دلالة 0.01 (ب = 0.182)."],
    ["regression", "Weak trust had a negative effect on commitment (B = 0.476, p < .001)."],
    ["regression", "الثقة الضعيفة لها أثر سلبي في الالتزام (ب = 0.476)."],
    ["paired", "There was no significant difference between trust and workload, with a correlation of r = .201."],
    ["steps", "Study year had a significant effect on commitment, with B = 0.08 for the second."],
    ["regression", "Did workload have a significant effect on commitment (B = 0.137)?"],
    ["welch", "Was the mean of women (3.44) higher than that of men (3.48)?"],
    ["welch", "It is wrong to say that women (M = 3.44) scored higher than men (M = 3.48)."],
    ["regression", "Trust predicted commitment (B = 0.476), and the standardized effect was .48, 95% CI [0.32, 0.64]."],
    ["anova", "Commitment differed by study year, F(2, 76.7) = 6.96."],
    ["regression", "The effect of workload on commitment was far from significant (B = 0.137, p = .126)."],
    ["regression", "The effect of workload on commitment would be significant in a larger sample (B = 0.137, p = .126)."],
    ["regression", "No variable other than trust was significant (B = 0.476, p < .001)."],
    ["regression", "Low trust had a negative effect on commitment (B = 0.476, p < .001)."],
    ["regression", "معامل انحدار الثقة غير المعياري دال إحصائيا (ب = 0.476)."],
    ["regression", "لم يكن أي متغير دالا إحصائيا سوى الثقة (ب = 0.476)."],
    ["regression", "لانخفاض الثقة أثر سلبي في الالتزام (ب = 0.476)."],
    ["regression", "أثر عبء العمل في الالتزام أصغر من أن يكون دالا إحصائيا (ب = 0.137)."],
    ["correlation", "توجد بين الثقة والالتزام علاقة غير قوية ذات دلالة إحصائية (ر = 0.505)."],
    ["correlation", "Trust and commitment had a not very strong significant relationship (r = .505)."],
    ["anova", "At the Bonferroni-corrected level of .017, second and third years did not differ significantly (p = .020)."],
    ["anova", "The mean of the first year was 3.24 and the third year scored higher than the first year (3.82)."],
    ["anova", "Commitment differed by study year, F(2, 76) = 6.96."],
    ["welch", "The mean commitment of women was 3.44, and that of men was higher than this (3.48)."],
    ["welch", "In contrast to women (M = 3.44), men scored higher than average in commitment (M = 3.48)."],
    ["welch", "Women (M = 3.44) were more alike in their commitment than men (M = 3.48)."],
    ["welch", "بلغ متوسط الالتزام لدى الإناث (3.44) وكان لدى الذكور أعلى من ذلك (3.48)."],
    ["welch", "Women and men did not differ in commitment, t(118) = -0.21, p = .831, d = -0.04, 95% CI [-0.40, 0.32]."],
    ["welch", "Women and men did not differ in commitment, t(118) = -0.21, 95% CI [-0.40, 0.32]."],
    ["regression", "Trust predicted commitment, B = 0.476, β = .48, p < .001, 95% CI for β [0.32, 0.64]."],
  ])("blames no right sentence, %s: %s", (ids, text) => {
    expect(read(ids, text)).toEqual([]);
  });

  it.each([
    ["significant", "logistic", "The logistic model was statistically significant, χ²(2) = 0.155, p = .925, and fitted the data well."],
    ["significant", "welch", "Levene's test was significant (F = 0.199, p = .656), so the Welch row is reported."],
    ["significant", "welch", "For women and men, p = .831, which is significant."],
    ["not", "correlation", "The test was not significant (p < .001)."],
    ["significant", "welch", "أشارت النتائج إلى أن الفرق بين الجنسين دال إحصائيًا (ت = -0.213، مستوى الدلالة = 0.831)."],
    ["significant", "welch", "بلغ مستوى الدلالة 0.831، وهي قيمة دالة إحصائيًا."],
  ])("goes against the p beside it (%s), %s: %s", (claim, ids, text) => {
    expect(read(ids, text).map((r) => [r.state, r.about.kind === "number" && r.about.claim])).toContainEqual(["differs", claim]);
  });

  it.each([
    ["welch", "The difference was not significant, p = .831."],
    ["welch", "None of the differences was significant (p = .831)."],
    ["welch", "Neither test was significant, p = .831 and p = .656."],
    ["welch", "The difference would be significant only in a far larger sample (p = .831)."],
    ["welch", "It is wrong to say that the difference was significant (p = .831)."],
    ["welch", "We expected that the difference was significant, p = .831."],
    ["welch", "Was the difference significant (p = .831)?"],
    ["welch", "The difference was significant in an earlier study; here it was p = .831."],
    ["welch", "The difference was anything but significant (p = .831)."],
    ["regression", "Trust was significant and workload was not, p = .126."],
    ["regression", "Trust was significant (p < .001), workload (p = .126) and gender (p = .742) were not."],
    ["regression", "Trust was not significant at the .0001 level alone (p < .001)."],
    ["mediation", "The effect of workload was marginally significant at best (p = .123)."],
    ["anova", "After the correction the second pair was not significant, p = .020."],
    ["welch", "لم يكن الفرق دالا إحصائيًا، مستوى الدلالة = 0.831."],
    ["welch", "بلغ مستوى الدلالة 0.831، وهي قيمة غير دالة إحصائيًا."],
    ["welch", "لا توجد فروق دالة إحصائيًا (مستوى الدلالة = 0.831)."],
    ["welch", "الفرق دال إحصائيًا عند مستوى دلالة 0.831."],
    ["regression", "الثقة غير دالة عند مستوى دلالة 0.0001 (ب = 0.476)."],
  ])("does not read a p against words that can turn, %s: %s", (ids, text) => {
    expect(read(ids, text).filter((r) => r.state === "differs")).toEqual([]);
  });
});
