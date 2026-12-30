import type { DataAnalysisResult, ResultLabel } from "../types/dataAnalysis";
import { SMALL_D, SMALL_R } from "./effectWords";
import { describePairs } from "./pairs";

/** Words and sentences for the rank tests, the tests for the same people, and the tests for categories. */
type Pair = readonly [en: string, ar: string];

/** Who stands in one row: the same person, or the two people of one unit such as a branch. */
export const inOneRow = ({ preparation }: DataAnalysisResult): Pair => {
  const unit = preparation.joined?.unit;
  return unit ? [`the same “${unit}”`, `نفس «${unit}»`] : ["the same people", "نفس الأشخاص"];
};

export const TEST_TITLES: Record<string, Pair> = {
  association: ["Relationship between two categories", "العلاقة بين تصنيفين"],
};
/** Titles that say who was measured more than once. */
export const pairedTitle = (result: DataAnalysisResult): Pair | null => {
  const [en, ar] = inOneRow(result);
  if (result.tables.some((t) => t.id === "share_change")) return [`Change in the answers of ${en}`, `التغير في إجابات ${ar}`];
  return result.analysis === "repeated" ? [`Comparison for ${en}`, `المقارنة ل${ar}`] : null;
};

export const TEST_TABLES: Record<string, Pair> = {
  scheffe: ["Multiple Comparisons: Scheffé", "المقارنات البعدية، شيفيه"],
  group_ranks: ["Ranks", "الرتب"],
  mann_whitney: ["Mann-Whitney test", "اختبار مان ويتني"],
  kruskal: ["Kruskal-Wallis test", "اختبار كروسكال واليس"],
  dunn: ["Post hoc comparisons: Dunn", "المقارنات البعدية: دن"],
  repeated_stats: ["Paired Samples Statistics", "وصف القياسات"],
  paired_correlation: ["Paired Samples Correlations", "الارتباط بين القياسين"],
  paired_test: ["Paired Samples Test", "اختبار ت لعينتين مرتبطتين"],
  repeated_anova: ["Tests of Within-Subjects Effects", "تحليل التباين للقياسات المتكررة"],
  repeated_pairs: ["Pairwise Comparisons", "مقارنة كل قياسين"],
  repeated_medians: ["Description of the measurements", "وصف القياسات"],
  signed_ranks: ["Signed ranks", "رتب الفروق"],
  wilcoxon: ["Wilcoxon signed-rank test", "اختبار ويلكوكسون للرتب"],
  sign_test: ["Sign test", "اختبار الإشارة"],
  friedman: ["Friedman test", "اختبار فريدمان"],
  signed_rank_pairs: ["Comparisons of each two measurements: Wilcoxon", "مقارنة كل قياسين: ويلكوكسون"],
  friedman_dunn: ["Comparisons of each two measurements: Dunn (as in SPSS)", "مقارنة كل قياسين: دن (كما في SPSS)"],
  crosstab: ["Crosstabulation", "الجدول المزدوج"],
  expected_counts: ["Expected counts if there were no relationship", "التكرارات المتوقعة لو لم توجد علاقة"],
  chi_square: ["Chi-Square Tests", "اختبارات مربع كاي (كا²)"],
  residuals: ["Adjusted residuals", "البواقي المعدلة"],
  share_difference: ["Difference between the two percentages", "الفرق بين النسبتين"],
  share_change: ["Change in the percentage", "التغير في النسبة"],
  mcnemar: ["McNemar test", "اختبار ماكنيمار"],
  test_effect_size: ["Effect size", "حجم الأثر"],
};

/** Tables that SPSS has under no such name. */
export const OWN_TEST_TABLES = ["dunn", "repeated_medians", "signed_rank_pairs", "friedman_dunn", "expected_counts", "residuals", "share_difference", "share_change", "test_effect_size"];

export const TEST_WORDS: Record<string, Pair> = {
  mean_rank: ["Mean rank", "متوسط الرتب"],
  sum_ranks: ["Sum of ranks", "مجموع الرتب"],
  rank_diff: ["Mean rank difference", "الفرق بين متوسطي الرتب"],
  u: ["Mann-Whitney U", "قيمة U"],
  z: ["Z", "قيمة Z"],
  h: ["Kruskal-Wallis H", "قيمة H"],
  chi2: ["Chi-square", "مربع كاي (كا²)"],
  p_exact: ["p (exact)", "القيمة الاحتمالية الدقيقة"],
  p_approx: ["p (approximate, as in SPSS)", "القيمة الاحتمالية التقريبية (كما في SPSS)"],
  p_bonferroni: ["Sig. (Bonferroni, as in SPSS)", "القيمة الاحتمالية (بونفيروني، كما في SPSS)"],
  mann_whitney: ["Mann-Whitney", "مان ويتني"],
  kruskal: ["Kruskal-Wallis", "كروسكال واليس"],
  wilcoxon: ["Wilcoxon", "ويلكوكسون"],
  sign_test: ["Sign test, exact", "اختبار الإشارة الدقيق"],
  friedman: ["Friedman", "فريدمان"],
  rank_biserial: ["Rank-biserial correlation", "معامل الارتباط الثنائي للرتب"],
  matched_rank_biserial: ["Matched rank-biserial correlation", "معامل الارتباط الثنائي للرتب المرتبطة"],
  epsilon_squared: ["Epsilon squared", "مربع إبسيلون"],
  partial_eta_squared: ["Partial eta squared", "مربع إيتا الجزئي"],
  kendall_w: ["Kendall's W", "معامل كندال (W)"],
  cohen_dz: ["Cohen's d of the differences", "كوهين د للفروق (d)"],
  cramer_v: ["Cramér's V", "معامل كرامر (V)"],
  rank_r: ["Rank-biserial correlation", "معامل الارتباط الثنائي للرتب"],
  effect_low: ["Effect size, 95% CI, Lower", "حجم الأثر، فترة الثقة 95%: من"],
  effect_high: ["Effect size, 95% CI, Upper", "حجم الأثر، فترة الثقة 95%: إلى"],
  epsilon: ["Epsilon", "إبسيلون"],
  greenhouse_geisser: ["Greenhouse-Geisser", "جرينهاوس-جيسر"],
  huynh_feldt: ["Huynh-Feldt", "هيون-فيلدت"],
  sphericity: ["Sphericity assumed", "بافتراض الكروية"],
  first_higher: ["First is higher", "الأول أعلى"],
  second_higher: ["Second is higher", "الثاني أعلى"],
  same_value: ["Same value", "متساويان"],
  n_minus_1: ["Chi-square (N-1)", "مربع كاي (N-1)"],
  pearson_chi2: ["Pearson chi-square", "مربع كاي لبيرسون"],
  continuity: ["Continuity correction (Yates)", "تصحيح الاستمرارية (ييتس)"],
  fisher: ["Fisher's exact test", "اختبار فيشر الدقيق"],
  fisher_simulated: ["Fisher's exact test (simulated)", "اختبار فيشر الدقيق (بالمحاكاة)"],
  mcnemar: ["McNemar", "ماكنيمار"],
  mcnemar_exact: ["McNemar, exact", "ماكنيمار الدقيق"],
  mcnemar_corrected: ["McNemar, continuity correction (as in SPSS)", "ماكنيمار بتصحيح الاستمرارية (كما في SPSS)"],
  first_percent: ["First %", "الأولى %"],
  second_percent: ["Second %", "الثانية %"],
  diff_percent: ["Difference (points)", "الفرق (نقطة مئوية)"],
  ci_low_percent: ["95% CI, Lower", "فترة الثقة 95%: من"],
  ci_high_percent: ["95% CI, Upper", "فترة الثقة 95%: إلى"],
};

export const TEST_NOTES: Record<string, (x: string) => Pair> = {
  tiny_sample: () => ["Fewer than 5 people have all the measurements. Use this result as a description only.", "عدد من لديهم كل القياسات أقل من 5. استخدم النتيجة للوصف فقط."],
  small_sample: () => ["Fewer than 10 people have all the measurements. The confidence interval matters more than the p-value.", "عدد من لديهم كل القياسات أقل من 10. فترة الثقة هنا أهم من القيمة الاحتمالية."],
};

interface Tools {
  locale: "ar" | "en";
  label: (l: ResultLabel) => string;
  num: (key: string, v: number | null) => string;
  pText: (p: number) => string;
  ltr: (s: string) => string;
}

/** What a missing proof does not say, in the gender of the noun: وجود فرق، وجود علاقة. */
export const notProof = (what: string) => (/^علاقة/.test(what) ? "وهذا لا يثبت عدم وجودها" : "وهذا لا يثبت عدم وجوده");

/** The sentences and the notes under the tables. Both are empty for the other analyses. */
export function describeTests(result: DataAnalysisResult, { locale, label, num, pText, ltr }: Tools): { paragraphs: string[]; footnotes: string[] } {
  const paragraphs: string[] = [];
  const footnotes: string[] = [];
  const pick = (en: string, ar: string) => (locale === "ar" ? ar : en);
  const say = (en: string, ar: string) => paragraphs.push(pick(en, ar));
  const foot = (en: string, ar: string) => footnotes.push(pick(en, ar));
  const notEnough = (enWhat: string, arWhat: string, p: number) =>
    say(
      `There is no sufficient evidence of ${enWhat} (${pText(p)}). This does not prove that there is none.`,
      `لا توجد أدلة كافية على وجود ${arWhat} (${pText(p)})، ${notProof(arWhat)}.`,
    );
  const find = (id: string) => result.tables.find((t) => t.id === id);
  const value = (id: string, col: string, row: string | number = 0): number | null => {
    const t = find(id);
    const c = t?.columns.findIndex((x) => x.key === col) ?? -1;
    const r = typeof row === "number" ? t?.rows[row] : t?.rows.find((x) => x.label.key === row);
    return c < 0 ? null : (r?.cells[c] ?? null);
  };
  const noted = (code: string) => result.notes.find((n) => n.code === code)?.detail.key;
  const percent = (v: number | null) => ltr(`${num("percent", v).replace(/\u200e/g, "")}%`);
  const names = (id: string) => find(id)?.rows.map((r) => label(r.label)) ?? [];
  const [sameEn, sameAr] = inOneRow(result);
  const pairsThatDiffer = (id: string) => {
    const t = find(id);
    if (!describePairs(t, { say, num, pText, ltr })) say("No single pair differs clearly on its own.", "لكن لا يوجد زوج بعينه بينه فرق واضح.");
    foot("The sentence about pairs uses the p-values adjusted for the number of comparisons (Holm).", "جملة الأزواج تعتمد على القيم الاحتمالية المعدلة حسب عدد المقارنات (هولم).");
    if (t?.columns.some((c) => c.key === "p_bonferroni")) {
      foot(
        "SPSS adjusts the same comparisons with Bonferroni, so its number is in the last column. Holm controls the same error and is never less able to find a difference.",
        "برنامج SPSS يعدّل المقارنات نفسها بطريقة بونفيروني، ورقمه في العمود الأخير. طريقة هولم تضبط الخطأ نفسه، ولا تقل عنها أبدًا في القدرة على إيجاد الفرق.",
      );
    }
  };
  const smallDifference = () => say("The difference is small. Judge whether it matters in practice.", "لكن الفرق صغير، فاحكم على أهميته العملية.");
  const outcome = result.outcome ?? "";
  const effect = value("effect_size", "value");
  /** The exact p-value is there only for small samples, where it leads. */
  const leading = (id: string) => value(id, "p_exact") ?? value(id, "p");
  const exactNote = () =>
    foot(
      "Up to 50 people the exact p-value is calculated and used in the sentence. The other one is the usual approximation (Z), corrected for ties and without a continuity correction.",
      "حتى 50 شخصًا تُحسب القيمة الاحتمالية الدقيقة وتعتمد عليها الجملة. القيمة الأخرى هي التقريب المعتاد (Z) بعد تصحيح الرتب المتساوية، ودون تصحيح الاستمرارية.",
    );

  const mannWhitney = leading("mann_whitney");
  if (mannWhitney !== null && effect !== null) {
    const [a, b] = names("group_ranks");
    if (mannWhitney < 0.05) {
      const [high, low] = effect > 0 ? [a, b] : [b, a];
      const share = percent(50 * (1 + Math.abs(effect)));
      say(
        `“${outcome}” tends to be higher in “${high}” than in “${low}”, and the difference is statistically significant (${pText(mannWhitney)}).`,
        `«${outcome}» في مجموعة «${high}» أعلى في الغالب منه في مجموعة «${low}»، والفرق دال إحصائيًا (${pText(mannWhitney)}).`,
      );
      say(
        `If we take one person from each group at random, the one from “${high}” is the higher in ${share} of cases, counting equal values as half.`,
        `إذا أخذنا شخصًا عشوائيًا من كل مجموعة، تكون قيمة الشخص من «${high}» هي الأعلى في ${share} من الحالات، مع حساب التساوي كنصف حالة.`,
      );
      if (Math.abs(effect) < SMALL_R) smallDifference();
    } else notEnough("a difference between the two groups", "فرق بين المجموعتين", mannWhitney);
    exactNote();
    foot("Rank-biserial correlation: from -1 to 1. Positive when the first group is higher.", "معامل الارتباط الثنائي للرتب: من -1 إلى 1. يكون موجبًا عندما تكون المجموعة الأولى أعلى.");
  }

  const kruskal = value("kruskal", "p");
  if (kruskal !== null) {
    if (kruskal < 0.05) {
      say(`“${outcome}” is not at the same level in all groups (${pText(kruskal)}).`, `مستوى «${outcome}» ليس متساويًا في كل المجموعات (${pText(kruskal)}).`);
      pairsThatDiffer("dunn");
    } else notEnough("a difference between the groups", "فرق بين المجموعات", kruskal);
    foot("The tests are corrected for ties. Dunn's comparisons use the ranks of the main test.", "الاختبارات مصححة للرتب المتساوية. مقارنات دن تستخدم رتب الاختبار الأساسي نفسه.");
  }

  const pairedT = value("paired_test", "p");
  const diff = value("paired_test", "diff");
  if (pairedT !== null && diff !== null) {
    const [a, b] = names("repeated_stats");
    if (pairedT < 0.05) {
      const by = num("diff", Math.abs(diff));
      say(
        `For ${sameEn}, the average of “${a}” is ${diff > 0 ? "higher" : "lower"} than that of “${b}” by ${by}, and the difference is statistically significant (${pText(pairedT)}).`,
        `عند ${sameAr}، متوسط «${a}» ${diff > 0 ? "أعلى" : "أقل"} من متوسط «${b}» بمقدار ${by}، والفرق دال إحصائيًا (${pText(pairedT)}).`,
      );
      if (effect !== null && Math.abs(effect) < SMALL_D) smallDifference();
    } else notEnough("a difference between the two measurements", "فرق بين القياسين", pairedT);
    foot(
      "Differences: first column minus second. Cohen's d here is the mean difference divided by the standard deviation of the differences.",
      "الفروق: العمود الأول ناقص الثاني. كوهين د هنا هو متوسط الفروق مقسومًا على انحرافها المعياري.",
    );
  }

  const anova = value("repeated_anova", "p", "greenhouse_geisser");
  if (anova !== null) {
    if (anova < 0.05) {
      say(`For ${sameEn}, the averages of the measurements are not all equal (${pText(anova)}).`, `عند ${sameAr}، متوسطات القياسات ليست كلها متساوية (${pText(anova)}).`);
      pairsThatDiffer("repeated_pairs");
    } else notEnough("a difference between the measurements", "فرق بين القياسات", anova);
    foot(
      "The sentence uses the Greenhouse-Geisser row, which does not assume sphericity. The intervals of the pairs are not adjusted for the number of comparisons.",
      "الجملة تعتمد على صف جرينهاوس-جيسر لأنه لا يفترض الكروية. فترات الثقة للأزواج غير معدلة حسب عدد المقارنات.",
    );
  }

  const wilcoxon = leading("wilcoxon");
  if (wilcoxon !== null && effect !== null) {
    const [a, b] = names("repeated_medians");
    const [up, down, same] = ["first_higher", "second_higher", "same_value"].map((r) => num("n", value("signed_ranks", "n", r)));
    if (wilcoxon < 0.05) {
      say(
        `For ${sameEn}, “${a}” tends to be ${effect > 0 ? "higher" : "lower"} than “${b}”, and the difference is statistically significant (${pText(wilcoxon)}).`,
        `عند ${sameAr}، «${a}» ${effect > 0 ? "أعلى" : "أقل"} في الغالب من «${b}»، والفرق دال إحصائيًا (${pText(wilcoxon)}).`,
      );
      if (Math.abs(effect) < SMALL_R) smallDifference();
    } else notEnough("a difference between the two measurements", "فرق بين القياسين", wilcoxon);
    say(
      `People higher in “${a}”: ${up}. Higher in “${b}”: ${down}. The same in both: ${same}.`,
      `عدد من كانت قيمتهم أعلى في «${a}»: ${up}. وأعلى في «${b}»: ${down}. ومتساوية في الاثنين: ${same}.`,
    );
    exactNote();
    foot("People with the same value in both columns are left out of the ranks.", "من تساوت قيمتاه في العمودين لا يدخل في حساب الرتب.");
    foot("The sign test counts only the direction of each change, not its size. The sentence uses Wilcoxon's test.", "اختبار الإشارة ينظر إلى اتجاه كل تغير فقط، لا إلى حجمه. الجملة تعتمد على اختبار ويلكوكسون.");
  }

  const friedman = value("friedman", "p");
  if (friedman !== null) {
    if (friedman < 0.05) {
      say(`For ${sameEn}, the measurements are not all at the same level (${pText(friedman)}).`, `عند ${sameAr}، القياسات ليست كلها في نفس المستوى (${pText(friedman)}).`);
      pairsThatDiffer("signed_rank_pairs");
    } else notEnough("a difference between the measurements", "فرق بين القياسات", friedman);
    if (find("friedman_dunn")) {
      foot(
        "After Friedman's test SPSS compares the pairs with Dunn's method, shown in its own table. The sentence uses Wilcoxon's comparisons, which look only at the two measurements compared.",
        "بعد اختبار فريدمان يقارن SPSS الأزواج بطريقة دن، وهي في جدول مستقل. الجملة تعتمد على مقارنات ويلكوكسون لأنها تنظر إلى القياسين المقارنين فقط.",
      );
    }
    if (noted("pair_method") === "exact") foot("The p-values of the pairs are exact.", "القيم الاحتمالية للأزواج دقيقة وليست تقريبية.");
  }

  const chi = find("chi_square");
  if (chi) {
    const fisherLeads = noted("fisher_leads");
    const row = fisherLeads === undefined ? chi.rows[0] : chi.rows.find((r) => r.label.key.startsWith("fisher"));
    const p = row ? value("chi_square", "p", row.label.key) : null;
    const [a, b] = [outcome, result.group ?? ""];
    if (p !== null) {
      if (p < 0.05) {
        say(`There is a statistically significant relationship between “${a}” and “${b}” (${pText(p)}).`, `توجد علاقة دالة إحصائيًا بين «${a}» و«${b}» (${pText(p)}).`);
        if (effect !== null && effect < SMALL_R) say("The relationship is very weak.", "لكن العلاقة ضعيفة جدًا.");
      } else notEnough(`a relationship between “${a}” and “${b}”`, `علاقة بين «${a}» و«${b}»`, p);
      const share = find("share_difference");
      if (share?.subject) {
        const [x, y] = share.rows[0].label.names;
        const answer = label(share.subject);
        say(
          `“${answer}” is ${percent(value("share_difference", "first_percent"))} of “${x}” and ${percent(value("share_difference", "second_percent"))} of “${y}”.`,
          `نسبة «${answer}» هي ${percent(value("share_difference", "first_percent"))} في «${x}» و${percent(value("share_difference", "second_percent"))} في «${y}».`,
        );
      }
      if (p < 0.05) say("A relationship does not mean that one causes the other.", "وجود علاقة لا يعني أن أحدهما سبب للآخر.");
    }
    foot("The percentages are within each row.", "النسب محسوبة داخل كل صف.");
    if (fisherLeads !== undefined) {
      foot(
        "Some expected counts are too low for chi-square, so the sentence uses Fisher's exact test.",
        "بعض التكرارات المتوقعة أقل من المطلوب لمربع كاي، لذلك تعتمد الجملة على اختبار فيشر الدقيق.",
      );
    } else if (row?.label.key === "n_minus_1") {
      foot("For a table of two by two, the sentence uses the N-1 chi-square. The other rows are shown for comparison.", "في جدول 2×2 تعتمد الجملة على مربع كاي (N-1). باقي الصفوف معروضة للمقارنة.");
    }
    const seed = noted("simulation_seed");
    if (seed) foot(`Fisher's test: 100,000 simulated tables, seed ${seed}. The same file gives the same number every time.`, `اختبار فيشر: 100,000 جدول بالمحاكاة وبداية ثابتة ${ltr(seed)}. نفس الملف يعطي نفس الرقم كل مرة.`);
    if (find("residuals")) {
      foot(
        "Adjusted residuals: beyond 2 or -2, the cell has clearly more or fewer people than expected. This is guidance, not a separate test.",
        "البواقي المعدلة: إذا زادت عن 2 أو قلت عن -2 ففي الخلية عدد أكبر أو أقل من المتوقع بوضوح. هذا للاسترشاد وليس اختبارًا مستقلًا.",
      );
    }
  }

  const change = find("share_change");
  if (change?.subject) {
    const exact = noted("exact_leads") !== undefined;
    const p = value("mcnemar", "p", exact ? "mcnemar_exact" : "mcnemar");
    const [a, b] = change.rows[0].label.names;
    const answer = label(change.subject);
    if (p !== null) {
      if (p < 0.05) say(`The answers of ${sameEn} changed, and the change is statistically significant (${pText(p)}).`, `تغيرت إجابات ${sameAr}، والتغير دال إحصائيًا (${pText(p)}).`);
      else notEnough("a change", "تغير", p);
      say(
        `“${answer}” is ${percent(value("share_change", "first_percent"))} in “${a}” and ${percent(value("share_change", "second_percent"))} in “${b}”.`,
        `نسبة «${answer}» هي ${percent(value("share_change", "first_percent"))} في «${a}» و${percent(value("share_change", "second_percent"))} في «${b}».`,
      );
    }
    foot("The percentages in the first table are within each row. The difference is first minus second.", "النسب في الجدول الأول محسوبة داخل كل صف. والفرق هو الأول ناقص الثاني.");
    if (exact) foot("Fewer than 25 people changed their answer, so the sentence uses the exact test.", "عدد من غيّروا إجابتهم أقل من 25، لذلك تعتمد الجملة على الاختبار الدقيق.");
  }
  return { paragraphs, footnotes };
}
