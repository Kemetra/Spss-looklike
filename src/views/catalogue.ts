import { dataAnalysisText } from "../i18n/dataAnalysis";
import type { KINDS } from "./analysisChoices";

/** Where each analysis stands on the page that lists them all, and the words that find it. */
type Pair = readonly [en: string, ar: string];
export type Kind = (typeof KINDS)[number];
export type GroupId = "describe" | "survey" | "differences" | "time" | "relations" | "factors" | "models" | "people";

export const GROUPS: Record<GroupId, Pair> = {
  describe: ["Describe the sample", "وصف العينة"],
  survey: ["Questionnaire and raters", "الاستبيان والمحكمون"],
  differences: ["Differences between groups", "الفروق بين المجموعات"],
  time: ["Change over time", "التغير مع الوقت"],
  relations: ["Relationships", "العلاقات"],
  factors: ["Factors and a result", "عوامل ونتيجة"],
  models: ["Models", "النماذج"],
  people: ["Kinds of people", "أنواع الناس"],
};

/** The groups that stand under one another in each column of the page. */
export const COLUMNS: readonly (readonly GroupId[])[] = [
  ["describe", "differences", "time"],
  ["survey", "relations", "people"],
  ["factors", "models"],
];

export interface Entry {
  group: GroupId;
  /** Short enough for one line. The full name is on the page of the analysis. */
  name: Pair;
  /** The name of the method, for those who know it. */
  term: Pair;
  /** Other words that people look for, in either language. */
  also?: string;
}

/** In the order of the page. A new kind of analysis does not compile until it has a place here. */
export const CATALOGUE: Record<Kind, Entry> = {
  descriptives: { group: "describe", name: ["Means and percentages", "المتوسطات والنسب"], term: ["descriptives", "وصفي"], also: "frequencies descriptives standard deviation percent تكرارات نسب مئوية وصفي متوسط حسابي انحراف معياري الإحصاء الوصفي" },
  item_table: { group: "describe", name: ["Table of axis items", "جدول فقرات المحور"], term: ["relative weight", "الوزن النسبي"], also: "relative weight likert وزن نسبي ليكرت رتبة" },
  many_choices: { group: "describe", name: ["Choose all that apply", "اختر كل ما ينطبق"], term: ["multiple response", "استجابات متعددة"], also: "multiple response متعدد الاختيارات" },
  preferences: { group: "describe", name: ["What do people prefer?", "ماذا يفضل الناس؟"], term: ["ranking", "ترتيب"], also: "ranking paired comparisons ترتيب تفضيل" },
  answer_map: { group: "describe", name: ["A map of the answers", "خريطة الإجابات"], term: ["correspondence", "التناظر"], also: "correspondence analysis تحليل التناظر" },
  who_missing: { group: "describe", name: ["Who is missing?", "من الغائب؟"], term: ["non-response", "عدم الاستجابة"], also: "attrition dropout nonresponse response rate late respondents armstrong overton goodness of fit غياب تسرب فاقد نسبة الاستجابة تحيز عدم الاستجابة المتأخرون" },
  weighted: { group: "describe", name: ["Correct the sample", "تصحيح العينة"], term: ["weights", "الأوزان"], also: "raking weighting ترجيح" },

  choices: { group: "describe", name: ["How do people choose?", "كيف يختار الناس؟"], term: ["conjoint", "المفاضلة"], also: "choice experiment dce conditional logit تجارب الاختيار" },

  reliability: { group: "survey", name: ["Reliability", "ثبات الاستبيان"], term: ["alpha", "ألفا"], also: "cronbach alpha cronbach's كرونباخ ألفا كرونباخ الثبات" },
  steadiness: { group: "survey", name: ["More reliability checks", "طرق أكثر للثبات"], term: ["omega", "أوميغا"], also: "split half guttman test retest تجزئة نصفية جتمان إعادة الاختبار" },
  find_factors: { group: "survey", name: ["Find the axes", "اكتشف المحاور"], term: ["EFA", "استكشافي"], also: "exploratory factor analysis pca kmo التحليل العاملي الاستكشافي" },
  fairness: { group: "survey", name: ["Is the comparison fair?", "هل المقارنة عادلة؟"], term: ["invariance", "تكافؤ القياس"], also: "measurement invariance تكافؤ القياس" },
  method_bias: { group: "survey", name: ["One way of answering?", "هل أثرت طريقة القياس الواحدة؟"], term: ["Harman", "هارمان"], also: "common method bias variance cmb cmv harman single factor full collinearity vif تحيز الطريقة المشتركة العامل الواحد" },
  test_items: { group: "survey", name: ["The items of a test", "أسئلة الاختبار"], term: ["KR-20", "KR-20"], also: "difficulty discrimination kr-20 صعوبة تمييز كودر" },
  answer_signs: { group: "survey", name: ["Who really answered?", "من أجاب بجدية؟"], term: ["careless", "إجابة عشوائية"], also: "careless responding إجابة عشوائية" },
  raters: { group: "survey", name: ["Do the raters agree?", "هل المحكمون متفقون؟"], term: ["ICC, kappa", "ICC، كابا"], also: "icc fleiss kappa content validity cvi صدق المحتوى محكمين" },
  readers: { group: "survey", name: ["Do two people agree?", "هل يتفق شخصان؟"], term: ["kappa", "كابا"], also: "cohen كوهين" },
  agreement: { group: "survey", name: ["When two people disagree", "عندما يختلف شخصان"], term: ["response surface", "سطح الاستجابة"], also: "response surface polynomial dyadic سطح الاستجابة" },

  compare_groups: { group: "differences", name: ["Compare groups", "المقارنة بين المجموعات"], term: ["t, ANOVA", "ت، أنوفا"], also: "t-test welch mann-whitney kruskal scheffe one way anova significant differences فروق دالة ت تست تي تست تيست اختبار ت تحليل التباين الأحادي مان ويتني كروسكال شيفيه" },
  factorial: { group: "differences", name: ["Compare by two columns", "المقارنة بعمودين معًا"], term: ["ANCOVA", "أنكوفا"], also: "two-way anova تحليل التباين الثنائي التغاير" },
  known_number: { group: "differences", name: ["Compare with a known number", "مقارنة برقم معروف"], term: ["one-sample t", "ت لعينة واحدة"], also: "one-sample t test binomial اختبار ت لعينة واحدة" },
  mixed_design: { group: "differences", name: ["Groups before and after", "مجموعات قبل وبعد"], term: ["mixed ANOVA", "تباين مختلط"], also: "mixed anova control experimental تجريبية ضابطة قبلي بعدي" },
  outcomes: { group: "differences", name: ["Many results in one table", "نتائج كثيرة في جدول"], term: ["Holm", "هولم"], also: "bonferroni holm multiple comparisons بونفيروني" },
  manova: { group: "differences", name: ["Groups on several results at once", "مجموعات في عدة نتائج معًا"], term: ["MANOVA", "MANOVA"], also: "mancova multivariate analysis of variance discriminant pillai wilks hotelling تحليل التباين المتعدد المتغيرات بيلاي ويلكس مانوفا" },

  repeated: { group: "time", name: ["Same people, more than once", "نفس الأشخاص أكثر من مرة"], term: ["paired t", "ت المترابطة"], also: "paired t-test repeated measures wilcoxon friedman عينات مرتبطة قياسات متكررة ويلكوكسون فريدمان قبلي بعدي" },
  growth: { group: "time", name: ["Three times or more", "ثلاث مرات أو أكثر"], term: ["growth model", "نموذج النمو"], also: "growth curve longitudinal منحنى النمو تتبعي" },
  trend_change: { group: "time", name: ["Did a trend change?", "هل تغير الاتجاه؟"], term: ["time series", "سلسلة زمنية"], also: "interrupted time series سلسلة زمنية" },
  waiting: { group: "time", name: ["How long until it happens", "كم من الوقت حتى يحدث؟"], term: ["survival", "البقاء"], also: "kaplan-meier cox كابلان ماير كوكس" },

  correlation: { group: "relations", name: ["How columns relate", "العلاقة بين الأعمدة"], term: ["Pearson", "بيرسون"], also: "correlation spearman relationship ارتباط سبيرمان معامل الارتباط مصفوفة الارتباط" },
  association: { group: "relations", name: ["How two categories relate", "العلاقة بين تصنيفين"], term: ["chi-square", "كاي تربيع"], also: "chi square mcnemar fisher crosstab كا2 مربع كاي ماكنمار فيشر جدول تقاطعي" },
  pair_links: { group: "relations", name: ["Stronger for one of two people?", "أقوى عند أحد الطرفين؟"], term: ["actor-partner", "الفاعل والشريك"], also: "apim actor partner interdependence dyadic dyads couples actor effect partner effect أزواج ثنائي الطرفان أم وأب نموذج الفاعل والشريك" },
  partial: { group: "relations", name: ["Relation with one thing constant", "علاقة مع تثبيت شيء"], term: ["partial r", "ارتباط جزئي"], also: "partial correlation ارتباط جزئي" },

  regression: { group: "factors", name: ["Factors and one result", "عدة عوامل ونتيجة"], term: ["regression", "الانحدار"], also: "linear regression multiple regression effect impact ols hc3 انحدار خطي بسيط انحدار خطي متعدد تأثير أثر" },
  blocks: { group: "factors", name: ["Factors in steps", "عوامل على خطوات"], term: ["hierarchical", "هرمي"], also: "hierarchical regression r2 change الانحدار الهرمي" },
  importance: { group: "factors", name: ["Which factor matters most?", "أي العوامل أهم؟"], term: ["LMG", "LMG"], also: "relative importance shapley dominance أهمية نسبية" },
  turning: { group: "factors", name: ["Turning point", "نقطة التحول"], term: ["threshold", "عتبة"], also: "threshold segmented breakpoint عتبة" },
  logistic: { group: "factors", name: ["A result with two answers", "نتيجة لها إجابتان"], term: ["logistic", "لوجستي"], also: "logistic regression odds ratio الانحدار اللوجستي" },
  many_answers: { group: "factors", name: ["Three answers or more", "ثلاث إجابات أو أكثر"], term: ["ordinal", "ترتيبي"], also: "ordinal multinomial regression انحدار ترتيبي متعدد الحدود" },
  counts: { group: "factors", name: ["A result that counts", "نتيجة عبارة عن عدد"], term: ["Poisson", "بواسون"], also: "negative binomial ذات الحدين السالب" },
  missing_answers: { group: "factors", name: ["With missing answers", "مع إجابات ناقصة"], term: ["imputation", "تعويض"], also: "multiple imputation missing data قيم مفقودة تعويض" },
  nested: { group: "factors", name: ["People inside places", "أشخاص داخل أماكن"], term: ["multilevel", "متعدد المستويات"], also: "multilevel hlm mixed model متعدد المستويات" },

  mediation: { group: "models", name: ["Through what?", "من خلال ماذا؟"], term: ["mediation", "الوساطة"], also: "process hayes indirect effect mediator mediating variable متغير وسيط المتغيرات الوسيطة أثر غير مباشر" },
  moderation: { group: "models", name: ["When is it stronger?", "متى تقوى العلاقة؟"], term: ["moderation", "المعدِّل"], also: "interaction process hayes moderator moderating variable متغير معدل متغير مُعدِّل تفاعل" },
  pls: { group: "models", name: ["Several axes", "عدة محاور"], term: ["PLS-SEM", "PLS-SEM"], also: "smartpls path model نموذج مسارات سمارت" },
  sem: { group: "models", name: ["As in AMOS", "مثل AMOS"], term: ["CFA, SEM", "CFA, SEM"], also: "confirmatory factor analysis structural equation التحليل العاملي التوكيدي المعادلات البنائية أموس" },
  cause_map: { group: "models", name: ["Draw the causes", "ارسم الأسباب"], term: ["DAG", "DAG"], also: "dag cause map causal خريطة سببية" },
  theories: { group: "models", name: ["Two theories face to face", "مواجهة نظريتين"], term: ["Bayes", "بايز"], also: "model comparison aic bic مقارنة نماذج" },
  must_have: { group: "models", name: ["What is a must?", "شرط لا بد منه"], term: ["NCA", "NCA"], also: "necessary condition analysis شرط ضروري" },
  recipes: { group: "models", name: ["Recipes for a result", "توليفات الأسباب"], term: ["QCA", "QCA"], also: "fuzzy set qualitative comparative fsqca وصفات" },

  clusters: { group: "people", name: ["Divide into groups", "تقسيم إلى مجموعات"], term: ["clusters", "عنقودي"], also: "k-means cluster analysis التحليل العنقودي" },
  profiles: { group: "people", name: ["Hidden kinds of people", "الأنواع المختفية"], term: ["latent", "كامن"], also: "lpa mixture البروفايل الكامن" },
};

const ALL = Object.keys(CATALOGUE) as Kind[];
export const kindsOf = (group: GroupId): Kind[] => ALL.filter((k) => CATALOGUE[k].group === group);

/** One spelling for the letters that people write in several ways, without vowel marks. */
export const plain = (text: string): string =>
  text
    .toLowerCase()
    .normalize("NFKC")
    .replace(/[\u064b-\u065f\u0670\u0640]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

const words = (k: Kind) => {
  const { name, term, also } = CATALOGUE[k];
  const full = [dataAnalysisText.en.kinds[k], dataAnalysisText.ar.kinds[k]];
  return {
    names: plain([...name, ...term, also ?? "", ...full.map((f) => f[0])].join(" ")),
    help: plain(full.map((f) => f[1]).join(" ")),
  };
};
const INDEX = ALL.map((kind) => ({ kind, ...words(kind) }));

/** Analyses whose words begin with every word typed, in either language. The whole phrase comes before its words apart, and names before explanations. */
export function search(typed: string): Kind[] {
  const wanted = plain(typed).split(" ").filter(Boolean);
  if (wanted.length === 0) return [];
  const starts = (text: string, w: string) => text.split(" ").some((x) => x.startsWith(w) || (x.startsWith("ال") && x.slice(2).startsWith(w)));
  const hits = (text: string) => wanted.every((w) => starts(text, w));
  const byName = INDEX.filter((x) => hits(x.names));
  const byHelp = INDEX.filter((x) => !byName.includes(x) && hits(`${x.names} ${x.help}`));
  const phrase = wanted.join(" ");
  /** 0: a name has just these words. 1: a name goes on from them. 2: they stand apart. */
  const far = ({ names }: { names: string }) => {
    const text = ` ${names} `.replace(/ ال/g, " ");
    const asked = phrase.replace(/(^| )ال/g, "$1");
    return text.includes(` ${asked} `) ? 0 : text.includes(` ${asked}`) ? 1 : 2;
  };
  return [...byName.sort((a, b) => far(a) - far(b)), ...byHelp].map((x) => x.kind);
}

const RECENT = "thesis-studio-recent-analyses";
const MOST_RECENT = 5;
const STARRED = "thesis-studio-starred-analyses";

/** A saved list in its order. What this version does not know is left out. */
function savedKinds(key: string): Kind[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(saved) ? ALL.filter((k) => saved.includes(k)).sort((a, b) => saved.indexOf(a) - saved.indexOf(b)) : [];
  } catch {
    return [];
  }
}
function saveKinds(key: string, kinds: Kind[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(kinds));
  } catch {
    // Private storage unavailable: nothing is remembered.
  }
}

export const recentKinds = (): Kind[] => savedKinds(RECENT).slice(0, MOST_RECENT);
export const rememberKind = (kind: Kind): void => saveKinds(RECENT, [kind, ...recentKinds().filter((k) => k !== kind)].slice(0, MOST_RECENT));

/** The analyses that the person marked with a star, the newest last. */
export const starredKinds = (): Kind[] => savedKinds(STARRED);
export function toggleStar(kind: Kind): Kind[] {
  const now = starredKinds();
  const next = now.includes(kind) ? now.filter((k) => k !== kind) : [...now, kind];
  saveKinds(STARRED, next);
  return next;
}
