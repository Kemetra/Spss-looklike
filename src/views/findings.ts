import { withoutEmptyIntervals } from "./emptyInterval";
import { studyDesignText } from "../i18n/studyDesign";
import { chanceIn, intervalDecides, sayLevelIn } from "./chosenSettings";
import { changeTable, isModeratedMediation } from "./moderatedMediation";
import { isMust } from "./strongerReport";
import type { AnalysisKind, DataAnalysisResult, ResultTable } from "../types/dataAnalysis";
import { comparedWith } from "./factorWords";
import { fairSteps, groupName } from "./fairReport";
import { arrowTests, groupsDoubt } from "./semGroupsReport";
import { formatNumber, formatP } from "./analysisReport";
import { laterRow } from "./laterReport";
import { manovaTerms } from "./manovaReport";
import { mixedRow } from "./moreReport";
import { byFormula, keepsEveryone } from "./everyoneCounts";
import { isOrdered } from "./orderedAnswers";
import { pairDifferences, rolesIn, sayPairLink } from "./pairLinksReport";
import { pairsOf, pairsTable, type PairFound } from "./pairs";
import { withheldBy, withheldFrom, type Reason, type Withheld } from "./studyDesign";
import { hasImpossibleSolution } from "./semReport";
import { openBy } from "./unsettled";
import { inOneRow } from "./testsReport";
import { words } from "./thesisNumbers";

/** A statistic breaks between its parts, not inside one. */
export const unbroken = (stat: string) => stat.replace(/ ([=<>≤≥]) /g, "\u00a0$1\u00a0").replace(/\((\d+), /g, "($1,\u00a0");

/** What a saved result says about one question: the numbers that a decision about a hypothesis rests on. */
export interface Finding {
  key: string;
  /** What was compared or related, in the names of the columns. */
  label: string;
  /** "t(111.712) = -0.213, p = .831" */
  stat: string;
  /** p < .05, or an interval that leaves out zero. */
  clear: boolean;
  /** Why it is no evidence, clear or not. */
  withheld?: Withheld;
  /** By the rules of today it would not be settled. The result is older, so it keeps its verdict. */
  openToday?: true;
  /** 1: together, or the first is higher. -1: the opposite. 0: the test has no direction. */
  sign: -1 | 0 | 1;
  /** What the signs -1 and 1 mean here; null when there is no direction. */
  directions: [negative: string, positive: string] | null;
  names: string[];
  /** Two findings with the same text answer the same question, perhaps by different tests. */
  about: string;
  /** Used when the text of the hypothesis does not point at another one. */
  main: boolean;
  /** The size of the effect, such as "d = -0.040", where the statistic alone does not tell it. */
  size?: string;
  /** The 95% interval of the difference, the relationship or the slope. */
  interval?: string;
  /** For three groups or more: who they are, and every pair of them. */
  groups?: { all: { key: string; name: string }[]; pairs: PairFound[] };
  /** The difference of a relationship between the two people of a pair. */
  between?: true;
}

type Locale = "ar" | "en";
type Pair = readonly [en: string, ar: string];

const TESTS: Record<string, Pair> = {
  descriptives: ["Descriptive statistics: means, standard deviations, counts and percentages", "الإحصاء الوصفي: المتوسطات والانحرافات المعيارية والتكرارات والنسب"],
  item_table: ["Means, standard deviations and relative weights of the items", "المتوسطات والانحرافات المعيارية والأوزان النسبية للفقرات"],
  reliability: ["Cronbach's alpha", "معامل ألفا كرونباخ"],
  welch: ["Welch's t-test for two independent samples", "اختبار ت لعينتين مستقلتين بطريقة ولش"],
  welch_anova: ["Welch's one-way analysis of variance, with Games-Howell comparisons", "تحليل التباين الأحادي بطريقة ولش، ومقارنات جيمس-هاول البعدية"],
  mann_whitney: ["Mann-Whitney test", "اختبار مان ويتني"],
  kruskal: ["Kruskal-Wallis test, with Dunn's comparisons", "اختبار كروسكال واليس، ومقارنات دن البعدية"],
  pearson: ["Pearson correlation", "معامل ارتباط بيرسون"],
  spearman: ["Spearman correlation", "معامل ارتباط سبيرمان"],
  kendall: ["Kendall's tau-b correlation", "معامل ارتباط كندال (تاو-ب)"],
  simple: ["Simple linear regression", "الانحدار الخطي البسيط"],
  multiple: ["Multiple linear regression", "الانحدار الخطي المتعدد"],
  logistic: ["Binary logistic regression", "الانحدار اللوجستي الثنائي"],
  two_way: ["Two-way analysis of variance (Type III sums of squares)", "تحليل التباين الثنائي (مجموع المربعات من النوع الثالث)"],
  ancova: ["Analysis of covariance (ANCOVA)", "تحليل التباين المصاحب (ANCOVA)"],
  two_way_ancova: ["Two-way analysis of covariance (ANCOVA)", "تحليل التباين المصاحب الثنائي (ANCOVA)"],
  find_factors: ["Exploratory factor analysis", "التحليل العاملي الاستكشافي"],
  components: ["Principal component analysis", "تحليل المكونات الأساسية"],
  kappa: ["Cohen's kappa for the agreement of two raters", "معامل كابا كوهين لاتفاق محكمَين"],
  weighted_kappa: ["Weighted kappa for the agreement of two raters", "معامل كابا الموزون لاتفاق محكمَين"],
  fleiss: ["Fleiss' kappa for the agreement of several raters", "معامل كابا فليس لاتفاق عدة محكمين"],
  kendall_w: ["Kendall's coefficient of concordance (W)", "معامل اتفاق كندال (W)"],
  icc: ["Intraclass correlation (two-way model, absolute agreement)", "معامل الارتباط داخل الفئات (نموذج ثنائي الاتجاه، اتفاق مطلق)"],
  content_items: ["Content validity by the opinion of experts (CVI and CVR)", "صدق المحتوى برأي الخبراء (CVI وCVR)"],
  outcomes_two: ["Welch's t-test for each result, with the Holm correction for their number", "اختبار ت بطريقة ولش لكل نتيجة، مع تصحيح هولم لعددها"],
  outcomes_many: ["Welch's one-way analysis of variance for each result, with the Holm correction for their number", "تحليل التباين الأحادي بطريقة ولش لكل نتيجة، مع تصحيح هولم لعددها"],
  outcomes_relation: ["Pearson correlation with each result, with the Holm correction for their number", "معامل ارتباط بيرسون مع كل نتيجة، مع تصحيح هولم لعددها"],
  checkup: ["Checks of the assumptions of a linear regression, and of people with a strong effect on it", "فحص افتراضات الانحدار الخطي والأشخاص ذوي التأثير القوي فيه"],
  mediation: ["Mediation analysis by linear regression, with bootstrap intervals", "تحليل الوساطة بالانحدار الخطي، مع فترات ثقة بإعادة المعاينة"],
  moderation: ["Moderation analysis by linear regression with an interaction", "تحليل المتغير المعدِّل بالانحدار الخطي مع التفاعل"],
  pls: ["Partial least squares structural equation modelling (PLS-SEM)", "النمذجة بالمعادلات البنائية بطريقة المربعات الصغرى الجزئية (PLS-SEM)"],
  sem: ["Covariance-based structural equation modelling (CB-SEM), by maximum likelihood", "النمذجة بالمعادلات البنائية المعتمدة على التغاير (CB-SEM) بطريقة الأرجحية العظمى"],
  cfa: ["Confirmatory factor analysis (CFA), by maximum likelihood", "التحليل العاملي التوكيدي (CFA) بطريقة الأرجحية العظمى"],
  sem_ordered: ["Covariance-based structural equation modelling (CB-SEM) for ordered answers, by WLSMV", "النمذجة بالمعادلات البنائية المعتمدة على التغاير (CB-SEM) للإجابات المرتبة، بطريقة WLSMV"],
  cfa_ordered: ["Confirmatory factor analysis (CFA) for ordered answers, by WLSMV", "التحليل العاملي التوكيدي (CFA) للإجابات المرتبة، بطريقة WLSMV"],
  sem_everyone: ["Covariance-based structural equation modelling (CB-SEM), by full information maximum likelihood (FIML)", "النمذجة بالمعادلات البنائية المعتمدة على التغاير (CB-SEM) بالأرجحية العظمى من كل المعلومات (FIML)"],
  cfa_everyone: ["Confirmatory factor analysis (CFA), by full information maximum likelihood (FIML)", "التحليل العاملي التوكيدي (CFA) بالأرجحية العظمى من كل المعلومات (FIML)"],
  method_bias: ["Harman's single-factor test and full collinearity (common-method bias)", "اختبار هارمان للعامل الواحد وفحص التداخل الكامل (Common-method bias)"],
  fairness: ["Measurement invariance by multi-group confirmatory factor analysis", "تكافؤ القياس بالتحليل العاملي التوكيدي متعدد المجموعات (Measurement invariance)"],
  agreement: ["Polynomial regression with response surface analysis", "الانحدار كثير الحدود مع تحليل سطح الاستجابة"],
  turning: ["Regression with a turning point (threshold regression)", "الانحدار بنقطة تحول (Threshold regression)"],
  importance: ["Relative importance of the factors in a multiple linear regression (LMG)", "الأهمية النسبية للعوامل في الانحدار الخطي المتعدد (LMG)"],
  answer_signs: ["Checks for signs of answering without reading", "فحص علامات الإجابة من غير قراءة"],
  nested: ["Multilevel (mixed) model with a random average for each place, by REML", "النموذج متعدد المستويات بمتوسط عشوائي لكل مكان، بطريقة REML"],
  growth: ["Growth model: a mixed model with a random start and change for each person, by REML", "نموذج النمو: نموذج مختلط ببداية وتغير عشوائيين لكل شخص، بطريقة REML"],
  missing_answers: ["Linear regression after multiple imputation of the missing answers", "الانحدار الخطي بعد التعويض المتعدد للإجابات الناقصة"],
  profiles: ["Latent profile analysis", "تحليل البروفايل الكامن (Latent profile analysis)"],
  readers: ["Agreement of two people (Cohen's kappa)", "الاتفاق بين شخصين (معامل كابا لكوهين)"],
  steady_once: ["Reliability by McDonald's omega, split halves and Guttman's coefficients", "الثبات بمعامل أوميغا لماكدونالد والتجزئة النصفية ومعاملات جتمان"],
  steady_twice: ["Test-retest reliability: Pearson correlation and the intraclass correlation (ICC)", "الثبات بإعادة التطبيق: معامل ارتباط بيرسون ومعامل الارتباط داخل الفئات (ICC)"],
  manova: ["Multivariate analysis of variance (MANOVA), Pillai's trace", "تحليل التباين المتعدد (MANOVA) بأثر بيلاي"],
  manova_unequal: ["Multivariate comparison of groups with unequal spreads (Johansen's test)", "المقارنة المتعددة المتغيرات لمجموعات غير متساوية الانتشار (اختبار جوهانسن)"],
  mancova: ["Multivariate analysis of covariance (MANCOVA), Pillai's trace", "تحليل التباين المصاحب المتعدد (MANCOVA) بأثر بيلاي"],
  pair_links: ["Actor-partner model for pairs in different roles, with a t-test of each difference between the two (Satterthwaite) and the Holm correction", "نموذج الفاعل والشريك (Actor-partner) لأزواج بدورين مختلفين، مع اختبار ت لكل فرق بين الطرفين (Satterthwaite) وتصحيح هولم"],
  mixed_design: ["Mixed analysis of variance: groups by repeated measurements", "تحليل التباين المختلط: مجموعات في قياسات متكررة"],
  mixed_design_gg: ["Mixed analysis of variance: groups by repeated measurements (Greenhouse-Geisser)", "تحليل التباين المختلط: مجموعات في قياسات متكررة، بتصحيح جرينهاوس-جيسر"],
  blocks: ["Hierarchical multiple linear regression", "الانحدار الخطي المتعدد الهرمي"],
  partial: ["Partial Pearson correlation", "معامل ارتباط بيرسون الجزئي"],
  partial_ranks: ["Partial Spearman rank correlation", "معامل ارتباط سبيرمان الجزئي للرتب"],
  known_mean: ["One-sample t-test", "اختبار ت لعينة واحدة"],
  known_share: ["Exact binomial test", "اختبار ذات الحدين الدقيق"],
  many_choices: ["Counts of a question with several answers", "تكرارات سؤال متعدد الإجابات"],
  many_choices_groups: ["Chi-square test for each choice, with the Holm correction for their number", "اختبار مربع كاي لكل اختيار، مع تصحيح هولم لعددها"],
  ordered: ["Ordinal logistic regression (proportional odds)", "الانحدار اللوجستي الترتيبي (الأرجحيات المتناسبة)"],
  unordered: ["Multinomial logistic regression", "الانحدار اللوجستي متعدد الحدود"],
  count_nb: ["Negative binomial regression", "انحدار ذي الحدين السالب"],
  count_poisson: ["Poisson regression", "انحدار بواسون"],
  waiting_curves: ["Kaplan-Meier curves", "منحنيات كابلان-ماير"],
  waiting_groups: ["Kaplan-Meier curves with the log-rank test, and Cox regression", "منحنيات كابلان-ماير مع اختبار لوج-رانك، وانحدار كوكس"],
  waiting_logrank: ["Kaplan-Meier curves with the log-rank test", "منحنيات كابلان-ماير مع اختبار لوج-رانك"],
  waiting_cox: ["Kaplan-Meier curves and Cox regression", "منحنيات كابلان-ماير وانحدار كوكس"],
  who_left: ["Attrition analysis: the missing people beside those who answered (Welch's t-test and chi-square, with the Holm correction)", "تحليل التسرب: مقارنة الغائبين بمن أجابوا (اختبار ولش ومربع كاي، مع تصحيح هولم)"],
  who_late: ["Late respondents beside early ones (Welch's t-test and chi-square, with the Holm correction)", "مقارنة المتأخرين في الإجابة بالمبكرين (اختبار ولش ومربع كاي، مع تصحيح هولم)"],
  who_asked: ["Response rate, and chi-square for whether the groups answered equally often", "نسبة الاستجابة، ومربع كاي لتساوي المجموعات فيها"],
  who_population: ["Chi-square goodness of fit of the sample to the population", "مربع كاي لحسن مطابقة العينة للمجتمع"],
  weighted: ["Weighted averages and percentages, with errors by Taylor linearisation", "متوسطات ونسب بالأوزان، وأخطاؤها المعيارية بطريقة Taylor"],
  weighted_groups: ["Weighted comparison of the groups (Wald F test), with errors by Taylor linearisation", "مقارنة المجموعات بالأوزان (اختبار Wald F)، والأخطاء المعيارية بطريقة Taylor"],
  test_items: ["Item analysis: difficulty, discrimination and KR-20", "تحليل أسئلة الاختبار: الصعوبة والتمييز ومعامل KR-20"],
  preferences_rank: ["Friedman test, with the Plackett-Luce model for the strength of each option", "اختبار فريدمان، مع نموذج بلاكيت-لوس لقوة كل خيار"],
  preferences_some: ["Plackett-Luce model for the strength of each option", "نموذج بلاكيت-لوس لقوة كل خيار"],
  preferences_pairs: ["Paired comparisons (Bradley-Terry model)", "المقارنات الزوجية (نموذج برادلي-تيري)"],
  answer_map: ["Correspondence analysis, with Pearson's chi-square test", "تحليل المراسلات (Correspondence analysis)، مع اختبار مربع كاي لبيرسون"],
  trend_change: ["Interrupted time series: segmented regression with autocorrelated errors", "السلاسل الزمنية المتقطعة: انحدار مجزأ بأخطاء مترابطة عبر الزمن"],
  clusters: ["Cluster analysis (Ward's method and k-means)", "التحليل العنقودي (طريقة وارد ثم k-means)"],
  studies: ["Random-effects meta-analysis (REML, Knapp-Hartung)", "التحليل البعدي بنموذج الآثار العشوائية (REML, Knapp-Hartung)"],
  must_have: ["Necessary condition analysis (ceiling lines, with a permutation test)", "تحليل الشرط الضروري (NCA) باختبار التباديل"],
  recipes: ["Fuzzy-set qualitative comparative analysis (fsQCA)", "التحليل المقارن الكيفي بالمجموعات الضبابية (fsQCA)"],
  choices: ["Choice experiment: conditional logit model with errors by person", "تجربة الاختيار: نموذج اللوجيت الشرطي بأخطاء على مستوى الشخص"],
  joint_model: ["Two-stage meta-analytic structural equation modelling (random effects)", "نمذجة المعادلات البنائية للتحليل البعدي على مرحلتين (آثار عشوائية)"],
  published: ["Check of the numbers printed in a published study", "فحص الأرقام المنشورة في دراسة سابقة"],
  published_slopes: ["Multiple linear regression from a published correlation table", "الانحدار الخطي المتعدد من جدول ارتباط منشور"],
  theories: ["Comparison of two theories by the Bayes factor", "المقارنة بين نظريتين بمعامل بايز"],
  paired_test: ["Paired-samples t-test", "اختبار ت لعينتين مرتبطتين"],
  repeated_anova: ["Repeated-measures analysis of variance (Greenhouse-Geisser)", "تحليل التباين للقياسات المتكررة بتصحيح جرينهاوس-جيسر"],
  wilcoxon: ["Wilcoxon signed-rank test", "اختبار ويلكوكسون للرتب"],
  friedman: ["Friedman test", "اختبار فريدمان"],
  n_minus_1: ["Chi-square test (N-1)", "اختبار مربع كاي (N-1)"],
  pearson_chi2: ["Pearson's chi-square test", "اختبار مربع كاي لبيرسون"],
  fisher: ["Fisher's exact test", "اختبار فيشر الدقيق"],
  fisher_simulated: ["Fisher's exact test (simulated)", "اختبار فيشر الدقيق بالمحاكاة"],
  mcnemar: ["McNemar test", "اختبار ماكنيمار"],
  mcnemar_exact: ["Exact McNemar test", "اختبار ماكنيمار الدقيق"],
  shake: ["The main analysis beside every other defensible choice (multiverse analysis)", "التحليل الأساسي بجانب كل الاختيارات الأخرى المقبولة (Multiverse analysis)"],
  cause_map: ["Linear regression that holds the causes of a stated map constant", "الانحدار الخطي مع تثبيت الأسباب التي تحددها خريطة مفترضة"],
  prediction: ["Cross-validation of a linear regression", "التحقق المتقاطع لنموذج انحدار خطي"],
};
const BY_PLACE: Pair = [", with cluster-robust standard errors (CR2)", "، بأخطاء معيارية حسب المكان (CR2)"];
const ROBUST: Pair = [", with robust standard errors (HC3)", "، بأخطاء معيارية متينة (HC3)"];

export const find = (result: DataAnalysisResult, id: string) => result.tables.find((t) => t.id === id);
export function cell(t: ResultTable | undefined, row: number | string, column: string): number | null {
  const c = t?.columns.findIndex((x) => x.key === column) ?? -1;
  const r = typeof row === "number" ? t?.rows[row] : t?.rows.find((x) => x.label.key === row);
  return c < 0 ? null : (r?.cells[c] ?? null);
}
const noted = (result: DataAnalysisResult, code: string) => result.notes.some((n) => n.code === code);

/** The row of a table of tests for categories whose p-value leads, as on the result page. */
function leadingCategoryTest(result: DataAnalysisResult): string | null {
  const chi = find(result, "chi_square");
  if (chi) return (noted(result, "fisher_leads") ? chi.rows.find((r) => r.label.key.startsWith("fisher")) : chi.rows[0])?.label.key ?? null;
  return find(result, "mcnemar") ? (noted(result, "exact_leads") ? "mcnemar_exact" : "mcnemar") : null;
}

/** The names of the columns that a comparison of groups holds constant. */
const heldConstant = (result: DataAnalysisResult) =>
  (find(result, "between_effects")?.rows ?? []).flatMap((r) => (r.label.names.length === 1 && ![result.group, result.second].includes(r.label.names[0]) ? r.label.names : []));

/** The names of the tests, for whoever keeps something beside each of them. */
export const TEST_KEYS = Object.keys(TESTS);

/** The key of the test behind a result, in `TESTS`; null for an analysis that has no name here yet. */
export function testKey(result: DataAnalysisResult): string | null {
  const factors = (find(result, "coefficients")?.rows.length ?? 0) - 1;
  const own = ["welch_anova", "mann_whitney", "kruskal", "paired_test", "repeated_anova", "wilcoxon", "friedman"].find((id) => find(result, id));
  const judged = ["fleiss", "kendall_w", "icc", "content_items"].find((id) => find(result, id));
  const key =
    result.analysis === "steadiness" ? (find(result, "twice") ? "steady_twice" : "steady_once")
      : result.analysis === "mixed_design" ? (find(result, "mixed_mauchly") ? "mixed_design_gg" : "mixed_design")
      : result.analysis === "manova" ? (manovaTerms(result).some((t) => t.held) ? "mancova" : manovaTerms(result).some((t) => t.lead === t.welch) ? "manova_unequal" : "manova")
      : result.analysis === "partial" ? (result.method === "spearman" ? "partial_ranks" : "partial")
      : result.analysis === "known_number" ? (find(result, "known_share") ? "known_share" : "known_mean")
      : result.analysis === "many_choices" ? (find(result, "choice_tests") ? "many_choices_groups" : "many_choices")
      : result.analysis === "many_answers" ? (find(result, "ordered_coefficients") ? "ordered" : "unordered")
      : result.analysis === "counts" ? (noted(result, "leads_poisson") ? "count_poisson" : "count_nb")
      : result.analysis === "waiting" ? (find(result, "logrank") ? (find(result, "cox_model") ? "waiting_groups" : "waiting_logrank") : find(result, "cox_model") ? "waiting_cox" : "waiting_curves")
      : result.analysis === "who_missing" ? `who_${result.more?.task ?? "left"}`
      : result.analysis === "weighted" ? (find(result, "weighted_tests") ? "weighted_groups" : "weighted")
      : result.analysis === "preferences" ? (cell(find(result, "prefer_test"), "friedman", "p") !== null ? "preferences_rank" : find(result, "rank_summary") ? "preferences_some" : "preferences_pairs")
      : find(result, "meta_model") ? "studies"
      : find(result, "joint_paths") ? "joint_model"
      : result.analysis === "raters"
      ? (judged ?? (result.rating?.task === "ordered" ? "weighted_kappa" : "kappa"))
      : result.analysis === "outcomes"
      ? find(result, "outcome_relations") ? "outcomes_relation" : cell(find(result, "outcome_tests"), 0, "t") === null ? "outcomes_many" : "outcomes_two"
      :
    result.analysis === "compare_groups" && !own
      ? "welch"
      : result.analysis === "compare_groups" || result.analysis === "repeated"
        ? own
        : result.analysis === "correlation"
          ? result.method
          : result.analysis === "regression"
            ? factors > 1 ? "multiple" : "simple"
            : result.analysis === "ask"
              ? (result.question?.others.length ?? 0) > 0 ? "multiple" : "simple"
              : result.analysis === "sem"
                ? `${result.structure?.paths.length ? "sem" : "cfa"}${isOrdered(result) ? "_ordered" : keepsEveryone(result) ? "_everyone" : ""}`
                : result.analysis === "factorial"
                ? !result.second ? "ancova" : heldConstant(result).length > 0 ? "two_way_ancova" : "two_way"
                : result.analysis === "find_factors"
                ? result.factoring?.extraction === "components" ? "components" : "find_factors"
                : find(result, "published_slopes")
                  ? "published_slopes"
                  : (leadingCategoryTest(result) ?? result.analysis);
  return key && TESTS[key] ? key : null;
}

/** Whether robust standard errors were asked for, in an analysis that uses them. */
export const isRobust = (result: DataAnalysisResult) =>
  result.robust === true && ["regression", "blocks", "moderation", "mediation", "ask", "agreement", "factorial", "checkup"].includes(result.analysis);

/** Whether errors that take each place as one piece stand beside those of the model. */
export const hasErrorsByPlace = (result: DataAnalysisResult) => result.analysis === "nested" && find(result, "nested_by_place") !== undefined;

/** A test in words, by its key. */
export const nameOfTest = (key: string, locale: Locale): string => TESTS[key]?.[locale === "ar" ? 1 : 0] ?? "";

/** The test behind a result, in words. */
export function testName(given: DataAnalysisResult, locale: Locale): string | null {
  // All results of a table that is put together come from one test.
  const result = given.joined?.sources[0].result ?? given;
  const key = testKey(result);
  if (!key) return null;
  const at = locale === "ar" ? 1 : 0;
  return TESTS[key][at] + (isRobust(result) ? ROBUST[at] : hasErrorsByPlace(result) ? BY_PLACE[at] : "");
}

/** How many people stand behind the pairs of a correlation, the fewest and the most, where that is not the same for all of them. */
export function pairCounts(result: DataAnalysisResult): [least: number, most: number] | null {
  const t = result.analysis === "correlation" ? find(result, "correlation_pairs") : undefined;
  const counts = (t?.rows ?? []).flatMap((_, i) => cell(t, i, "n") ?? []);
  const [least, most] = [Math.min(...counts), Math.max(...counts)];
  return counts.length > 0 && least < most ? [least, most] : null;
}

/** The fewest and the most people behind a column of a description, which leaves nobody out of one column for a gap in another. Null where everybody answered all. */
export function columnCounts(result: DataAnalysisResult): [least: number, most: number] | null {
  if (result.analysis !== "descriptives") return null;
  const averages = find(result, "descriptives");
  const answers = find(result, "statistics");
  const counts = [...(averages?.rows ?? []).flatMap((_, i) => cell(averages, i, "n") ?? []), ...(answers?.rows.find((r) => r.label.key === "valid")?.cells ?? []).flatMap((x) => (typeof x === "number" ? [x] : []))];
  const [least, most] = [Math.min(...counts), Math.max(...counts)];
  return counts.length > 0 && least < result.rowsTotal ? [least, most] : null;
}

/** The fewest and the most people where the parts of one result have different numbers of them. */
export function countRange(result: DataAnalysisResult): [least: number, most: number] | null {
  const each = columnCounts(result);
  return pairCounts(result) ?? (each && each[0] < each[1] ? each : null);
}

/** Whether an answer is missing somewhere in a result, also where nobody was left out as a whole. */
export const hasGaps = (result: DataAnalysisResult): boolean => result.rowsUsed < result.rowsTotal || pairCounts(result) !== null || columnCounts(result) !== null;

/** The number of people of a result as it is written after "n =". */
export function peopleOf(result: DataAnalysisResult, locale: Locale): string {
  const range = countRange(result);
  if (!range) return String(columnCounts(result)?.[0] ?? result.rowsUsed);
  return locale === "ar" ? `من ${range[0]} إلى ${range[1]}` : `${range[0]} to ${range[1]}`;
}

/** The letters that stand for the effect sizes of the tests. */
export const SIZES: Record<string, string> = {
  cohen_d: "d",
  cohen_dz: "dz",
  eta_squared: "η²",
  partial_eta_squared: "ηp²",
  epsilon_squared: "ε²",
  rank_biserial: "r_rb",
  matched_rank_biserial: "r_rb",
  kendall_w: "W",
  cramer_v: "V",
};

const signOf = (v: number | null): -1 | 0 | 1 => (v === null || v === 0 ? 0 : v > 0 ? 1 : -1);

export function findingsOf(given: DataAnalysisResult, locale: Locale): Finding[] {
  const result = withoutEmptyIntervals(given);
  const ar = locale === "ar";
  const L = (en: string, arabic: string) => (ar ? arabic : en);
  const quote = (s: string) => (ar ? `«${s}»` : `“${s}”`);
  const arrow = ar ? " \u200f←\u200f " : " \u200e→\u200e ";
  const route = (names: string[]) => (ar ? "\u200f" : "\u200e") + names.join(arrow);
  const ltr = (s: string) => (ar ? `\u200e${s}\u200e` : s);
  const outcome = result.outcome ?? "";
  const out: Finding[] = [];
  const together: [string, string] = [L("They move in opposite directions", "علاقة عكسية"), L("They go up together", "علاقة طردية")];

  /** "t(12) = 2.1": the statistic, its degrees of freedom and its value. */
  const part = (name: string, key: string, value: number | null, df: (number | null)[] = []) =>
    value === null ? null : `${name}${df.length > 0 && df.every((d) => d !== null) ? `(${df.map((d) => formatNumber("df", d)).join(", ")})` : ""} = ${formatNumber(key, value)}`;
  const pPart = (p: number) => (/^[<>]/.test(formatP(p)) ? `p ${formatP(p)}` : `p = ${formatP(p)}`);
  const stat = (...parts: (string | null)[]) => ltr(parts.filter(Boolean).join(", "));

  const add = (f: Omit<Finding, "about" | "main" | "sign" | "directions"> & Partial<Finding>) => {
    const sign = f.directions ? (f.sign ?? 0) : 0;
    out.push({ about: [result.analysis, ...f.names].join("|"), main: true, ...f, sign, directions: f.directions ?? null });
  };
  const byP = (p: number | null, f: Omit<Parameters<typeof add>[0], "clear" | "stat">, ...parts: (string | null)[]) => {
    if (p !== null) add({ ...f, clear: p < 0.05, stat: stat(...parts, pPart(p)) });
  };
  /** "95% CI [-0.346, 0.279]", with the name and the value of what it belongs to where the statistic does not hold them. */
  const ci = (t: ResultTable | undefined, row: number | string, key: string, of: { name: string; column: string } | null = null, [low, high] = ["ci_low", "ci_high"]) => {
    const [from, to, value] = [cell(t, row, low), cell(t, row, high), of && cell(t, row, of.column)];
    if (from === null || to === null) return {};
    const range = ltr(`95% CI [${formatNumber(key, from)}, ${formatNumber(key, to)}]`);
    return { interval: of && value !== null ? `${of.name} ${ltr(formatNumber(key, value))}${L(", ", "، ")}${range}` : range };
  };
  const gap = { name: L("difference", "الفرق"), column: "diff" };
  /** The effect size of the main test, from its own table. */
  const mainSize = (): { size?: string } => {
    const t = find(result, "effect_size");
    const texts = t?.rows.flatMap(({ label }, i) => {
      const v = cell(t, i, "value");
      return v === null || !SIZES[label.key] ? [] : [`${SIZES[label.key]} = ${formatNumber(label.key, v)}`];
    });
    return texts && texts.length > 0 ? { size: ltr(texts.join(", ")) } : {};
  };
  /** Its interval, for a test that has no difference in the units of the answers. A result saved by an older version may have none. */
  const sizeRange = () => {
    const t = find(result, "effect_size");
    return ci(t, 0, t?.rows[0]?.label.key ?? "value");
  };
  /** "ηp² = 0.14, 95% CI [0.03, 0.25]": an effect size in the row of its test. */
  const sizePart = (name: string, key: string, t: ResultTable | undefined, row: number | string) => {
    const [value, from, to] = [key, "effect_low", "effect_high"].map((c) => cell(t, row, c));
    const shown = part(name, key, value);
    return shown === null || from === null || to === null ? shown : `${shown}, 95% CI [${formatNumber(key, from)}, ${formatNumber(key, to)}]`;
  };
  const several = (all: { key: string; name: string }[], pairs: PairFound[]) => (all.length > 2 && pairs.length > 0 ? { groups: { all, pairs } } : {});
  const groupsOf = (id: string) => find(result, id)?.rows.filter((r) => r.label.names.length > 0).map((r) => ({ key: r.label.key, name: r.label.names.join(" - ") })) ?? [];
  const byInterval = (t: ResultTable, i: number, low: string, high: string, f: Omit<Parameters<typeof add>[0], "clear" | "stat" | "sign">, size: "b" | "beta" | "r" = "b") => {
    const [b, from, to] = [size, low, high].map((c) => cell(t, i, c));
    if (b === null || from === null || to === null) return;
    const range = `[${formatNumber("b", from)}, ${formatNumber("b", to)}]`;
    add({ ...f, sign: signOf(b), clear: from > 0 || to < 0, stat: ltr(`${{ b: "B", beta: "β", r: "r" }[size]} = ${formatNumber("b", b)}, 95% CI ${range}`) });
  };
  const namesOf = (id: string) => find(result, id)?.rows.map((r) => r.label.names.join(" - ")).filter(Boolean) ?? [];
  const higher = (a: string, b: string): [string, string] => [L(`${quote(b)} is higher`, `${quote(b)} أعلى`), L(`${quote(a)} is higher`, `${quote(a)} أعلى`)];
  const effect = cell(find(result, "effect_size"), 0, "value");

  /** What the line of one factor says about the others. With one factor in the model there is nothing to hold constant. */
  const held = (t: ResultTable | undefined) => {
    // "V4=2" and "V4|V4=3" are two groups of one factor.
    const factors = new Set(t?.rows.flatMap((r) => (r.label.key.endsWith("constant") ? [] : [r.label.key.split(/[=|]/)[0]])));
    return factors.size > 1 ? L(", the other factors held constant", "، بتثبيت باقي العوامل") : "";
  };
  /** One line of a linear model: a quantity, or a group against the group it is compared with. `spare`: the degrees of freedom of its t. */
  const oneFactor = (t: ResultTable, i: number, spare: number | null) => {
    const { key, names } = t.rows[i].label;
    const [name, b] = [names.join(" - "), cell(t, i, "b")];
    const base = key.includes("=") ? comparedWith(result, key) : undefined;
    const what = base === undefined ? quote(name) : L(`${quote(name)} against ${quote(base)}`, `${quote(name)} مقابل ${quote(base)}`);
    const label = base === undefined ? L(`${what} with ${quote(outcome)}`, `${what} مع ${quote(outcome)}`) : `${quote(outcome)}: ${what}`;
    byP(cell(t, i, "p"), { key: `factor:${key}`, names: [name, outcome], main: false, label: `${label}${held(t)}`, sign: signOf(b), directions: base === undefined ? together : higher(names.at(-1)!, base), ...ci(t, i, "b") }, part("B", "b", b), part("t", "t", cell(t, i, "t"), [spare]));
  };
  /** A category with several groups, tested as one factor. */
  const wholeFactors = (id: string) => {
    const t = find(result, id);
    t?.rows.forEach((row, i) => {
      if ((cell(t, i, "df1") ?? 1) < 2) return;
      const name = row.label.names.join(" - ");
      byP(cell(t, i, "p"), { key: `whole:${row.label.key}`, names: [name, outcome], main: false, label: `${L(`${quote(name)} as a whole with ${quote(outcome)}`, `${quote(name)} ككل مع ${quote(outcome)}`)}${held(t)}` }, part("F", "f", cell(t, i, "f"), [cell(t, i, "df1"), cell(t, i, "df2")]), part("sr²", "r2", cell(t, i, "r2_alone")));
    });
  };

  if (result.analysis === "compare_groups") {
    const groups = namesOf(find(result, "group_stats") ? "group_stats" : "group_ranks");
    const [a = "", b = ""] = groups;
    const two = { key: "groups", names: [outcome, result.group ?? "", ...groups], label: L(`${outcome}: ${a} against ${b}`, `${outcome}: ${a} مقابل ${b}`), directions: higher(a, b), ...mainSize() };
    const many = { key: "groups", names: [outcome, result.group ?? "", ...groups], label: L(`${outcome} by ${result.group}`, `${outcome} حسب ${result.group}`), ...mainSize(), ...several(groupsOf(find(result, "group_stats") ? "group_stats" : "group_ranks"), pairsOf(pairsTable(result))) };
    const [t, welch, ranks, kruskal] = ["t_test", "welch_anova", "mann_whitney", "kruskal"].map((id) => find(result, id));
    if (t) byP(cell(t, 0, "p"), { ...two, sign: signOf(cell(t, 0, "diff")), ...ci(t, 0, "diff", gap) }, part("t", "t", cell(t, 0, "t"), [cell(t, 0, "df")]));
    if (welch) byP(cell(welch, 0, "p"), { ...many, ...sizeRange() }, part("F", "f", cell(welch, 0, "f"), [cell(welch, 0, "df1"), cell(welch, 0, "df2")]));
    if (ranks) byP(cell(ranks, 0, "p_exact") ?? cell(ranks, 0, "p"), { ...two, sign: signOf(effect), ...sizeRange() }, part("U", "u", cell(ranks, 0, "u")), part("Z", "z", cell(ranks, 0, "z")));
    if (kruskal) byP(cell(kruskal, 0, "p"), { ...many, ...sizeRange() }, part("H", "h", cell(kruskal, 0, "h"), [cell(kruskal, 0, "df")]));
  }

  if (result.analysis === "repeated") {
    const names = namesOf(find(result, "repeated_stats") ? "repeated_stats" : "repeated_medians");
    const [a = "", b = ""] = names;
    const [en, own] = inOneRow(result);
    const two = { key: "same_people", names, label: L(`${a} against ${b}, ${en}`, `${a} مقابل ${b} عند ${own}`), directions: higher(a, b), ...mainSize() };
    const many = { key: "same_people", names, label: L(`${names.join(", ")}, ${en}`, `${names.join("، ")} عند ${own}`), ...mainSize(), ...several(groupsOf(find(result, "repeated_stats") ? "repeated_stats" : "repeated_medians"), pairsOf(pairsTable(result))) };
    const [paired, anova, wilcoxon, friedman] = ["paired_test", "repeated_anova", "wilcoxon", "friedman"].map((id) => find(result, id));
    if (paired) byP(cell(paired, 0, "p"), { ...two, sign: signOf(cell(paired, 0, "diff")), ...ci(paired, 0, "diff", gap) }, part("t", "t", cell(paired, 0, "t"), [cell(paired, 0, "df")]));
    const gg = "greenhouse_geisser";
    if (anova) byP(cell(anova, gg, "p"), { ...many, ...sizeRange() }, part("F", "f", cell(anova, gg, "f"), [cell(anova, gg, "df1"), cell(anova, gg, "df2")]));
    if (wilcoxon) byP(cell(wilcoxon, 0, "p_exact") ?? cell(wilcoxon, 0, "p"), { ...two, sign: signOf(effect), ...sizeRange() }, part("Z", "z", cell(wilcoxon, 0, "z")));
    if (friedman) byP(cell(friedman, 0, "p"), { ...many, ...sizeRange() }, part("χ²", "chi2", cell(friedman, 0, "chi2"), [cell(friedman, 0, "df")]));
  }

  if (result.analysis === "association") {
    const row = leadingCategoryTest(result);
    const t = find(result, "chi_square") ?? find(result, "mcnemar");
    const change = find(result, "share_change")?.rows[0]?.label.names;
    const names = change ?? [outcome, result.group ?? ""];
    if (row) byP(cell(t, row, "p"), { key: "categories", names, label: names.map(quote).join(" × "), ...mainSize(), ...sizeRange() }, part("χ²", "chi2", cell(t, row, "chi2"), [cell(t, row, "df")]));
  }

  if (result.analysis === "correlation") {
    const t = find(result, "correlation_pairs");
    const col = t?.columns.some((c) => c.key === "p_holm") ? "p_holm" : "p";
    t?.rows.forEach((row, i) => {
      const [r, n] = [cell(t, i, "r"), cell(t, i, "n")];
      const names = row.label.names;
      byP(cell(t, i, col), { key: row.label.key, names, about: ["correlation", ...[...names].sort()].join("|"), label: names.map(quote).join(L(" and ", " و")), sign: signOf(r), directions: together, ...ci(t, i, "r") }, part({ kendall: "τb", spearman: "ρ" }[result.method as string] ?? "r", "r", r, n === null || result.method === "kendall" ? [] : [n - 2]), result.method === "kendall" ? part("n", "n", n) : null);
    });
  }

  if (result.analysis === "regression") {
    const [test, t] = [find(result, result.robust ? "robust_test" : "anova"), find(result, "coefficients")];
    const f = result.robust ? [cell(test, 0, "df1"), cell(test, 0, "df2")] : [cell(test, 0, "df"), cell(test, 1, "df")];
    const factors = t?.rows.filter((r) => r.label.key !== "constant") ?? [];
    byP(cell(test, 0, "p"), { key: "model", names: [outcome, ...factors.flatMap((r) => r.label.names)], label: L(`All factors together with ${quote(outcome)}`, `كل العوامل معًا مع ${quote(outcome)}`) }, part("F", "f", cell(test, 0, "f"), f), part("R²", "r2", cell(find(result, "model"), 0, "r2")));
    wholeFactors("factor_shares");
    t?.rows.forEach((row, i) => {
      if (row.label.key === "constant") return;
      oneFactor(t, i, f[1]);
    });
  }

  if (isModeratedMediation(result)) {
    const products = find(result, "interaction");
    products?.rows.forEach((row, i) => {
      const [from, by, to] = row.label.names;
      byP(cell(products, i, "p"), { key: `moderation:${row.label.key}`, names: row.label.names, main: false, label: L(`The relationship of ${quote(from)} with ${quote(to)} changes with ${quote(by)}`, `تغير علاقة ${quote(from)} بـ${quote(to)} حسب ${quote(by)}`) }, part("F", "f", cell(products, i, "f"), [cell(products, i, "df1"), cell(products, i, "df2")]), part("ΔR²", "r2_change", cell(products, i, "r2_change")));
    });
    const changes = changeTable(result);
    const by = quote(result.model?.moderator ?? "");
    changes?.rows.forEach((row, i) => {
      const names = row.label.names;
      byInterval(changes, i, "boot_low", "boot_high", { key: `change:${row.label.key}`, names: [...names, result.model?.moderator ?? ""], label: L(`The indirect relationship ${route(names)} changes with ${by}`, `تغير العلاقة غير المباشرة ${route(names)} حسب ${by}`) });
    });
  } else if (result.analysis === "mediation") {
    const [t, effects] = [find(result, "indirect"), find(result, "effects")];
    t?.rows.forEach((row, i) => {
      const names = row.label.names;
      byInterval(t, i, "boot_low", "boot_high", { key: `indirect:${row.label.key}`, names, main: names.length > 0, label: names.length > 0 ? L(`Indirect: ${route(names)}`, `غير مباشرة: ${route(names)}`) : L("All indirect routes together", "كل المسارات غير المباشرة معًا"), directions: together });
    });
    const ends = [result.model?.focal ?? "", outcome];
    for (const [key, label] of [["total_effect", L("Total relationship", "العلاقة الكلية")], ["direct_effect", L("Direct relationship", "العلاقة المباشرة")]] as const) {
      const b = cell(effects, key, "b");
      byP(cell(effects, key, "p"), { key, names: ends, main: false, about: `mediation|${key}|${ends.join("|")}`, label: `${label}: ${route(ends)}`, sign: signOf(b), directions: together, ...ci(effects, key, "b") }, part("B", "b", b), part("t", "t", cell(effects, key, "t")));
    }
  }

  if (result.analysis === "moderation" && result.model?.moderator) {
    const t = find(result, "interaction");
    const { focal, moderator } = result.model;
    byP(cell(t, 0, "p"), { key: "interaction", names: [focal, moderator, outcome], label: L(`The relationship of ${quote(focal)} with ${quote(outcome)} changes with ${quote(moderator)}`, `تغير علاقة ${quote(focal)} بـ${quote(outcome)} حسب ${quote(moderator)}`) }, part("F", "f", cell(t, 0, "f"), [cell(t, 0, "df1"), cell(t, 0, "df2")]), part("ΔR²", "r2_change", cell(t, 0, "r2_change")));
  }

  if (result.analysis === "pls") {
    const [direct, indirect, groups] = ["pls_paths", "pls_indirect", "pls_group_paths"].map((id) => find(result, id));
    direct?.rows.forEach((row, i) => {
      const b = cell(direct, i, "b");
      byP(cell(direct, i, "p"), { key: `path:${row.label.key}`, names: row.label.names, label: route(row.label.names), sign: signOf(b), directions: together, ...ci(direct, i, "b", null, ["boot_low", "boot_high"]) }, part("β", "b", b), part("t", "t", cell(direct, i, "t")));
    });
    const changes = find(result, "pls_moderation");
    changes?.rows.forEach((row, i) => {
      const [from, by, to] = row.label.names;
      byP(cell(changes, i, "p"), { key: `moderation:${row.label.key}`, names: row.label.names, label: L(`The relationship of ${quote(from)} with ${quote(to)} changes with ${quote(by)}`, `تغير علاقة ${quote(from)} بـ${quote(to)} حسب ${quote(by)}`), ...ci(changes, i, "b", null, ["boot_low", "boot_high"]) }, part("β", "b", cell(changes, i, "b")), part("t", "t", cell(changes, i, "t")));
    });
    indirect?.rows.forEach((row, i) => {
      const found = { key: `indirect:${row.label.key}`, names: row.label.names, main: false, label: L(`Indirect: ${route(row.label.names)}`, `غير مباشرة: ${route(row.label.names)}`), directions: together };
      const [b, p] = [cell(indirect, i, "b"), intervalDecides(result) ? null : chanceIn(result, "pls_indirect_boot", row.label.key)];
      if (p === null) byInterval(indirect, i, "boot_low", "boot_high", found);
      else byP(p, { ...found, sign: signOf(b), ...ci(indirect, i, "b", null, ["boot_low", "boot_high"]) }, part("β", "b", b));
    });
    groups?.rows.forEach((row, i) =>
      byP(cell(groups, i, "p_holm"), { key: `group:${row.label.key}`, names: [...row.label.names, result.group ?? ""], main: false, label: L(`Difference between the groups in: ${route(row.label.names)}`, `الفرق بين المجموعتين في: ${route(row.label.names)}`) }, part(L("difference", "الفرق"), "b", cell(groups, i, "difference"))),
    );
  }

  if (result.analysis === "sem") {
    const [direct, indirect, joined] = ["sem_paths", "sem_indirect", "sem_joined"].map((id) => find(result, id));
    // Answers taken as an order have the interval of the formula, and a p for each route.
    const ordered = byFormula(result);
    const ends: [string, string] = ordered ? ["ci_low", "ci_high"] : ["boot_low", "boot_high"];
    direct?.rows.forEach((row, i) => {
      const beta = cell(direct, i, "beta");
      const path = { key: `path:${row.label.key}`, names: row.label.names, label: route(row.label.names), directions: together };
      // The interval from repeated samples holds for answers that are not normal, and the usual P does not.
      const [low, high, p] = ["boot_low", "boot_high", "p"].map((c) => cell(direct, i, c));
      const clear = low === null || high === null || !intervalDecides(result) ? null : low > 0 || high < 0;
      if (clear !== null && clear !== ((p ?? 1) < 0.05)) byInterval(direct, i, "boot_low", "boot_high", path, "beta");
      else byP(cell(direct, i, "p"), { ...path, sign: signOf(beta), ...ci(direct, i, "beta", null, ends) }, part("β", "beta", beta), part("C.R.", "z", cell(direct, i, "z")));
    });
    // The intervals belong to the standardised values.
    indirect?.rows.forEach((row, i) => {
      const beta = cell(indirect, i, "beta");
      const found = { key: `indirect:${row.label.key}`, names: row.label.names, main: false, label: L(`Indirect: ${route(row.label.names)}`, `غير مباشرة: ${route(row.label.names)}`), directions: together };
      if (ordered) byP(cell(indirect, i, "p"), { ...found, sign: signOf(beta), ...ci(indirect, i, "beta", null, ends) }, part("β", "beta", beta), part("C.R.", "z", cell(indirect, i, "z")));
      else byInterval(indirect, i, "boot_low", "boot_high", found, "beta");
    });
    // The tests of the groups stand on equal loadings. Where those do not hold, they are no finding.
    if (!["impossible", "misfit", "loadings"].includes(groupsDoubt(result) ?? "")) {
      arrowTests(result).forEach((t) =>
        byP(t.p, { key: `group:${t.label.key}`, names: [...t.label.names, result.group ?? ""], main: false, label: L(`Difference between the groups in: ${route(t.label.names)}`, `الفرق بين المجموعات في: ${route(t.label.names)}`) }, part("Δχ²", "chi2", t.chi2, [t.df])),
      );
    }
    // With no arrows, the axes are only correlated. With arrows, such a pair is a part of the model, not its question.
    joined?.rows.forEach((row, i) => {
      const r = cell(joined, i, "r");
      // A correlation of two axes and an arrow between them, with other arrows beside it, are not one question.
      const pair = { key: `joined:${row.label.key}`, names: row.label.names, about: ["joined", ...[...row.label.names].sort()].join("|"), main: !direct, label: row.label.names.map(quote).join(L(" and ", " و")), directions: together };
      const [low, high, p] = ["boot_low", "boot_high", "p"].map((c) => cell(joined, i, c));
      const clear = low === null || high === null || !intervalDecides(result) ? null : low > 0 || high < 0;
      if (clear !== null && clear !== ((p ?? 1) < 0.05)) byInterval(joined, i, "boot_low", "boot_high", pair, "r");
      else byP(p, { ...pair, sign: signOf(r), ...ci(joined, i, "r", null, ends) }, part("r", "r", r), part("C.R.", "z", cell(joined, i, "z")));
    });
  }

  // Averages of the axes count only when the usual guides support comparing them.
  // From an impossible solution they are no evidence, which is said below.
  if (result.analysis === "fairness" && (fairSteps(result).averages || hasImpossibleSolution(result))) {
    for (const t of result.tables.filter((x) => x.id === "fair_means")) {
      const group = t.subject ? groupName(t.subject) : "";
      t.rows.forEach((row, i) => {
        const d = cell(t, i, "d");
        byP(cell(t, i, "p_holm") ?? cell(t, i, "p"), { key: `mean:${t.subject?.key ?? ""}:${row.label.key}`, names: row.label.names, label: L(`${quote(row.label.names.join(" "))}: ${quote(group)} against the first group`, `${quote(row.label.names.join(" "))}: ${quote(group)} مقارنة بالمجموعة الأولى`), sign: signOf(d), directions: [L("Lower", "أقل"), L("Higher", "أعلى")] }, part("d", "d", d), part("z", "z", cell(t, i, "z")));
      });
    }
  }

  if (result.analysis === "agreement" && result.model?.moderator) {
    const [tests, lines] = [find(result, "agreement_tests"), find(result, "agreement_lines")];
    const { focal: a, moderator: b } = result.model;
    const names = [a, b, outcome];
    const overall = cell(tests, "both_people", "p");
    // As on the result page: when the two columns together say nothing about the outcome, the lines are not read.
    const read = overall !== null && overall < 0.05;
    byP(overall, { key: "model", names, main: !read, label: L(`${quote(a)} and ${quote(b)} together with ${quote(outcome)}`, `${quote(a)} و${quote(b)} معًا مع ${quote(outcome)}`) }, part("F", "f", cell(tests, "both_people", "f"), [cell(tests, "both_people", "df1"), cell(tests, "both_people", "df2")]), part("R²", "r2", cell(tests, "both_people", "r2")));
    const line = (key: string, label: string, directions: [string, string], about = names, main = false) => {
      const v = cell(lines, key, "b");
      byP(cell(lines, key, "p"), { key, names: about, main, about: `agreement|${key}|${about.join("|")}`, label, sign: signOf(v), directions, ...ci(lines, key, "b") }, part("B", "b", v), part("t", "t", cell(lines, key, "t")));
    };
    if (read) {
      line("differ_curve", L(`${quote(outcome)} as ${quote(a)} and ${quote(b)} move apart`, `${quote(outcome)} كلما ابتعد ${quote(a)} عن ${quote(b)}`), [L("It is lower: agreement is better", "يقل: الاتفاق أفضل"), L("It is higher: agreement is worse", "يزيد: الاتفاق أسوأ")], names, true);
      line("differ_slope", L(`${quote(outcome)} by which of ${quote(a)} and ${quote(b)} is higher`, `${quote(outcome)} حسب الأعلى من ${quote(a)} و${quote(b)}`), [L(`Better when ${quote(b)} is higher`, `أعلى عندما يزيد ${quote(b)}`), L(`Better when ${quote(a)} is higher`, `أعلى عندما يزيد ${quote(a)}`)]);
      line("agree_slope", L(`${quote(outcome)} as ${quote(a)} and ${quote(b)} rise together`, `${quote(outcome)} كلما ارتفع ${quote(a)} و${quote(b)} معًا`), together);
      for (const [key, who, other] of [["first_alone", a, b], ["second_alone", b, a]]) {
        line(key, L(`${quote(who)} with ${quote(outcome)}, ${quote(other)} held constant`, `${quote(who)} مع ${quote(outcome)}، بتثبيت ${quote(other)}`), together, [who, outcome]);
      }
    }
  }

  if (result.analysis === "turning" && result.model) {
    const [point, slopes] = [find(result, "turning_point"), find(result, "turning_slopes")];
    const x = result.model.focal;
    const names = [x, outcome];
    const p = cell(point, 0, "p");
    const bent = p !== null && p < 0.05;
    byP(p, { key: "turning_point", names, label: L(`A turning point in the relationship of ${quote(x)} with ${quote(outcome)}`, `نقطة تحول في علاقة ${quote(x)} بـ${quote(outcome)}`) }, bent ? part(L("the point", "النقطة"), "mean", cell(point, 0, "value")) : null, part("F", "f", cell(point, 0, "f")));
    const parts: [string, string][] = bent ? [["before_turn", L("before the point", "قبل النقطة")], ["after_turn", L("after the point", "بعد النقطة")]] : [["whole_line", L("on the whole", "إجمالًا")]];
    for (const [key, where] of parts) {
      const b = cell(slopes, key, "b");
      byP(cell(slopes, key, "p"), { key, names, main: false, about: `turning|${key}|${names.join("|")}`, label: L(`${quote(x)} with ${quote(outcome)}, ${where}`, `${quote(x)} مع ${quote(outcome)}، ${where}`), sign: signOf(b), directions: together, ...ci(slopes, key, "b") }, part("B", "b", b), part("t", "t", cell(slopes, key, "t")));
    }
  }

  if (result.analysis === "importance") {
    const fit = find(result, "model_fit");
    const factors = find(result, "importance")?.rows.filter((r) => r.label.key !== "together").flatMap((r) => r.label.names) ?? [];
    byP(cell(fit, 0, "p"), { key: "model", names: [outcome, ...factors], label: L(`All factors together with ${quote(outcome)}`, `كل العوامل معًا مع ${quote(outcome)}`) }, part("F", "f", cell(fit, 0, "f"), [cell(fit, 0, "df1"), cell(fit, 0, "df2")]), part("R²", "r2", cell(fit, 0, "r2")));
  }

  if (result.analysis === "logistic") {
    const [omnibus, t] = [find(result, "omnibus"), find(result, "logit_coefficients")];
    const event = result.notes.find((n) => n.code === "event")?.detail.names[0] ?? "";
    const factors = t?.rows.filter((r) => r.label.key !== "constant" && !r.label.key.includes("|")) ?? [];
    byP(cell(omnibus, 0, "p"), { key: "model", names: [outcome, ...factors.flatMap((r) => r.label.names)], label: L(`All factors together with the answer ${quote(event)} in ${quote(outcome)}`, `كل العوامل معًا مع الإجابة ${quote(event)} في ${quote(outcome)}`) }, part("χ²", "chi2", cell(omnibus, 0, "chi2"), [cell(omnibus, 0, "df")]), part("Nagelkerke R²", "r2", cell(find(result, "logit_summary"), 0, "nagelkerke")));
    t?.rows.forEach((row, i) => {
      if (row.label.key === "constant") return;
      const [b, odds] = [cell(t, i, "b"), cell(t, i, "odds")];
      const name = row.label.names.join(" - ");
      const directions: [string, string] = [L(`${quote(event)} is less likely`, `احتمال ${quote(event)} أقل`), L(`${quote(event)} is more likely`, `احتمال ${quote(event)} أكبر`)];
      byP(
        cell(t, i, "p"),
        { key: `factor:${row.label.key}`, names: [name, outcome], main: false, label: `${L(`${quote(name)} with the answer ${quote(event)} in ${quote(outcome)}`, `${quote(name)} مع الإجابة ${quote(event)} في ${quote(outcome)}`)}${held(t)}`, ...(b !== null && { sign: signOf(b), directions }), ...ci(t, i, "odds", null, ["odds_low", "odds_high"]) },
        part("Wald χ²", "wald", cell(t, i, "wald"), [cell(t, i, "df")]),
        part(L("odds ratio", "نسبة الأرجحية"), "odds", odds),
      );
    });
  }

  if (result.analysis === "factorial") {
    const t = find(result, "between_effects");
    const error = cell(t, "error", "df");
    const held = heldConstant(result);
    const groups = [result.group, result.second].filter((g): g is string => Boolean(g));
    t?.rows.forEach((row, i) => {
      const names = row.label.names;
      if (names.length === 0) return;
      const both = names.length > 1;
      const own = both || groups.includes(names[0]);
      const constant = held.length > 0 && own ? L(`, ${held.map(quote).join(", ")} held constant`, `، بتثبيت ${held.map(quote).join(" و")}`) : "";
      const label = both
        ? L(`The difference in ${quote(outcome)} by ${quote(names[0])} changes with ${quote(names[1])}${constant}`, `تغير فرق ${quote(outcome)} حسب ${quote(names[0])} من فئة إلى أخرى في ${quote(names[1])}${constant}`)
        : own
          ? L(`${outcome} by ${names[0]}${constant}`, `${outcome} حسب ${names[0]}${constant}`)
          : L(`${quote(names[0])} with ${quote(outcome)}, inside the same group`, `${quote(names[0])} مع ${quote(outcome)} داخل المجموعة نفسها`);
      const pairs = own && !both ? pairsOf(pairsTable(result)).filter((x) => x.higher.key.startsWith(`${row.label.key}=`)) : [];
      const all = groupsOf("adjusted_means").filter((g) => g.key.startsWith(`${row.label.key}=`));
      const [a, b] = all;
      const way = all.length === 2 && pairs.length === 1 ? { sign: pairs[0].higher.key === a.key ? (1 as const) : (-1 as const), directions: higher(a.name, b.name) } : several(all, pairs);
      byP(cell(t, i, "p"), { key: `effect:${row.label.key}`, names: [outcome, ...names], main: own, label, ...way }, part("F", "f", cell(t, i, "f"), [cell(t, i, "df"), error]), sizePart("ηp²", "partial_eta2", t, i));
    });
  }

  if (result.analysis === "raters") {
    const judges = result.notes.filter((n) => n.code === "judge").map((n) => n.detail.names[0] ?? n.detail.key);
    const about = { key: "judges", names: judges, label: L(`Agreement of ${judges.map(quote).join(", ")}`, `اتفاق ${judges.map(quote).join("، ")}`) };
    const [kappa, fleiss, order, icc] = ["kappa", "fleiss", "kendall_w", "icc"].map((id) => find(result, id));
    const one = kappa ?? fleiss;
    if (one) byP(cell(one, 0, "p"), about, part("κ", "kappa", cell(one, 0, "kappa")), part("Z", "z", cell(one, 0, "z")));
    if (order) byP(cell(order, 0, "p"), about, part("W", "w", cell(order, 0, "w")), part("χ²", "chi2", cell(order, 0, "chi2"), [cell(order, 0, "df")]));
    if (icc) byP(cell(icc, 0, "p"), about, part("ICC", "icc", cell(icc, 0, "icc")), part("F", "f", cell(icc, 0, "f"), [cell(icc, 0, "df1"), cell(icc, 0, "df2")]));
  }

  if (result.analysis === "steadiness") {
    const t = find(result, "twice");
    const names = t?.rows[0]?.label.names ?? [];
    const r = cell(t, 0, "r");
    byP(cell(t, 0, "p"), { key: "twice", names, label: L(`${names.map(quote).join(" with ")}, the same people twice`, `${names.map(quote).join(" مع ")}، نفس الأشخاص مرتين`), sign: signOf(r), directions: together, ...ci(t, 0, "r") }, part("r", "r", r, [(cell(t, 0, "n") ?? 2) - 2]));
  }

  if (result.analysis === "mixed_design") {
    const [t, changes] = [find(result, "mixed_tests"), find(result, "mixed_changes")];
    const by = result.group ?? "";
    const times = (find(result, "mixed_levene")?.rows ?? []).flatMap((r) => r.label.names);
    const effects: [string, string, boolean][] = [
      ["times_groups", L(`The change over the times differs by ${quote(by)}`, `اختلاف التغير عبر المرات حسب ${quote(by)}`), true],
      ["times", L("The times, all groups together", "المرات، لكل المجموعات معًا"), false],
      ["groups", L(`The groups of ${quote(by)}, all times together`, `مجموعات ${quote(by)}، لكل المرات معًا`), false],
    ];
    const differences = find(result, "mixed_differences");
    const only = differences?.rows.length === 1 ? differences.rows[0].label.names : null;
    for (const [key, label, main] of effects) {
      const i = mixedRow(t, key);
      const way = main && only ? { sign: signOf(cell(differences, 0, "diff")), directions: [L(`${quote(only[3])} rose more`, `${quote(only[3])} ارتفعت أكثر`), L(`${quote(only[2])} rose more`, `${quote(only[2])} ارتفعت أكثر`)] as [string, string] } : {};
      byP(cell(t, i, "p"), { key: `effect:${key}`, names: [by, ...times], main, about: [result.analysis, key].join("|"), label, ...way }, part("F", "f", cell(t, i, "f"), [cell(t, i, "df1"), cell(t, i, "df2")]), sizePart("ηp²", "partial_eta2", t, i), main && only ? sizePart("d", "d", differences, 0) : null);
    }
    if (!only) {
      differences?.rows.forEach((row, i) => {
        const [from = "", to = "", one = "", other = ""] = row.label.names;
        byP(cell(differences, i, "p_holm"), { key: `difference:${row.label.key}`, names: [one, other, from, to], main: false, label: L(`${from} to ${to}: the change of ${one} against that of ${other}`, `من ${from} إلى ${to}: تغير ${one} مقابل تغير ${other}`), sign: signOf(cell(differences, i, "diff")), directions: higher(one, other) }, part("t", "t", cell(differences, i, "t"), [cell(differences, i, "df")]), sizePart("d", "d", differences, i));
      });
    }
    changes?.rows.forEach((row, i) => {
      const [group = "", from = "", to = ""] = row.label.names;
      byP(cell(changes, i, "p_holm"), { key: `change:${row.label.key}`, names: [group, from, to], main: false, label: L(`${group}: ${to} against ${from}`, `${group}: ${to} مقابل ${from}`), sign: signOf(cell(changes, i, "diff")), directions: higher(to, from), ...ci(changes, i, "diff", gap) }, part("t", "t", cell(changes, i, "t"), [cell(changes, i, "df")]));
    });
  }

  if (result.analysis === "manova") {
    const [tests, followed, stats] = ["manova_tests", "manova_follow", "manova_stats"].map((id) => find(result, id));
    const terms = manovaTerms(result);
    const constant = terms.filter((t) => t.held).map((t) => quote(t.names.join(" ")));
    const same = constant.length > 0 ? L(`, ${constant.join(", ")} held constant`, `، بتثبيت ${constant.join(" و")}`) : "";
    const results = terms[0]?.follow.map((f) => f.name) ?? [];
    for (const t of terms) {
      const [a, b] = t.names.map(quote);
      const label = t.held
        ? L(`${a} with the results taken together, inside the same group`, `${a} مع النتائج معًا داخل المجموعة نفسها`)
        : b
          ? L(`The difference by ${a} in the results taken together changes with ${b}${same}`, `تغير الفرق في النتائج معًا حسب ${a} من فئة إلى أخرى في ${b}${same}`)
          : L(`${results.join(", ")} taken together by ${a}${same}`, `${results.join(" و")} معًا حسب ${a}${same}`);
      byP(cell(tests, t.lead, "p"), { key: `effect:${t.key}`, names: [...t.names, ...results], main: !t.held, about: [result.analysis, t.key].join("|"), label },
        part("V", "value", cell(tests, t.lead, "value")), part("F", "f", cell(tests, t.lead, "f"), [cell(tests, t.lead, "df1"), cell(tests, t.lead, "df2")]), sizePart("ηp²", "partial_eta2", tests, t.lead));
      if (t.held) continue;
      for (const { row, name, welch, f, df1, df2, p } of t.follow) {
        // The averages say which of two groups is higher only where nothing else is in the model.
        const groups = terms.length === 1 ? (stats?.rows ?? []).flatMap((r, i) => (r.label.names[1] === name ? [{ name: r.label.names[0], mean: cell(stats, i, "mean") ?? 0 }] : [])) : [];
        const way = groups.length === 2 ? { sign: signOf(groups[1].mean - groups[0].mean), directions: higher(groups[1].name, groups[0].name) } : {};
        byP(p, { key: `result:${followed?.rows[row].label.key}`, names: [name, ...t.names], main: false, label: L(`${name} by ${t.names.join(" × ")}${same}`, `${name} حسب ${t.names.join(" × ")}${same}`), ...way },
          part("F", "f", f, [df1, df2]), ...(welch ? [] : [sizePart("ηp²", "partial_eta2", followed, row)]));
      }
    }
  }

  if (result.analysis === "pair_links") {
    const [t, links] = [find(result, "pair_differences"), find(result, "pair_links")];
    const all = pairDifferences(result);
    for (const d of all) {
      const { roles } = rolesIn(...d.results);
      const [en, arabic] = sayPairLink(d, quote);
      // Which of the two is the stronger one can be said only where both go the same way.
      const way = { sign: (d.stronger === null ? 0 : d.stronger === 0 ? 1 : -1) as -1 | 0 | 1, directions: [L(`Stronger for ${quote(roles[1])}`, `أقوى عند ${quote(roles[1])}`), L(`Stronger for ${quote(roles[0])}`, `أقوى عند ${quote(roles[0])}`)] as [string, string] };
      byP(d.p, { key: `difference:${d.key}`, names: [...d.factors, ...d.results], between: true, label: L(`${en}: ${quote(roles[0])} against ${quote(roles[1])}`, `${arabic}: ${quote(roles[0])} مقابل ${quote(roles[1])}`), ...way, ...ci(t, d.row, "diff", gap) }, part("t", "t", d.t, [d.df]));
    }
    // Without the differences a link of one person would stand alone as the answer.
    if (all.length > 0) links?.rows.forEach((row, i) => {
      const [to = "", from = ""] = row.label.names;
      const b = cell(links, i, "b");
      byP(cell(links, i, "p"), { key: `link:${row.label.key}`, names: [from, to], main: false, label: L(`${quote(from)} with ${quote(to)}`, `${quote(from)} مع ${quote(to)}`), sign: signOf(b), directions: together, ...ci(links, i, "b") }, part("B", "b", b), part("t", "t", cell(links, i, "t"), [cell(links, i, "df")]));
    });
  }

  if (result.analysis === "blocks") {
    const [steps, t] = [find(result, "block_steps"), find(result, "block_coefficients")];
    const last = steps?.rows.length ?? 0;
    const factors = t?.rows.map((row, i) => ({ row, i })).filter(({ row }) => row.label.key.startsWith(`step${last}|`) && row.label.names.length > 0) ?? [];
    steps?.rows.forEach((_, i) => {
      byP(
        cell(steps, i, "p_change"),
        { key: `step:${i + 1}`, names: [outcome, ...new Set(factors.map(({ row }) => row.label.names[0]))], main: i === last - 1, about: [result.analysis, i].join("|"), label: L(`What step ${i + 1} adds to explaining ${quote(outcome)}`, `ما تضيفه الخطوة ${i + 1} إلى تفسير ${quote(outcome)}`) },
        part("F", "f", cell(steps, i, "f_change"), [cell(steps, i, "df1"), cell(steps, i, "df2")]),
        part("ΔR²", "r2", cell(steps, i, "r2_added")),
      );
    });
    wholeFactors("block_shares");
    factors.forEach(({ i }) => oneFactor(t!, i, cell(steps, last - 1, "df2")));
  }

  if (result.analysis === "partial") {
    const t = find(result, "partial_pairs");
    const held = result.notes.filter((n) => n.code === "kept_alike").map((n) => quote(n.detail.names[0] ?? n.detail.key)).join(L(", ", "، "));
    t?.rows.forEach((row, i) => {
      const names = row.label.names;
      const r = cell(t, i, "r_partial");
      byP(cell(t, i, "p_holm") ?? cell(t, i, "p"), { key: `pair:${row.label.key}`, names, label: L(`${names.map(quote).join(" with ")}, ${held} held constant`, `${names.map(quote).join(" مع ")}، بتثبيت ${held}`), sign: signOf(r), directions: together, ...ci(t, i, "r") }, part(result.method === "spearman" ? "ρ" : "r", "r", r, [cell(t, i, "df")]));
    });
  }

  if (result.analysis === "known_number") {
    const [means, share] = [find(result, "known_tests"), find(result, "known_share")];
    const sides: [string, string] = [L("Below the known number", "أقل من الرقم المعروف"), L("Above the known number", "أعلى من الرقم المعروف")];
    means?.rows.forEach((row, i) => {
      const name = row.label.names[0] ?? row.label.key;
      const known = String(cell(means, i, "known"));
      byP(cell(means, i, "p_holm") ?? cell(means, i, "p"), { key: `known:${row.label.key}`, names: [name], label: L(`${name} against ${known}`, `${name} مقابل ${known}`), sign: signOf(cell(means, i, "diff")), directions: sides, ...ci(means, i, "diff", gap), size: stat(part("d", "cohen_d", cell(means, i, "cohen_d"))) }, part("t", "t", cell(means, i, "t"), [cell(means, i, "df")]));
    });
    if (share) {
      const answer = share.rows[0].label.names.join(" - ");
      const [here, known] = ["share_percent", "known_percent"].map((c) => cell(share, 0, c) ?? 0);
      byP(cell(share, 0, "p"), { key: "known_share", names: [outcome, answer], label: L(`${quote(answer)} in ${quote(outcome)} against ${formatNumber("percent", known)}%`, `${quote(answer)} في ${quote(outcome)} مقابل ${formatNumber("percent", known)}%`), sign: signOf(here - known), directions: sides, ...ci(share, 0, "percent", null, ["low_percent", "high_percent"]) }, `${formatNumber("percent", here)}%`);
    }
  }

  /** One finding for each line of a table of coefficients, but for the constant. */
  const factorsOf = (id: string, ratio: string, ratioName: string, directions: [string, string], say: (name: string) => string) => {
    const limits: [string, string] = { odds: ["odds_low", "odds_high"], rate_ratio: ["ratio_low", "ratio_high"], hazard_ratio: ["hazard_low", "hazard_high"] }[ratio] as [string, string];
    const t = find(result, id);
    t?.rows.forEach((row, i) => {
      if (row.label.key.endsWith("constant")) return;
      const b = cell(t, i, "b");
      const name = laterRow(id, row.label, locale) ?? row.label.names.join(" - ");
      byP(
        cell(t, i, "p"),
        { key: `factor:${row.label.key}`, names: [...row.label.names, outcome], main: false, label: say(name), ...(b !== null && { sign: signOf(b), directions }), ...ci(t, i, ratio, null, limits) },
        part("Wald χ²", "wald", cell(t, i, "wald"), [cell(t, i, "df")]),
        part(ratioName, ratio, cell(t, i, ratio)),
      );
    });
  };
  const wholeModel = (id: string, factors: string[], main = true) => {
    const t = find(result, id);
    byP(cell(t, 0, "p"), { key: "model", names: [outcome, ...new Set(factors)], main, label: L(`All factors together with ${quote(outcome)}`, `كل العوامل معًا مع ${quote(outcome)}`) }, part("χ²", "chi2", cell(t, 0, "chi2"), [cell(t, 0, "df")]));
  };
  const heldText = (t: ResultTable | undefined) => (name: string) => `${L(`${quote(name)} with ${quote(outcome)}`, `${quote(name)} مع ${quote(outcome)}`)}${held(t)}`;

  if (result.analysis === "many_answers") {
    const factors = find(result, "answer_factors");
    wholeModel("answer_model", factors?.rows.flatMap((r) => r.label.names) ?? []);
    const oddsRatio = L("odds ratio", "نسبة الأرجحية");
    if (find(result, "ordered_coefficients")) {
      factorsOf("ordered_coefficients", "odds", oddsRatio, [L("It goes with lower answers", "يرتبط بإجابات أقل"), L("It goes with higher answers", "يرتبط بإجابات أعلى")], heldText(factors));
    } else {
      factors?.rows.forEach((row, i) => {
        const name = row.label.names.join(" - ");
        byP(cell(factors, i, "p"), { key: `whole:${row.label.key}`, names: [name, outcome], main: false, label: heldText(factors)(name) }, part("χ²", "chi2", cell(factors, i, "chi2"), [cell(factors, i, "df")]));
      });
      const base = result.notes.find((n) => n.code === "compared_with")?.detail.names[0] ?? "";
      factorsOf("unordered_coefficients", "odds", oddsRatio, [L(`${quote(base)} is more likely`, `احتمال ${quote(base)} أكبر`), L(`${quote(base)} is less likely`, `احتمال ${quote(base)} أقل`)], (name) => L(`${name}, against ${quote(base)}`, `${name}، مقابل ${quote(base)}`));
    }
  }

  if (result.analysis === "counts") {
    const t = find(result, "count_coefficients");
    wholeModel("count_model", t?.rows.flatMap((r) => r.label.names.slice(0, 1)) ?? []);
    factorsOf("count_coefficients", "rate_ratio", L("rate ratio", "نسبة المعدلين"), together, heldText(t));
  }

  if (result.analysis === "waiting") {
    const [test, pairs, t] = ["logrank", "logrank_pairs", "cox_coefficients"].map((id) => find(result, id));
    const by = result.group ?? "";
    byP(cell(test, 0, "p"), { key: "groups", names: [outcome, by], label: `${outcome} ${L("by", "حسب")} ${by}` }, part(L("log-rank χ²", "لوج-رانك χ²"), "chi2", cell(test, 0, "chi2"), [cell(test, 0, "df")]));
    pairs?.rows.forEach((row, i) => {
      const [a = "", b = ""] = row.label.names;
      byP(cell(pairs, i, "p_holm"), { key: `pair:${row.label.key}`, names: [outcome, by, a, b], main: false, label: L(`${outcome}: ${a} against ${b}`, `${outcome}: ${a} مقابل ${b}`) }, part("χ²", "chi2", cell(pairs, i, "chi2"), [cell(pairs, i, "df")]));
    });
    wholeModel("cox_model", t?.rows.flatMap((r) => r.label.names.slice(0, 1)) ?? [], !test);
    factorsOf("cox_coefficients", "hazard_ratio", L("hazard ratio", "نسبة الخطر"), [L("It comes later", "يحدث أبطأ"), L("It comes sooner", "يحدث أسرع")], heldText(t));
  }

  if (result.analysis === "weighted") {
    const [tests, gaps] = [find(result, "weighted_tests"), find(result, "weighted_gaps")];
    const by = result.group ?? "";
    tests?.rows.forEach((row, i) => {
      const name = row.label.names[0] ?? row.label.key;
      byP(cell(tests, i, "p"), { key: `groups:${row.label.key}`, names: [name, by], label: L(`${name} by ${by}, with weights`, `${name} حسب ${by}، بالأوزان`) }, part("F", "f", cell(tests, i, "f"), [cell(tests, i, "df1"), cell(tests, i, "df2")]));
    });
    gaps?.rows.forEach((row, i) => {
      const [name = "", a = "", b = ""] = row.label.names;
      byP(cell(gaps, i, "p_holm") ?? cell(gaps, i, "p"), { key: `gap:${row.label.key}`, names: [name, by, a, b], main: false, label: L(`${name}: ${a} against ${b}, with weights`, `${name}: ${a} مقابل ${b}، بالأوزان`), sign: signOf(cell(gaps, i, "diff")), directions: higher(a, b), ...ci(gaps, i, "diff") }, part(L("difference", "الفرق"), "diff", cell(gaps, i, "diff")));
    });
  }

  if (result.analysis === "many_choices") {
    const t = find(result, "choice_tests");
    const by = result.group ?? "";
    t?.rows.forEach((row, i) => {
      const name = row.label.names[0] ?? row.label.key;
      byP(cell(t, i, "p_holm"), { key: `choice:${row.label.key}`, names: [name, by], label: L(`${name} by ${by}`, `${name} حسب ${by}`) }, part("χ²", "chi2", cell(t, i, "chi2"), [cell(t, i, "df")]));
    });
  }

  if (result.analysis === "preferences") {
    const [t, pairs] = [find(result, "prefer_test"), find(result, "prefer_pairs")];
    const names = namesOf(find(result, "rank_summary") ? "rank_summary" : "worths");
    byP(cell(t, 0, "p"), { key: "all_options", names, label: L("Differences in preference between all the options", "اختلاف التفضيل بين كل الخيارات") }, part("χ²", "chi2", cell(t, 0, "chi2"), [cell(t, 0, "df")]), part("F", "f", cell(t, 0, "f"), [cell(t, 0, "df1"), cell(t, 0, "df2")]));
    pairs?.rows.forEach((row, i) => {
      const [a = "", b = ""] = row.label.names;
      const share = cell(pairs, i, "first_percent") ?? 50;
      byP(cell(pairs, i, "p_holm"), { key: `prefer:${row.label.key}`, names: [a, b], main: false, label: L(`${quote(a)} or ${quote(b)}`, `${quote(a)} أم ${quote(b)}`), sign: signOf(share - 50), directions: [L(`${quote(b)} is preferred`, `تفضيل ${quote(b)}`), L(`${quote(a)} is preferred`, `تفضيل ${quote(a)}`)] }, `${formatNumber("percent", share)}%`);
    });
  }

  if (result.analysis === "answer_map") {
    const t = find(result, "crossmap_test");
    const by = result.group ?? "";
    byP(cell(t, 0, "p"), { key: "map", names: [outcome, by], label: L(`${quote(outcome)} with ${quote(by)}`, `${quote(outcome)} مع ${quote(by)}`) }, part("χ²", "chi2", cell(t, 0, "chi2"), [cell(t, 0, "df")]));
  }

  if (result.analysis === "trend_change") {
    const t = find(result, "trend_coefficients");
    const up: [string, string] = [L("It went down", "انخفض"), L("It went up", "ارتفع")];
    for (const [key, label, main] of [
      ["jump", L(`The jump in ${quote(outcome)} at the change`, `القفزة في ${quote(outcome)} عند التغيير`), true],
      ["slope_change", L(`The trend of ${quote(outcome)} after the change against the one before`, `اتجاه ${quote(outcome)} بعد التغيير مقابل ما قبله`), false],
    ] as const) {
      const b = cell(t, key, "b");
      byP(cell(t, key, "p"), { key: `trend:${key}`, names: [outcome], main, about: [result.analysis, key].join("|"), label, sign: signOf(b), directions: up }, part("B", "b", b), part("t", "t", cell(t, key, "t"), [cell(t, key, "df_real")]));
    }
  }

  if (result.analysis === "clusters") {
    const t = find(result, "cluster_check");
    byP(cell(t, 0, "p"), { key: "groups_exist", names: namesOf("cluster_means"), label: L("People form separate groups", "وجود مجموعات منفصلة من الأشخاص") }, part(L("separation", "الانفصال"), "silhouette", cell(t, 0, "silhouette")));
  }

  if (result.analysis === "must_have") {
    const t = find(result, "must_effects");
    t?.rows.forEach((row, i) => {
      const p = cell(t, i, "p_holm") ?? cell(t, i, "p") ?? 1;
      const [name = ""] = row.label.names;
      add({ key: `must:${row.label.key}`, names: [outcome, name], label: L(`A high ${quote(outcome)} needs ${quote(name)}`, `القيمة العالية في ${quote(outcome)} تحتاج إلى ${quote(name)}`), clear: isMust(t, i), stat: stat(part("d", "d", cell(t, i, "steps_d")), pPart(p)) });
    });
  }

  if (result.analysis === "recipes") {
    const [t, total] = [find(result, "recipe_chance"), find(result, "recipe_total")];
    const names = [outcome, ...namesOf("recipe_sets").filter((n) => n !== outcome)];
    byP(cell(t, 0, "p"), { key: "recipes", names, label: L(`Combinations that lead to ${quote(outcome)}`, `الخلطات التي تؤدي إلى ${quote(outcome)}`) }, part(L("consistency", "الاتساق"), "consistency", cell(total, 0, "consistency")), part(L("coverage", "التغطية"), "coverage", cell(total, 0, "coverage")));
  }

  if (result.analysis === "choices") {
    const t = find(result, "choice_importance");
    t?.rows.forEach((row, i) => {
      const name = row.label.names.join(" - ");
      byP(cell(t, i, "p"), { key: `choice:${row.label.key}`, names: [name], label: L(`${quote(name)} in the choices of people`, `${quote(name)} في اختيارات الأشخاص`) }, // Results from before the test allowed for few people hold a chi-square.
        t.columns.some((c) => c.key === "f") ? part("F", "f", cell(t, i, "f"), [cell(t, i, "df1"), cell(t, i, "df2")]) : part("χ²", "chi2", cell(t, i, "chi_square"), [cell(t, i, "df")]));
    });
  }

  const joint = find(result, "joint_paths");
  joint?.rows.forEach((row, i) => {
    const beta = cell(joint, i, "beta");
    byP(cell(joint, i, "p"), { key: `path:${row.label.key}`, names: row.label.names, label: route(row.label.names), sign: signOf(beta), directions: together }, part("β", "beta", beta), part("z", "z", cell(joint, i, "z")));
  });

  const pooled = find(result, "meta_model");
  if (pooled) {
    const none = result.notes.some((n) => n.code === "study_kind" && ["events", "ratios"].includes(n.detail.names[0] ?? n.detail.key)) ? 1 : 0;
    const effect = cell(pooled, 0, "effect") ?? none;
    byP(cell(pooled, 0, "p"), { key: "studies", names: [outcome], label: L(`${quote(outcome)} in all the studies together`, `${quote(outcome)} في كل الدراسات معًا`), sign: signOf(effect - none), directions: [L(`Below ${none}`, `أقل من ${none}`), L(`Above ${none}`, `أكبر من ${none}`)] }, part(L("effect", "الأثر"), "effect", effect), part("t", "t", cell(pooled, 0, "t"), [cell(pooled, 0, "df")]));
  }

  if (result.analysis === "outcomes") {
    const by = result.group ?? "";
    const holm = L(" (Holm)", " (هولم)");
    const adjusted = (f: Finding[]) => f.forEach((x) => (x.stat += holm));
    const [tests, relations] = [find(result, "outcome_tests"), find(result, "outcome_relations")];
    const [a = "", b = ""] = (find(result, "outcome_groups")?.columns ?? []).filter((c) => c.key.startsWith("mean|")).map((c) => c.names.join(" - "));
    tests?.rows.forEach((row, i) => {
      const y = row.label.names[0] ?? row.label.key;
      const f = { key: `outcome:${row.label.key}`, names: [y, by] };
      const p = cell(tests, i, "p_holm");
      if (cell(tests, i, "t") !== null) byP(p, { ...f, label: L(`${y}: ${a} against ${b}`, `${y}: ${a} مقابل ${b}`), sign: signOf(cell(tests, i, "diff")), directions: higher(a, b), size: stat(part("d", "cohen_d", cell(tests, i, "cohen_d"))), ...ci(tests, i, "diff", gap) }, part("t", "t", cell(tests, i, "t"), [cell(tests, i, "df")]));
      else byP(p, { ...f, label: L(`${y} by ${by}`, `${y} حسب ${by}`), size: stat(part("η²", "eta_squared", cell(tests, i, "eta_squared"))) }, part("F", "f", cell(tests, i, "f"), [cell(tests, i, "df1"), cell(tests, i, "df2")]));
    });
    relations?.rows.forEach((row, i) => {
      const y = row.label.names[0] ?? row.label.key;
      const r = cell(relations, i, "r");
      byP(cell(relations, i, "p_holm"), { key: `outcome:${row.label.key}`, names: [by, y], label: L(`${quote(by)} with ${quote(y)}`, `${quote(by)} مع ${quote(y)}`), sign: signOf(r), directions: together, ...ci(relations, i, "r") }, part("r", "r", r, [(cell(relations, i, "n") ?? 2) - 2]));
    });
    adjusted(out);
  }

  /** One finding for each factor of a model, in the words of an ordinary regression. */
  const factorRows = (t: ResultTable | undefined, held: string) =>
    t?.rows.forEach((row, i) => {
      if (row.label.key === "constant") return;
      const [, side] = row.label.key.split("|");
      const b = cell(t, i, "b");
      const name = row.label.names.join(" - ");
      const where = side === "within" ? L(", inside a place", "، داخل المكان") : side === "between" ? L(", between places", "، بين الأماكن") : "";
      byP(cell(t, i, "p"), { key: `factor:${row.label.key}`, names: [name, outcome], main: false, about: [result.analysis, side ?? "", name, outcome].join("|"), label: `${L(`${quote(name)} with ${quote(outcome)}`, `${quote(name)} مع ${quote(outcome)}`)}${where}${held}`, sign: signOf(b), directions: together, ...ci(t, i, "b") }, part("B", "b", b), part("t", "t", cell(t, i, "t"), [cell(t, i, "df")]));
    });

  if (result.analysis === "nested") {
    const place = find(result, "place_share");
    byP(cell(place, 0, "p"), { key: "places", names: [outcome, result.group ?? ""], label: L(`Differences in ${quote(outcome)} between the places (${quote(result.group ?? "")})`, `اختلاف ${quote(outcome)} بين الأماكن (${quote(result.group ?? "")})`) }, part("ICC", "icc", cell(place, 0, "icc")), part("χ²", "chi2", cell(place, 0, "chi2")));
    factorRows(find(result, "nested_by_place") ?? find(result, "nested_coefficients"), L(", allowing for the place", "، مع مراعاة المكان"));
  }

  if (result.analysis === "growth") {
    const t = find(result, "growth_coefficients");
    const numbers = (key: string) => [part("B", "b", cell(t, key, "b")), part("t", "t", cell(t, key, "t"), [cell(t, key, "df")])];
    const waves = namesOf("growth_means");
    // With reasons in the model, this is the change of the people that the others are compared with.
    const base = result.notes.filter((n) => n.code === "reference_group").map((n) => n.detail.names.join(" - "));
    byP(cell(t, "step", "p"), { key: "step", names: waves, label: `${L("Change with each unit of time", "التغير مع كل وحدة زمن")}${base.length > 0 ? ` (${base.map(quote).join(L(", ", "، "))})` : ""}`, sign: signOf(cell(t, "step", "b")), directions: [L("It goes down", "ينخفض"), L("It goes up", "يرتفع")] }, ...numbers("step"));
    t?.rows.forEach(({ label }) => {
      if (!label.key.endsWith("|time")) return;
      const name = label.names.join(" - ");
      byP(cell(t, label.key, "p"), { key: `reason:${label.key}`, names: [name], main: false, label: L(`The change differs with ${quote(name)}`, `التغير يختلف حسب ${quote(name)}`), sign: signOf(cell(t, label.key, "b")), directions: [L("A smaller rise, or a larger fall", "ارتفاع أقل أو انخفاض أكبر"), L("A larger rise, or a smaller fall", "ارتفاع أكبر أو انخفاض أقل")] }, ...numbers(label.key));
    });
  }

  if (result.analysis === "missing_answers") {
    const [model, t] = [find(result, "missing_model"), find(result, "missing_coefficients")];
    const factors = t?.rows.filter((r) => r.label.key !== "constant").flatMap((r) => r.label.names) ?? [];
    byP(cell(model, "filled", "p"), { key: "model", names: [outcome, ...factors], label: L(`All factors together with ${quote(outcome)}`, `كل العوامل معًا مع ${quote(outcome)}`) }, part("F", "f", cell(model, "filled", "f"), [cell(model, "filled", "df1"), cell(model, "filled", "df2")]), part("R²", "r2", cell(model, "filled", "r2")));
    factorRows(t, held(t));
  }

  if (result.analysis === "profiles") {
    const [test, others] = [find(result, "profile_test"), find(result, "profile_differences")];
    const k = find(result, "profile_sizes")?.rows.length ?? 1;
    const names = namesOf("profile_means");
    byP(cell(test, 0, "p"), { key: "groups", names, label: L(`${k} groups against ${k - 1}`, `${k} أنواع مقابل ${k - 1}`) });
    const col = others?.columns.some((c) => c.key === "p_holm") ? "p_holm" : "p";
    others?.rows.forEach((row, i) => byP(cell(others, i, col), { key: `other:${row.label.key}`, names: row.label.names, main: false, label: L(`The groups differ in ${quote(row.label.names.join(" - "))}`, `الأنواع تختلف في ${quote(row.label.names.join(" - "))}`) }, part("χ²", "chi2", cell(others, i, "chi2"), [cell(others, i, "df")])));
  }

  if (result.analysis === "readers") {
    const t = find(result, "readers");
    t?.rows.forEach((row, i) => {
      const [kappa, low, high] = ["kappa", "ci_low", "ci_high"].map((c) => cell(t, i, c));
      if (kappa === null || low === null || high === null) return;
      const name = row.label.names[0] ?? "";
      add({ key: row.label.key, names: [name], label: L(`Agreement of the two people on ${quote(name)}`, `اتفاق الشخصين في ${quote(name)}`), sign: signOf(kappa), clear: low > 0 || high < 0, directions: [L("Less than chance", "أقل من الصدفة"), L("More than chance", "أكثر من الصدفة")], stat: stat(part("κ", "kappa", kappa), `95% CI [${formatNumber("kappa", low)}, ${formatNumber("kappa", high)}]`) });
    });
  }

  if (result.analysis === "cause_map" && result.map) {
    const t = find(result, "map_effect");
    const row = (t?.rows.length ?? 0) - 1;
    const focal = result.map.nodes[result.map.focal].name;
    const b = cell(t, row, "b");
    byP(cell(t, row, "p"), { key: "map_effect", names: [focal, outcome], label: `${route([focal, outcome])}`, sign: signOf(b), directions: together }, part("B", "b", b), part("t", "t", cell(t, row, "t")));
  }

  if (result.analysis === "ask" && result.question) {
    const t = find(result, "answer");
    const { factor, from, to } = result.question;
    const b = cell(t, 0, "diff");
    byP(cell(t, 0, "p"), { key: "answer", names: [factor, outcome], label: L(`${quote(outcome)} when ${quote(factor)} is ${to} instead of ${from}`, `${quote(outcome)} عندما يكون ${quote(factor)} ${to} بدلًا من ${from}`), sign: signOf(b), directions: [L("Lower", "أقل"), L("Higher", "أعلى")] }, part(L("difference", "الفرق"), "b", b), part("t", "t", cell(t, 0, "t")));
  }
  const isOut = withheldFrom(result);
  const impossible = hasImpossibleSolution(result);
  return sayLevelIn(out.map((f) => {
    const withheld = withheldBy(isOut(f), impossible);
    if (withheld) return { ...f, withheld };
    const open = openBy(result, f);
    return open === null ? f : open === "now" ? { ...f, withheld: "unsettled" as const } : { ...f, openToday: true as const };
  }), result);
}

/** Why numbers are no evidence, beside them. */
export const noEvidence = (why: Withheld | Reason[], locale: Locale) => {
  const { noEvidence: say, against } = studyDesignText[locale];
  const reasons: Reason[] = why === "both" ? ["rows", "impossible"] : typeof why === "string" ? [why] : why;
  return say(reasons.map((r) => against[r]));
};

/** The numbers of a finding where they stand alone, such as in a reply to a comment. Numbers that are no evidence say so themselves. */
export const saidWithNumbers = (f: Finding, locale: Locale) => `${f.label}: ${f.stat}${f.withheld ? ` (${noEvidence(f.withheld, locale)})` : ""}`;

const FILLERS = new Set(["متوسط", "درجه", "درجات", "محور", "مجموع", "كلي", "كليه", "في", "من", "علي", "الي", "عن", "mean", "average", "score", "total", "scale", "of", "the", "and", "in", "to", "a"]);
/** A word with and without the letters that Arabic joins to its start. */
function forms(word: string): string[] {
  const all = [word];
  const bare = word.length > 3 && /^[وبلكف]/.test(word) ? word.slice(1) : null;
  if (bare) all.push(bare, ...(bare.length > 4 && bare.startsWith("ال") ? [bare.slice(2)] : []), ...(word.startsWith("لل") ? [word.slice(2)] : []));
  return all;
}

const alike = (a: string, b: string) => a === b || (Math.min(a.length, b.length) >= 4 && (a.startsWith(b) || b.startsWith(a)));
/** "families" is "family", while "movies" already begins with "movie". "Studies show that" does not speak of a column such as "Study hours". */
const single = (word: string) => (word === "studies" ? word : word.replace(/(?<=[a-z]{2})ies$/, "y"));
const same = (a: string, b: string) => alike(a, b) || alike(single(a), single(b));
/** The words of a name that count, and which of them a text has. `plain`: also for a name of nothing but words such as "Total score", when all of them are there. */
function found(text: string, name: string, plain: boolean) {
  const said = words(text).flatMap(forms);
  const isSaid = (w: string) => said.some((s) => same(s, w));
  const all = words(name).filter((w) => w.length > 1);
  const own = all.filter((w) => !FILLERS.has(w));
  const wanted = own.length === 0 && plain && all.every(isSaid) ? all : own;
  return { wanted, had: wanted.filter(isSaid) };
}

/** How much of a name a text mentions, from 0 to 1. `plain`: also for a name of nothing but words such as "Total score", when all of them are there. */
export function mentions(text: string, name: string, plain = false): number {
  const { wanted, had } = found(text, name, plain);
  return wanted.length === 0 ? 0 : had.length / wanted.length;
}
const HALF = 0.5;

/**
 * How much of each name a text mentions, when the names stand beside one another. In "leadership and job performance",
 * the word "job" belongs to "job performance", which is there as a whole, so it does not speak of "job satisfaction".
 */
export function mentioned(text: string, names: string[], plain = false): (name: string) => number {
  const all = new Map([...new Set(names)].map((name) => [name, { ...found(text, name, plain), share: mentions(text, name, plain) }]));
  const taken = (name: string) => {
    const { had, share } = all.get(name)!;
    return share < 1 && had.length > 0 && [...all.values()].some((other) => other.share > share && had.every((w) => other.had.some((o) => same(o, w))));
  };
  return (name) => (!all.has(name) ? mentions(text, name, plain) : taken(name) ? 0 : all.get(name)!.share);
}

/** The findings that a hypothesis is about: those whose names it mentions, otherwise the main ones. */
export function findingsFor(given: Finding[], text: string): Finding[] {
  return aboutText(given, text).found;
}
/** Only those that it surely names. */
export const findingsNamed = (given: Finding[], text: string): Finding[] => {
  const { found, isNamed } = aboutText(given, text);
  return isNamed ? found : [];
};
const columnOf = (f: Finding) => /^(?:factor|whole):([^=]*)/.exec(f.key)?.[1];
/** What is only held constant is no factor that the hypothesis asks about: "controlling for age, …". Nor is what it leaves out: "…, not age". */
const HELD = new RegExp(
  [
    String.raw`(?<!\p{L})(?:(?:after |when |while )?(?:controlling|adjusting|accounting) for|(?:after |when |while |by )?holding|regardless of|irrespective of|independently of|over and above|beyond|(?:مع|بعد|عند) (?:ال)?(?:ضبط|تثبيت|ثبات|عزل|استبعاد|تحكم)|بتثبيت|بضبط|بثبات|بغض النظر عن|بصرف النظر عن|وليس(?! فقط)|لا بسبب)(?!\p{L})[^,،;؛.]*`,
    String.raw`\b(?:when|with|while|if) [^,،;؛.]*?(?:held|kept) constant\b`,
    String.raw`\bwith [^,،;؛.]*? as (?:an? )?(?:covariate|control|control variable)s?\b`,
    String.raw`(?<=[,،]\s*)(?:and |but )?(?:not(?! (?:only|for|in|among|when|if|with|on|at|under))|rather than|ليس(?! (?:فقط|في|لد[ىي]|عند|مع|على)))(?!\p{L})[^,،;؛.]*`,
  ].join("|"),
  "giu",
);
const digits = (text: string) => text.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660));
/** "Workload 2" is another column than "Workload 1", and no "workload in grade 2". */
const hasNumbers = (text: string, name: string) => {
  const [said, own] = [text, name].map((t) => ` ${digits(t).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `);
  return [...own.matchAll(/(\S+) (?=(\p{N}+) )/gu)].every(([, before, number]) => said.includes(`${before} ${number} `));
};
/** One word in the spelling of two texts. "Security" and "honesty" can start alike in Arabic, so the start of a word is not enough where a factor is chosen. */
const exactly = (a: string, b: string) => a === b || [a, b].map((w) => single(w).replace(/(?<=[a-z]{3})(?<!s)s$/, "")).every((w, _, both) => w === both[0]);
/** The words of a name that have to be there. */
const wordsToFind = (name: string) => {
  const all = words(name);
  const own = all.filter((w) => !FILLERS.has(w));
  return own.length > 0 ? own : all;
};
/** Where a name stands in a text, its words one after the other: "social support and organisational climate" has no "organisational support". */
function placesOf(name: string, said: string[][]): { from: number; to: number }[] {
  const wanted = wordsToFind(name);
  const isFiller = (at: number) => said[at]?.some((w) => FILLERS.has(w)) === true;
  return said.flatMap((_, from) => {
    let at = from;
    for (const [n, w] of wanted.entries()) {
      while (n > 0 && isFiller(at) && !said[at].some((s) => exactly(s, w))) at++;
      if (!said[at]?.some((s) => exactly(s, w))) return [];
      at++;
    }
    return wanted.length > 0 ? [{ from, to: at }] : [];
  });
}
/** The names that a text has as a whole: "perceived support from friends" is no "perceived organisational support". One that only stands inside a longer one is not meant: "leadership" in "leadership style". */
function surelyIn(asked: string, names: string[]): Map<string, { from: number; to: number }[]> {
  const said = words(asked).map(forms);
  const all = [...new Set(names)].filter((n) => hasNumbers(asked, n)).map((name) => ({ name, at: placesOf(name, said) }));
  const inLonger = (p: { from: number; to: number }) => all.some((o) => o.at.some((x) => x.from <= p.from && x.to >= p.to && x.to - x.from > p.to - p.from));
  return new Map(all.map(({ name, at }) => [name, at.filter((p) => !inLonger(p))] as const).filter(([, at]) => at.length > 0));
}
/** Whether names stand side by side, as in "both support and care". Apart, one may change what the other does. */
function sideBySide(text: string, places: { from: number; to: number }[]): boolean {
  const said = words(text);
  const sorted = [...places].sort((a, b) => a.from - b.from);
  return sorted.every((p, i) => i === 0 || said.slice(sorted[i - 1].to, p.from).every((w) => ["and", "both", "و", "كل", "وكل", "من", "mean", "متوسط", "ومتوسط"].includes(w)));
}
const FACTORS = String.raw`(?:factors|dimensions|aspects|predictors|components|(?:independent )?variables)`;
const IN_ARABIC = String.raw`(?:[أا]بعاد|عوامل|محاور|جوانب|مكونات|متغيرات(?: المستقل[ةه])?)`;
/** Words that ask about all factors at once: "the dimensions together affect …". "All teachers", "overall performance" and "personal factors" do not. */
const ALL_OF_THEM = new RegExp(
  [
    String.raw`^[^\p{L}]*(?:all(?: of)?(?: the| these)?|the|these) (?:(?:two|three|four|five|six|seven|\d+) )?${FACTORS}\b(?! of)`,
    String.raw`(?<!(?:on|in|with) )\b(?:all|the|these) (?:(?:two|three|four|five|six|seven|\d+) )?${FACTORS}(?: \S+){0,4} (?:together|jointly|combined|as a (?:whole|set))\b`,
    String.raw`(?<!(?:في|على|علي) )(?<!\p{L})(?:ال|لل|بال|وال)${IN_ARABIC}(?: (?:ال)?(?:مستقل|ثلاث|اربع|[أا]ربع|خمس|ست|سبع)\S*)? (?:مجتمع[ةه]|معا|ككل)(?!\p{L})`,
    String.raw`(?<!(?:في|على|علي) )(?<!\p{L})(?:ل|ب)?${IN_ARABIC}(?: \S+){1,3} (?:مجتمع[ةه]|معا|ككل)(?!\p{L})`,
    String.raw`(?<!(?:في|على|علي) )(?<!\p{L})(?:ل|ب)?(?:جميع|كل|كاف[ةه]) (?:ال)?${IN_ARABIC}(?!\p{L})`,
  ].join("|"),
  "iu",
);
/** Parts of a claim that name no factor: the level of the test, this study, who was asked, and the short form behind a name. Two words at most for who was asked: what follows may be a condition. */
const ASIDE = [
  /\(?\s*(?:[αp]|[أا]لفا)\s*[≤<=≥]+\s*[\d٠-٩]*[.,٫]?[\d٠-٩]+\s*\)?/giu,
  /\bat (?:the |an? )?(?:[\d.]+ )?(?:significance )?level(?: of significance)?(?: of)?(?: [\d.]+)?/gi,
  /(?<!\p{L})(?:عند )?مستو[ىي] (?:(?:ال)?(?:دلال[ةه]|معنوي[ةه])(?!\p{L})|\(?\s*[0٠][.,٫][\d٠-٩]+\s*\)?)/gu,
  /\b(?:in|of) (?:this|the) (?:study|sample)\b|(?<!\p{L})في (?:هذه|عين[ةه]) الدراس[ةه](?!\p{L})/giu,
  /(?<!\p{L})(?:among|لد[ىي]|من وجه[ةه] نظر) (?!(?:[\p{L}-]+ )?(?:wom[ae]n|m[ae]n|fe?males?|girls?|boys?|(?:ال)?(?:[إا]ناث|ذكور|نساء|رجال|طالبات))(?!\p{L}))[\p{L}-]+(?: [\p{L}-]+)?/giu,
  /\(\s*[A-Z]{2,6}\s*\)/g,
  /\b(?:does|do|did|is|are|has|have) not\b/gi,
];
/** Another question than whether a factor has an effect: a route, a condition, a comparison, or an effect on a relationship. */
const ASKS_MORE = new RegExp(
  [
    String.raw`mediat|moderat|interact|\bindirect|\b(?:through|via|than|only|differs?|different|depends?|depending|whether|unless|stronger|weaker)\b`,
    String.raw`\b(?:on|in|affects?|influences?|changes?) (?:the )?(?:relation\w*|association|correlation|effect|impact|influence)\b`,
    String.raw`وسيط|وساط[ةه]|معدل|[يت]عدل|[يت]توسط|غير مباشر|من خلال|باختلاف|[يت]ختلف`,
    String.raw`(?<!\p{L})(?:عبر|حسب|فقط|[أا]كثر|[أا]كبر|[أا]قل|[أا]عل[ىي]|[أا]قو[ىي]|[أا]ضعف)(?!\p{L})`,
    String.raw`(?<!\p{L})(?:في|على|علي) (?:ال)?(?:علاق[ةه]|ارتباط|[أا]ثر|ت[أا]ثير)(?!\p{L})`,
  ].join("|"),
  "iu",
);
/**
 * The words that a plain claim is made of. What a text says besides them and the names may be a second factor, a condition or a control, in
 * words that no list can hold. Nothing is chosen for such a text: the person is asked. A word that can be a factor, such as "study", stays out.
 */
const PLAIN = new Set(
  words(`
    a an the of on in to for by with between and both is are was were be there has have had will would can does do did this that it its we expect expected hypothesis hypothesize hypothesise
    affect affects affected effect effects impact impacts influence influences influenced predict predicts predicted predictor predictors explain explains contribute contributes relate relates related relation relationship association associated correlate correlates correlated correlation
    increase increases raise raises improve improves enhance enhances reduce reduces decrease decreases lower lowers lead leads role
    significant significantly statistical statistically significance positive positively negative negatively direct directly higher high low no
    each every all these factors factor dimensions dimension aspects aspect components component variables variable independent dependent together jointly combined as whole set mean average score scores total scale
    يوجد توجد هناك له لها لهما لهم هذه هذا ذو ذات دال دالة دلالة احصائية احصائيا معنوية معنويا معنوي عند الدلالة المعنوية المتوقع ان يكون
    يؤثر تؤثر يوثر توثر اثر آثار تأثير تأثيرا يتأثر تتأثر علاقة العلاقة ارتباط ارتباطية يرتبط ترتبط بين كلا يسهم تسهم يساهم تساهم يفسر تفسر يتنبأ تتنبأ ينبئ تنبئ التنبؤ يؤدي تؤدي دور
    يزيد تزيد يرفع ترفع يحسن تحسن يعزز تعزز يقلل تقلل يخفض تخفض زيادة رفع تحسين خفض كلما زاد زادت ارتفع ارتفعت انخفض انخفضت
    ايجابي ايجابية ايجابيا سلبي سلبية سلبيا موجب موجبة سالب سالبة طردي طردية عكسي عكسية مباشر مباشرة لا
    كل جميع كافة لبعد ابعاد الابعاد ابعاده ابعادها عوامل العوامل عامل محاور المحاور محور جوانب الجوانب جانب مكونات المكونات متغير متغيرات المتغيرات المستقلة المستقل التابع مجتمعة معا ككل
    في على علي من الى متوسط درجة درجات مجموع كلي كلية الكلية
  `),
);
/** "The two factors" are all of them only in a model of two. */
const HOW_MANY = ["", "", "two", "three ثلاثة الثلاثة", "four اربعة الاربعة", "five خمسة الخمسة", "six ستة الستة", "seven سبعة السبعة"];
/** Whether a text asks more than a plain claim, apart from the names: "interaction" can be the name of a column. */
function asksMore(text: string, names: string[]): boolean {
  const ours = names.flatMap(wordsToFind);
  const besides = text.replace(VOWELS, "").split(/\s+/).filter((part) => !words(part).some((w) => ours.some((n) => forms(w).some((f) => exactly(f, n)))));
  return ASKS_MORE.test(besides.join(" "));
}
/** Whether a text says nothing but a plain claim about these names. Each word of a name counts as often as the names need it: "job level" stays a question beside "job performance". */
function isPlainClaim(text: string, names: string[], size: number): boolean {
  const left = names.flatMap(wordsToFind);
  const many = new Set(words(HOW_MANY[size] ?? ""));
  return words(ASIDE.reduce((rest, out) => rest.replace(out, " "), text)).every((w) => {
    const at = left.findIndex((n) => forms(w).some((f) => exactly(f, n)));
    if (at >= 0) left.splice(at, 1);
    return at >= 0 || /^[\p{N}.]+$/u.test(w) || forms(w).some((f) => PLAIN.has(f) || many.has(f));
  });
}
/** The parts of `HELD` that say what is not meant. */
const LEAVES_OUT = /^(?:and |but )?(?:not|rather than|ليس|وليس|لا بسبب)(?!\p{L})/iu;
/** The columns of a model, those that a hypothesis is known to be about, those that its words name, and whether its words say nothing else. */
function factorsIn(all: Finding[], text: string, own: string[]) {
  const lines = all.filter((f) => columnOf(f) !== undefined);
  const columns = [...new Set(lines.map((f) => columnOf(f)!))];
  const linesOf = (column: string) => {
    const mine = lines.filter((f) => columnOf(f) === column);
    const whole = mine.filter((f) => f.key.startsWith("whole:"));
    return whole.length > 0 ? whole : mine;
  };
  // The line of one group has the name of the group: "male teachers" is no question about it.
  const nameOf = (c: string) => linesOf(c).find((f) => !f.key.includes("="))?.names[0];
  const names = lines.filter((f) => !f.key.includes("=")).flatMap((f) => f.names);
  const namedIn = (said: string) => {
    const sure = surelyIn(said, names);
    return columns.filter((c) => sure.has(nameOf(c) ?? ""));
  };
  // "Not directly" leaves no factor out.
  const said = text.replace(HELD, (part) => (LEAVES_OUT.test(part) && namedIn(part).length === 0 ? part : " "));
  const named = namedIn(said);
  const held = namedIn((text.match(HELD) ?? []).join(" , ")).filter((c) => !named.includes(c));
  // A claim about a factor says on what. Without the outcome it may be about the relationship of two factors.
  const outcomes = surelyIn(said, lines.flatMap((f) => f.names.slice(1)));
  const places = surelyIn(said, names);
  const isPlain =
    (named.length === 0 || outcomes.size > 0) &&
    sideBySide(said, named.flatMap((c) => places.get(nameOf(c)!) ?? [])) &&
    !asksMore(text, names) &&
    isPlainClaim(said, [...named.map((c) => nameOf(c)!), ...outcomes.keys()], columns.length);
  const ofAll = ALL_OF_THEM.exec(text.replace(VOWELS, ""))?.[0];
  // "The dimensions of performance are related" asks about the outcome alone.
  const asksAll = ofAll !== undefined && surelyIn(ofAll, [...outcomes.keys()]).size === 0;
  const known = columns.filter((c) => own.includes(c));
  return { columns, linesOf, named, isPlain, asksAll, known: known.length > 1 ? known.filter((c) => !held.includes(c)) : known, allHeld: known.length > 1 && known.every((c) => held.includes(c)) };
}
/** "Together", said of factors that the text names one by one. */
const JOINTLY = /\b(?:together|jointly|combined)\b|(?<!\p{L})(?:مجتمع[ةه]|معا)(?!\p{L})/iu;
/**
 * The lines of a model that answer a hypothesis. `own`: the columns that it is known to be about, which say more than any words. Without
 * them its words have to name the factor, or ask about all of them together, and say nothing else. None: nobody can tell, so the person is
 * asked. null: a result without several factors, or one that also answers other questions, such as whether a relationship changes.
 */
export function ownLines(all: Finding[], text: string, own: string[] = []): string[] | null {
  if (!all.some((f) => f.key === "model")) return null;
  const { columns, linesOf, named, known, allHeld, isPlain, asksAll } = factorsIn(all, text, own);
  const keys = (of: string[]) => of.flatMap(linesOf).map((f) => f.key);
  const bare = text.replace(VOWELS, "");
  if (columns.length === 0) return null;
  // The test of a model with one factor has no direction, and the line of the factor has one.
  if (columns.length === 1) return keys(columns);
  if (allHeld) return [];
  if (known.length > 0) return known.length === columns.length && asksAll ? ["model"] : keys(known);
  if (isPlain && named.length > 0) return named.length === columns.length && JOINTLY.test(bare) ? ["model"] : keys(named);
  if (isPlain && asksAll) return ["model"];
  return findingsNamed(all, text).some((f) => f.key !== "model" && columnOf(f) === undefined) ? null : [];
}
/** The factors of a model, when it has several. */
export const severalFactors = (all: Finding[]): boolean => all.some((f) => f.key === "model") && new Set(all.flatMap((f) => columnOf(f) ?? [])).size > 1;
function aboutText(given: Finding[], text: string): { found: Finding[]; isNamed: boolean } {
  // A model can hold a mediator that also changes an arrow: the same three names, and two questions. The words tell which.
  const rest = withoutNames(text, given.flatMap((f) => f.names));
  const apart = asksOfChange(rest) ? given : given.filter((f) => !f.key.startsWith("moderation:"));
  const all = apart.length > 0 ? apart : given;
  const namedBy = (plain: boolean) => {
    const share = mentioned(text, all.flatMap((f) => f.names), plain);
    return all.filter((f) => f.key !== "model" && f.names.length > 0 && f.names.every((n) => share(n) >= HALF));
  };
  // "Score" is in the text about many things, so it counts only where no other name is meant.
  const named = all.length < 2 ? [] : namedBy(false).length > 0 ? namedBy(false) : namedBy(true);
  // The route through a third column says more than the two ends of it.
  const longest = Math.max(0, ...named.map((f) => f.names.length));
  const exact = named.filter((f) => f.names.length === longest);
  // Several findings can be about the same columns: the one that the analysis is made for leads.
  const leading = exact.filter((f) => f.main);
  if (exact.length > 0) return { found: leading.length > 0 ? leading : exact, isNamed: true };
  // That a route changes does not answer whether there is a route.
  const changing = [MEDIATES, THROUGH].some((way) => way.test(rest)) ? ROUTE_CHANGES.test(rest) : NOT_FOR_ALL.some((way) => way.test(rest));
  const main = all.filter((f) => f.main && (changing || !f.key.startsWith("change:")));
  // That places differ is no answer about a factor. The words name neither as a whole here, so they must at least speak of places.
  const factors = main.some((f) => f.key === "places") && !aboutPlaces(text.replace(VOWELS, "")) ? all.filter((f) => f.key.startsWith("factor:")) : [];
  return { found: factors.length > 0 ? factors : main, isNamed: false };
}

/** What people belong to, by any name. "Pupils of a school", "in schools", "school climate" and "place of residence" are about something else. */
const PLACES =
  /(?<!(?<!\p{L})(?:طلاب|طلبة|تلاميذ|معلمي|معلمات|معلمين|[أا]ساتذة|مديري|موظفي|عاملين|عاملي|عمال|مرضى|نوع|حجم|نمط|مناخ|ثقافة|بيئة|(?:داخل|في)(?:\s+(?:جميع|كل|هذه))?|ال[اإ]نتماء)\s+)(?<!\p{L})[ول]?(?:ال|لل)?(?:مدرس[ةه]|مدارس|فصول|فصل(?!\s+(?:ال)?دراسي)|صفوف|شعب[ةه]?|مستشفى|مستشفيات|شرك[ةه]|شركات|جامعات|جامع[ةه]|كليات|كلي[ةه]|فروع|فرع|بنوك|بنك|مكان(?!\s+(?:ال)?(?:سكن|[إا]قام[ةه]|ميلاد|عيش))|[أا]ماكن)(?!\p{L})|(?<!\b(?:in|inside|within|at|of)\s(?:the\s|a\s|all\s)?)\b(?:schools?|class(?:es|rooms?)?|hospitals?|clinics?|compan(?:y|ies)|universit(?:y|ies)|colleges?|branch(?:es)?|banks?|places?|sites?)\b(?!\s(?:pupils?|students?|children|teachers?|staff|employees?|workers?|nurses?|patients?|principals?|types?|size|level|climate|culture|environment|attendance|grades?|of\s(?:residence|birth|living))\b)/iu;
/** Where a hypothesis says what a difference goes by, that alone tells, up to where it says among whom. */
const GOES_BY = /(?:[تي]عز[ىيو]\S*|لمتغير|وفق\S*|حسب|باختلاف|\b(?:due to|according to|attribut\w+ to|by))\s+(.+?)(?=\s(?:لدى|في|بين|بال\S+|among|across|in|for)(?:\s|$)|[.,،؛;]|$)/iu;
/** Two groups of people are no places. */
const PEOPLE = /(?<!\p{L})(?:ال|لل|و|وال)?(?:ذكور|[إا]ناث|جنسين|جنس)(?!\p{L})|\b(?:men|women|boys?|girls?|males?|females?|sex(?:es)?|gender)\b/iu;
function aboutPlaces(text: string): boolean {
  const by = GOES_BY.exec(text)?.[1];
  return by === undefined ? PLACES.test(text) && !PEOPLE.test(text) : PLACES.test(by);
}

/** Marks that Arabic writes above and below its letters. */
const VOWELS = /[\u064b-\u0652\u0640]/g;
const MEDIATES = /وسيط|وساط|(ي|ت)توسط|غير (ال)?مباشر|\bmediat|\bindirect/i;
const MODERATES = /معدل|(ي|ت)عدل|\bmoderat|\binteract/i;
const THROUGH = /من خلال|عبر |عن طريق|بواسط[ةه]|\bthrough\b|\bvia\b/i;
/** Two arrows beside each other, such as "the effect of A does not differ from the effect of B". Names of columns stand as "…". */
const COMPARED = /[يت]ختلف .*عن (ال)?(علاق[ةه]|[أا]ثر|ت[أا]ثير) (بين )?…|\bdiffers? from the (relation\w*|effect|impact|influence) (of|between) (the )?…/i;
/** Words of change in a text about a route, where "a role in the relationship" speaks of the route itself. */
const ROUTE_CHANGES = /[يت]عدل|(ال|ك|دور[اه]? |متغير )معدل|تعديل|مشروط|حسب|باختلاف|[يت]ختلف|[يت]تغير|[أا]قو[يى]|[أا]ضعف|\b(moderat|interact|conditional|contingent|depend|differ|chang|stronger|weaker)|\bvar(y|ies)\b/i;
/**
 * Ways to say that a relationship is not the same for everyone. "معدل" alone also means a rate, and "stronger than"
 * compares two arrows, so each needs the words around it.
 */
const NOT_FOR_ALL = [
  /[يت]عدل|(ال|ك|دور[اه]? |متغير )معدل|معدلا|\bmoderat|\binteract/i,
  /تعديل (ال)?(علاق|[أا]ثر|ت[أا]ثير)/,
  /[يت](عتمد|توقف) (ال)?(علاق|[أا]ثر|ت[أا]ثير)/,
  /تفاعل (بين|ال)|[أا]ثر (ال|لل)?تفاعل/,
  /(على|في) (ال)?(علاق[ةه]|[أا]ثر|ت[أا]ثير)/,
  /قو[ةه] (ال)?(علاق|[أا]ثر|ت[أا]ثير)/,
  /[يت](عزز|قوي|ضعف|زيد|قلل|خفف|غير|تغير|ختلف)\S*( \S+){0,4} (ال)?(علاق|[أا]ثر|ت[أا]ثير)/,
  /(علاق|[أا]ثر|ت[أا]ثير)\S*( \S+){0,6} (حسب|باختلاف|[يت]ختلف|[يت]تغير|[أا]قو[يى] (عند|لدى|كلما)|[أا]ضعف (عند|لدى|كلما))/,
  /\b(affect|influenc|impact|shap|chang|strengthen|weaken|buffer|amplif|dampen|enhanc|reduc)\w*( \S+){0,2} (on )?the (relation|link|association|effect|impact|influence)/i,
  /\b(effect|impact|influence|role) (on|in) the (relation|link|association|effect)|\b(contingent|conditional) (up)?on\b|\bthe (higher|lower|more|less)\b.*\bthe (stronger|weaker)\b/i,
  /\b(strengthen|weaken|buffer|amplif|dampen)/i,
  /\bdiffers? from the (relation|effect|impact|influence)/i,
  /\bdepends? (up)?on\b|\bvar(y|ies) (with|by|across|according)|\bchanges? (with|by|across|according)|\bdiffers? (by|with|across|between|according)/i,
  /\b(stronger|weaker) (for|when|among|at|in|with)\b/i,
];
/** A text without the names of the columns, which say nothing about the question: one can be called "Interaction". */
function withoutNames(text: string, names: string[]): string {
  const own = [...new Set(names.flatMap((n) => words(n)))].filter((w) => w.length > 1 && !FILLERS.has(w));
  return text
    .replace(VOWELS, "")
    .split(/\s+/)
    .map((w) => (words(w).flatMap(forms).some((f) => own.some((o) => same(f, o))) ? "…" : w))
    .join(" ");
}
/** Whether a text asks if a relationship changes. */
function asksOfChange(rest: string): boolean {
  if ([MEDIATES, THROUGH].some((other) => other.test(rest))) return false;
  return !COMPARED.test(rest) && NOT_FOR_ALL.some((way) => way.test(rest));
}

/** What the words of a hypothesis ask for, the most telling words first: "أثر الوسيط" speaks of a mediator before it speaks of an effect. */
const ASKED: [RegExp, AnalysisKind[]][] = [
  [MEDIATES, ["mediation", "pls", "sem"]],
  [MODERATES, ["moderation", "factorial"]],
  [/فروق|فرق|(ي|ت)ختلف|اختلاف|\bdiffer/i, ["compare_groups", "factorial", "repeated", "outcomes"]],
  [/[أا]ثر|ت[أا]ثير|(ي|ت)[ؤو]ثر|تنب[ؤو]|(ي|ت)تنب[أا]|(ي|ت)سهم|(ي|ت)فسر|\beffects?\b|\baffect|\binfluenc|\bimpact|\bpredict/i, ["regression", "blocks", "importance", "logistic", "pls", "sem"]],
  [/ارتباط|(ي|ت)رتبط|علاقة|\bcorrelat|\brelat|\bassociat/i, ["correlation", "partial", "association"]],
];
/** Whether a result is of the kind that the words of a text ask for. It only decides between results that fit the text equally well. */
export function suits(result: DataAnalysisResult, text: string): number {
  const asked = ASKED.filter(([words]) => words.test(text.replace(VOWELS, "")));
  // A PLS-SEM model answers a question about a moderator only when it has one.
  const at = asked.findIndex(([words, kinds]) => kinds.includes(result.analysis) || (words === MODERATES && find(result, "pls_moderation") !== undefined));
  return at < 0 ? 0 : asked.length - at;
}

/** The results that fit a text, best first. */
export const fitting = <T extends { result: DataAnalysisResult }>(items: T[], text: string, count: number): T[] =>
  items
    .map((item) => ({ item, score: fit(item.result, text), kind: suits(item.result, text), columns: new Set(findingsOf(item.result, "en").flatMap((f) => f.names)).size }))
    .filter((x) => x.score > 0)
    // Of two that fit alike, the one about fewer other columns is closer to the question.
    .sort((a, b) => b.score - a.score || b.kind - a.kind || a.columns - b.columns)
    .slice(0, count)
    .map((x) => x.item);

/** How well a result fits a text: how many of the columns behind it are mentioned. */
function fit(result: DataAnalysisResult, text: string): number {
  const columns = findingsOf(result, "en").map((f) => f.names);
  if (columns.length === 0) return 0;
  const groups = result.group ? (find(result, "group_stats") ?? find(result, "group_ranks"))?.rows.flatMap((r) => r.label.names) ?? [] : [];
  const share = (plain: boolean) => mentioned(text, columns.flat().filter((n) => !groups.includes(n)), plain);
  const [named, plainly] = [share(false), share(true)];
  const score = (names: string[], plain: boolean) => {
    const distinct = [...new Set(names)].filter((n) => !groups.includes(n));
    const of = plain ? plainly : named;
    const parts = distinct.map((n) => (n === result.group ? Math.max(of(n), ...groups.map((g) => mentions(text, g))) : of(n)));
    // Every column must be mentioned, at least in part.
    return parts.length > 0 && parts.every((v) => v >= HALF) ? parts.reduce((a, b) => a + b, 0) : 0;
  };
  const best = (plain: boolean) => Math.max(...columns.map((names) => score(names, plain)));
  return best(false) || best(true) / 2;
}
