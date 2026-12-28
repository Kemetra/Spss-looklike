import type { MethodId } from "../views/plannedMethods";

/** Texts about the methods that a research plan names. */

type Pair = readonly [en: string, ar: string];
const NAMES: Record<MethodId, Pair> = {
  means: ["Means and standard deviations", "المتوسطات والانحرافات المعيارية"],
  counts: ["Counts and percentages", "التكرارات والنسب المئوية"],
  alpha: ["Cronbach's alpha", "معامل ألفا كرونباخ"],
  omega: ["McDonald's omega", "معامل أوميجا"],
  halves: ["Split halves", "التجزئة النصفية"],
  items: ["The correlation of each item with its axis", "ارتباط كل فقرة بمحورها"],
  shape: ["The check of a normal distribution", "فحص التوزيع الطبيعي"],
  factors: ["Exploratory factor analysis", "التحليل العاملي الاستكشافي"],
  bias: ["Common-method bias", "تحيز الطريقة المشتركة"],
  cfa: ["Confirmatory factor analysis", "التحليل العاملي التوكيدي"],
  pearson: ["Pearson's correlation", "معامل ارتباط بيرسون"],
  spearman: ["Spearman's correlation", "معامل ارتباط سبيرمان"],
  partial: ["Partial correlation", "الارتباط الجزئي"],
  t_pair: ["t-test for the same people twice", "اختبار ت لعينتين مرتبطتين"],
  t_one: ["t-test for one sample", "اختبار ت لعينة واحدة"],
  t_two: ["t-test for two groups", "اختبار ت لعينتين مستقلتين"],
  anova: ["One-way analysis of variance", "تحليل التباين الأحادي"],
  anova_two: ["Two-way analysis of variance", "تحليل التباين الثنائي"],
  ancova: ["Analysis of covariance", "تحليل التباين المصاحب"],
  manova: ["Multivariate analysis of variance", "تحليل التباين المتعدد"],
  repeated: ["Analysis of variance for repeated measurements", "تحليل التباين للقياسات المتكررة"],
  mann_whitney: ["Mann-Whitney test", "اختبار مان ويتني"],
  kruskal: ["Kruskal-Wallis test", "اختبار كروسكال واليس"],
  wilcoxon: ["Wilcoxon test", "اختبار ويلكوكسون"],
  friedman: ["Friedman test", "اختبار فريدمان"],
  chi_square: ["Chi-square test", "اختبار مربع كاي"],
  simple: ["Simple regression", "الانحدار البسيط"],
  multiple: ["Multiple regression", "الانحدار المتعدد"],
  missing: ["The check of who is missing (non-response or dropout)", "فحص الغائبين (عدم الاستجابة أو التسرب)"],
  stepwise: ["Stepwise regression", "الانحدار التدريجي"],
  blocks: ["Hierarchical regression", "الانحدار الهرمي"],
  vif: ["The check that the factors do not overlap (VIF)", "فحص تداخل العوامل (VIF)"],
  logistic: ["Logistic regression", "الانحدار اللوجستي"],
  mediation: ["Mediation analysis", "تحليل الوساطة"],
  moderation: ["Moderation analysis", "تحليل المتغير المعدِّل"],
  pls: ["Structural equations by PLS", "المعادلات البنائية بطريقة PLS"],
  sem: ["Structural equations", "المعادلات البنائية"],
  correction: ["A correction for several tests, such as Bonferroni", "تصحيح الاختبارات المتعددة، مثل بونفيروني"],
};
export const methodName = (id: MethodId, locale: "ar" | "en") => NAMES[id][locale === "ar" ? 1 : 0];

const en = {
  title: "What your plan says it will use",
  hint: "The app reads the names of the methods in your plan, and lays them beside this map. It does this on your computer.",
  there: (names: string) => `On the map: ${names}.`,
  all: (names: string) => `The map has every method that your plan names: ${names}.`,
  says: (section: string) => `Your plan says, in ${section}:`,
  saysPlain: "Your plan says:",
  add: "It is added before the hypotheses",
  other: (names: string) => `The map answers this question in another way: ${names}. If your plan or your supervisor asks for this very method, change the analysis of its hypothesis.`,
  asked: "Your answer to the question about the hypotheses with one outcome decides this.",
  missing: "No hypothesis on the map is tested with it. If your plan has a hypothesis that needs it, add that hypothesis or change its analysis.",
  noColumns: "The map has nothing that it can be calculated from, such as an axis with its items.",
  notDone: "The app has no such analysis, because it picks the factors by the results themselves. Ask your supervisor whether a multiple or a hierarchical regression will do.",
  correction: "The app corrects p-values inside one analysis, such as several correlations or several pairs of groups, and the result says so. It does not correct for the number of hypotheses, and the chapter says that too. Ask your supervisor which of the two your plan means.",
  /** In the results chapter. */
  left: (name: string) => `Your plan names this, and no result of the chapter is one: ${name}`,
  leftMore: "Your examiners may ask about it.",
  notNeeded: "It is not needed",
};

const ar: typeof en = {
  title: "ما تقول خطتك إنها ستستخدمه",
  hint: "يقرأ البرنامج أسماء الأساليب في خطتك ويقارنها بهذه الخريطة. يتم هذا على جهازك.",
  there: (names) => `موجود في الخريطة: ${names}.`,
  all: (names) => `في الخريطة كل ما ذكرته خطتك: ${names}.`,
  says: (section) => `تقول خطتك في ${section}:`,
  saysPlain: "تقول خطتك:",
  add: "يُضاف قبل الفرضيات",
  other: (names) => `تجيب الخريطة عن السؤال نفسه بطريقة أخرى: ${names}. إن طلبت خطتك أو مشرفك هذا الأسلوب بعينه، فغيّر تحليل الفرضية.`,
  asked: "تحدده إجابتك عن سؤال الفرضيات التي لها نتيجة واحدة.",
  missing: "لا تُختبر به أي فرضية في الخريطة. إن كانت في خطتك فرضية تحتاجه، فأضفها أو غيّر تحليلها.",
  noColumns: "ليس في الخريطة ما يُحسب منه، مثل محور له فقرات.",
  notDone: "ليس في البرنامج هذا التحليل، لأنه يختار العوامل بناءً على النتائج نفسها. اسأل مشرفك هل يكفي الانحدار المتعدد أو الهرمي.",
  correction: "يصحح البرنامج القيم الاحتمالية داخل التحليل الواحد، مثل عدة ارتباطات أو عدة أزواج من المجموعات، وتذكر النتيجة ذلك. ولا يصحح حسب عدد الفرضيات، ويذكر الفصل ذلك أيضًا. اسأل مشرفك أيهما تقصد خطتك.",
  left: (name) => `ذكرته خطتك وليس بين نتائج الفصل: ${name}`,
  leftMore: "قد يسألك عنه المناقشون.",
  notNeeded: "لا أحتاجه",
};

export const plannedMethodsText = { en, ar };
