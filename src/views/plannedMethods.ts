import type { DataAnalysisResult, DatasetSummary } from "../types/dataAnalysis";
import type { Choices } from "./analysisChoices";
import { testKey } from "./findings";
import { cutAround, headingOf, saysHow, sentencesOf, type PlanSection } from "./planText";
import { plainText } from "./questionnaire";

/** The methods that a plan names, beside the analyses that are there. All of it is found here: nothing is sent. */

/** Descriptions that a chapter holds only when the plan names them. */
const EXTRAS = ["shape", "omega", "factors", "relations", "ranks"] as const;
export type Extra = (typeof EXTRAS)[number];
export const isExtra = (kind: string): kind is Extra => EXTRAS.some((e) => e === kind);

interface Method {
  /** Read in a sentence after `plainText`: no signs, one form of alef, and ه for ة. */
  words: RegExp;
  /** What is said about it as well, or it is another method. */
  needs?: RegExp;
  /** What is said about it makes it another method with the same name. */
  unless?: RegExp;
  /** The analyses that are this method, by the keys of `findings.ts`, or "shape" and "vif" for a part of one. */
  is: string[];
  /** Analyses that answer the same question in another way. */
  near?: string[];
  /** The description that brings it, without a choice by the person. */
  extra?: Extra;
  /** What somebody types who looks for the method and writes nothing else. In a sentence it can be another thing, such as an author. */
  alone?: RegExp;
  /** The app has no analysis of this name. Why, and what answers the same question, is in `notHere.ts`. */
  absent?: true;
}

const ITEMS = /فقر|بنود|عبارات|الاتساق الداخلي|صدق|\bitems?\b|validity/;
const RESIDUALS = /بواقي|البواقي|اخطاء|residual|errors?\b/;
/** "ت", "تي" and "T" are one test in Arabic. */
const T = "(?:ت|تي|t)(?: test)?(?!\\p{L})";
/** "اختبار", and "واختبار" or "باختبار" in the middle of a sentence. */
const TEST = "(?<!\\p{L})[وبفل]?(?:ال)?اختبار(?:ات|ي|ا)?";

const METHODS = {
  means: { words: /المتوسطات?(?: \S+)? ?الحسابي|المتوسط الحسابي|انحرافات? (?:ال)?معياري|الاحصاء الوصفي|\bmeans? and standard deviations?\b|\bdescriptive statistics?\b/u, is: ["descriptives", "item_table"] },
  counts: { words: /التكرارات|النسب المئويه|\bfrequenc(?:y|ies)\b|\bpercentages\b/, is: ["descriptives"] },
  alpha: { words: /كرونباخ|كرنباخ|الفا كرو|\bcronbach\b/, is: ["reliability", "steady_once"] },
  // Omega-3 is a fat, unless the words speak of a scale.
  omega: { words: /اوميجا|اوميغا|mcdonald s omega|\bomega\b/, unless: /^(?!.*(?:ثبات|معامل|فقر|بنود|الفا|محاور|محور|مقياس|reliab|cronbach|alpha|\bitems?\b|\baxis\b|\bscales?\b|mcdonald)).*(?:(?:omega|اومي[جغ]ا) ?(?:[36٣٦]|three\b|ثلاثه)|دهني|احماض|زيت|fatty|\bfish\b|شركه)/, is: ["steady_once"], extra: "omega" },
  halves: { words: /التجزئه النصفيه|\bsplit half\b|سبيرمان براون|\bspearman brown\b/, is: ["steady_once"], extra: "omega" },
  items: { words: /بيرسون|معاملات? (?:ال)?ارتباط|\bcorrelations?\b/, needs: /فقر|بنود|عبارات|الاتساق الداخلي|\bitems?\b/, is: ["reliability", "steady_once"] },
  shape: { words: /التوزيع الطبيعي|اعتدالي|كول?[مو]+[جغق]روف|كولموجوروف|كولمجروف|شابيرو|الالتواء|\bkolmogorov\b|\bshapiro\b|\bskewness\b|\bnormality\b|\bnormal distribution\b|\bnormally distributed\b/, unless: RESIDUALS, is: ["shape"], extra: "shape" },
  factors: { words: /(?<!هارمان (?:\S+ ){0,3}ب?)التحليل العاملي(?! (?:ال)?(?:توكيدي|تاكيدي))|(?<!\bharman (?:s )?(?:(?:one|single) factor )?(?:test )?(?:an? |using |with |by |through |unrotated )*)(?:\bexploratory factor\b|\befa\b|\bprincipal components?\b)/, is: ["find_factors", "components"], extra: "factors" },
  bias: { words: /هارمان|تحيز الطر(?:يقه|ق)|تباين الطر(?:يقه|ق) المشترك|\bharman\b|\bcommon method (?:bias(?:es)?|variances?)\b|\bcmb\b|\bfull collinearity\b/, is: ["method_bias"] },
  cfa: { words: /العاملي (?:ال)?(?:توكيدي|تاكيدي)|\bconfirmatory factor\b|\bcfa\b/, is: ["cfa", "sem", "fairness"], near: ["pls"] },
  pearson: { words: /بيرسون(?: وسبيرم\S*)?|\bpearson(?: s)? and spearman\b|(?:معاملات?|مصفوف\S+) (?:ال)?ارتباط(?!(?: \S+){0,2} (?:ل|لل|ال)?(?:سبيرم|كندال|جزئي|داخل))|\bpearson\b|(?<!intraclass |rank |spearman |partial )\bcorrelation (?:coefficients?|matrix|analysis)\b/, unless: ITEMS, is: ["pearson", "outcomes_relation"], near: ["spearman", "kendall"], extra: "relations" },
  spearman: { words: /سبيرم[اي]?ن(?! براون)|\bspearman\b(?! brown)/, unless: ITEMS, is: ["spearman"], near: ["pearson", "kendall"], extra: "ranks" },
  partial: { words: /الارتباط الجزئي|\bpartial correlations?\b/, is: ["partial", "partial_ranks"] },
  t_pair: { words: new RegExp(`(?<!\\p{L})${T}(?: \\S+){0,2} (?:ال)?(?:مرتبط|مترابط|مزدوج)|(?<!\\p{L})${T} \\S+ (?:ال)?مستقل\\S* و(?:ال)?(?:مرتبط|مترابط|مزدوج)|\\bpaired(?: samples?)?(?: and independent(?: samples?)?)? t\\b|\\bdependent(?: samples?)? t\\b`, "u"), is: ["paired_test"], near: ["wilcoxon"] },
  t_one: { words: new RegExp(`(?<!\\p{L})${T} (?:ل|لل)?(?:ال)?عينه (?:ال)?واحده|\\bone sample t\\b`, "u"), is: ["known_mean"] },
  t_two: {
    words: new RegExp(`${TEST} ${T}|\\bt tests?\\b`, "u"),
    unless: new RegExp(`(?<!\\p{L})${T}(?: \\S+){0,2} (?:ال)?(?:مرتبط|مترابط|مزدوج)|(?<!\\p{L})${T} (?:ل|لل)?(?:ال)?عينه (?:ال)?واحده|\\b(?:paired|dependent|one)(?: samples?)? t\\b`, "u"),
    is: ["welch", "outcomes_two"],
    near: ["mann_whitney"],
  },
  anova: { words: /تحليل التباين(?! (?:ال)?(?:ثنائي|ثلاثي|(?:احادي (?:ال)?)?متعدد(?! (?:ال)?مقارن)|مصاحب|مختلط|مشترك)| للانحدار)|(?<!\bmultivariate )\banova\b|\bone way analysis of variance\b/, unless: /قياسات (?:ال)?متكرره|repeated measures|\b(?:two|three) way\b|(?<!وال|و)ثنائي|المصاحب|انحدار|regression/, is: ["welch_anova", "outcomes_many"], near: ["kruskal"] },
  anova_two: { words: /التباين (?:(?:ال)?احادي و)?(?:ال)?ثنائي(?! (?:ال)?متعدد (?:ال)?متغير)|\btwo way (?:anova|analysis of variance)\b/, is: ["two_way", "two_way_ancova"] },
  manova: { words: /التباين (?:(?:ال)?(?:احادي|ثنائي|مصاحب) )*و?(?:ال)?متعدد(?! (?:ذو |ذي )?(?:ال|لل)?(?:اتجاه|عوامل|عامل|مقارن))|(?<!\p{L})[وبف]?(?:ال)?مان[كو]?وفا|\bman(?:c)?ovas?\b|\bmultivariate (?:analys[ei]s of (?:co)?variance|anc?ovas?)\b/u, is: ["manova", "manova_unequal", "mancova"], near: ["outcomes_two", "outcomes_many"] },
  ancova: { words: /التباين (?:ال)?مصاحب(?! (?:ال)?متعدد)|(?<!\bmultivariate )\bancova\b|(?<!multivariate )\banalysis of covariance\b/, is: ["ancova", "two_way_ancova"] },
  repeated: { words: /قياسات (?:ال)?متكرره|\brepeated measures\b/, is: ["repeated_anova", "mixed_design", "mixed_design_gg"], near: ["friedman"] },
  mann_whitney: { words: /م[اه]ن ?وي?تن[يى]|\bmann whitney\b/, is: ["mann_whitney"], near: ["welch", "outcomes_two"] },
  kruskal: { words: /كروسك[اي]?ل|\bkruskal\b/, is: ["kruskal"], near: ["welch_anova", "outcomes_many"] },
  wilcoxon: { words: /وي?لكوكس[وا]?ن|\bwilcoxon\b/, is: ["wilcoxon"], near: ["paired_test"] },
  friedman: { words: /فريدمان|\bfriedman\b/, is: ["friedman", "preferences_rank"], near: ["repeated_anova"] },
  chi_square: { words: /مربع كاي|كاي تربيع|(?<!\p{L})كا ?2(?!\p{N})|\bchi squared?\b|χ ?2/u, unless: /مطابقه|\bfit\b|\bdf\b/, is: ["n_minus_1", "pearson_chi2", "fisher", "fisher_simulated", "mcnemar", "mcnemar_exact", "many_choices_groups"] },
  simple: { words: /انحدار (?:ال)?(?:خطي )?(?:ال)?بسيط|\bsimple (?:and multiple )?(?:linear )?regressions?\b/, is: ["simple"], near: ["multiple", "blocks"] },
  multiple: { words: /انحدار (?:ال)?(?:خطي )?(?:(?:ال)?بسيط و)?(?:ال)?متعدد|\bmultiple (?:linear )?regressions?\b/, unless: /تدريجي|متدرج|هرمي|\bstepwise\b|\bhierarchical\b/, is: ["multiple", "blocks", "importance"], near: ["simple"] },
  missing: { words: /تحيز (?:عدم|لا) (?:ال)?استجابه|(?:المستجيبين|المستجيبون|المجيبين|المجيبون) (?:ال)?(?:مبكر|متاخر|اوائل)|\bnon ?response bias\b|\battrition (?:analys[ei]s|bias)\b|\b(?:early|late) (?:and|versus|vs|with) (?:early|late) respond\w*/, is: ["who_left", "who_late", "who_asked", "who_population"] },
  stepwise: { words: /انحدار(?: \S+){0,2} (?:ال)?(?:تدريجي|متدرج)|\bstepwise\b/, needs: /^ *stepwise *$|انحدار|طريقه|اسلوب|تدريجي|متدرج|regress|\benter\w*\b|\bmethod\b|\bselect\w*\b|\bentry\b|\belimination\b|\bprocedure\b|\bpredictors?\b/, unless: /\bteach|تدريس/, alone: /\bstepwise\b/, is: [], near: ["multiple", "blocks", "simple"], absent: true },
  blocks: { words: /انحدار(?: \S+){0,2} (?:ال)?هرمي|\bhierarchical (?:multiple |linear )*regressions?\b/, is: ["blocks"], near: ["multiple"] },
  // "الفاعل والشريك" alone may be two people of a story.
  pair_model: { words: /(?:نموذج|تحليل|اسلوب) (?:ال)?(?:اعتماد (?:ال)?متبادل|تاثير (?:ال)?متبادل|ترابط (?:ال)?متبادل)?(?: ?(?:بين|لل?))? ?(?:ال)?فاعل و(?:ال)?شريك|\bactor partner (?:interdependence|models?|effects?|analys[ei]s)\b|\bapim\b/, is: ["pair_links"] },
  vif: { words: /تضخم التباين|(?:تداخل|ازدواج|ازدواجيه|تعدديه) (?:ال)?خطي|(?<!\bfull collinearity (?:\w+ ){0,3})\bvif\b|\bmulticollinearity\b/, is: ["vif"] },
  logistic: { words: /انحدار (?:ال)?لوجستي|\blogistic regressions?\b/, is: ["logistic", "ordered", "unordered"] },
  mediation: { words: /تحليل (?:ال)?(?:وساطه|متغير الوسيط)|الاثر غير المباشر|الاثار غير المباشره|سوبل|\bsobel\b|\bmediation analys[ei]s\b|\bindirect effects?\b/, is: ["mediation", "pls", "sem"] },
  moderation: { words: /تحليل (?:ال)?(?:متغير (?:ال)?معدل|تفاعل)|انحدار(?: \S+){0,2} (?:ال)?تفاعلي|\bmoderation analys[ei]s\b|\bmoderated regressions?\b/, is: ["moderation"], near: ["pls"] },
  pls: { words: /(?:المعادلات (?:ال)?(?:بنائيه|هيكليه)(?: \S+){0,3} )?(?:ب?المربعات الصغري الجزئيه|\b(?:smart ?)?pls\b)|\bstructural equations?(?: \S+){0,4} (?:pls|partial least squares)\b|\bpartial least squares\b/, is: ["pls"], near: ["sem"] },
  sem: { words: /المعادلات (?:ال)?(?:بنائيه|هيكليه)|تحليل المسار(?! (?:ال)?(?:وظيفي|مهني|تعليمي|دراسي|اكاديمي))|\bstructural equations?\b|(?<!\b(?:called|named|mr|dr|prof) )\bamos\b(?! (?:s|(?:and|with) (?:his|her|et|others)|et al)\b)|(?<!\bcareer )\bpath analysis\b/, unless: /المربعات الصغري الجزئيه|\bpls\b|partial least squares/, is: ["sem", "pls"], near: ["mediation"] },
  correction: { words: /بون?فيرون|بونفرون|(?<!\p{L})(?:ب|ل|لل)?هولم(?!\p{L})|تصحيح(?: \S+){0,3} (?:ال)?(?:متعدده|تعدد)|\bbonferroni\b|\bholm\b|\bbenjamini\b|\bfalse discovery rate\b|\b(?:correct|adjust)\S*(?: \S+){0,3} multiple (?:tests|testing|comparisons)\b/u, is: [], near: ["corrected"] },
  // The same number as Friedman's test, where yes is 1 and no is 0. Many plans name his formula for the size of a sample, which is another thing.
  cochran: { words: /(?:اختبار|احصاء|احصائي|احصاءه) (?:q |كيو )?(?:كوكران|كوشران)|(?:كوكران|كوشران) (?:q|كيو)(?!\p{L})|\bcochran(?: s)? q\b/u, unless: /معادله|حجم (?:ال)?عينه|تجانس|sample size|formula|heterogene|homogene|meta analy/, alone: /كوكران|كوشران|\bcochran\b/, is: ["friedman"], absent: true },
  loose_pairs: { words: /(?<!\p{L})lsd(?!\p{L})|اقل فرق (?:معنوي|دال)|\bleast significant difference\b|(?:اختبار\S*|طريقه|اسلوب|مقارن\S*|بعدي\S*)(?: \S+){0,2} (?:و|ل)?دنكا?ن(?!\p{L})|\bduncan(?: s)? (?:new )?(?:multiple|post hoc|tests?|procedure|method|comparisons?)\b|ن[يو]+من ?كولز|نيومان ?كولز|\bnewman keuls\b|\bsnk\b/u, unless: /مخدر|هلوس|تعاطي|ادمان|\bdrugs?\b|hallucin/, alone: /دنكا?ن|\bduncan\b/, is: [], near: ["welch_anova", "outcomes_many"], absent: true },
  // His T3 and C are for groups that differ in spread, and compare every pair.
  dunnett: { words: /(?:اختبار\S*|طريقه|اسلوب|مقارن\S*|بعدي\S*)(?: \S+){0,2} (?:و|ل)?د[او]ن[يو]ت(?!\p{L})|\bdunnett\b(?!(?: s)? (?:t3|c|and|et|\p{N}+)\b)/u, alone: /(?<!\p{L})د(?:ان[يو]?|وني)ت(?!\p{L})/u, is: [], near: ["welch_anova", "outcomes_many"], absent: true },
  anova_three: { words: /التباين (?:ال)?ثلاثي|\bthree way (?:anova|analysis of variance)\b/, is: [], absent: true },
  before_after: { words: /(?:الفرق|الفروق|فرق) في (?:الفروق|الفرق)(?!\p{L})(?! (?:ال)?فردي)|\bdiff(?:erences?)? in diff(?:erences?)?\b(?! scores?\b)/u, is: ["mixed_design", "mixed_design_gg"], absent: true },
  matching: { words: /(?:مطابقه|مزاوجه)(?: \S+){0,2} (?:ال)?(?:ميل|نزعه)(?!\p{L})(?! (?:ال)?(?:مهني|دراسي|علمي|ادبي|نحو))|درج(?:ه|ات) (?:ال)?(?:ميل|نزعه) (?:ال)?احتمالي|\bpropensity (?:scores? )?(?:match\w*|weight\w*|adjust\w*|stratif\w*|analys[ei]s|methods?|models?)\b|\b(?:match|weight|adjust|stratif)\w*(?: \S+){0,3} propensity\b/u, alone: /درج(?:ه|ات) (?:ال)?(?:ميل|نزعه)|\bpropensity\b/, is: [], near: ["ancova", "two_way_ancova", "multiple"], absent: true },
  item_response: { words: /(?:نموذج|نماذج|تحليل|طريقه|اسلوب|قياس|تدريج)(?: \S+)? راش(?!\p{L})|(?:نظري(?:ه|ات)|نموذج|نماذج) (?:ال)?استجابه (?:ل|لل)?(?:ال)?(?:مفرد|فقر|بند|بنود)|\brasch\b(?! (?:and|et|\p{N}+)\b)|\bitem response (?:theory|models?)\b|\birt (?:models?|analys[ei]s|scaling|theory)\b/u, alone: /(?<!\p{L})راش(?!\p{L})|استجابه (?:ل|لل)?(?:ال)?(?:مفرده|فقره)|\birt\b/u, is: [], near: ["test_items"], absent: true },
  probit: { words: /بروبيت|\bprobit\b/, is: [], near: ["logistic"], absent: true },
  forecast: { words: /بوكس ?(?:و ?)?جي?نكنز|التمهيد الاسي|(?<!\p{L})[اأ]ريما(?!\p{L})|\bs?arimax?\b|\bbox jenkins\b|\bexponential smoothing\b|\btime series forecast\w*\b/u, is: [], absent: true },
  long_series: { words: /(?:اختبار\S*|تحليل|منهج\S*|اسلوب)(?: \S+)? (?:ال)?تكامل (?:ال)?مشترك(?! بين (?:ال)?(?:اسر|مدرس|بيت|منزل))|سببيه (?:ل)?جرانجر|(?:اختبار\S*|فحص)(?: \S+)? (?:جرانجر|جذر الوحده)|(?<!\p{L})ardl(?!\p{L})|\bgranger (?:causal\w*|tests?)\b|\bco ?integrat(?:ion|ed)\b|\bunit root\b|\bvector (?:auto ?regress\w*|error correction)\b/u, alone: /تكامل (?:ال)?مشترك|جرانجر|جذر الوحده|\bgranger\b/, is: [], absent: true },
  panel: { words: /(?:ال)?بيانات (?:ال)?(?:لوحيه|بانل|المقطعيه الزمنيه|السلاسل الزمنيه المقطعيه)|اختبار هوسمان|\bpanel (?:data|regressions?)\b|\bhausman (?:tests?|spec\w*)\b/, alone: /هوسمان|\bhausman\b/, is: [], absent: true },
  instruments: { words: /متغير(?:ات)? (?:ال)?اداتيه?|المربعات الصغري (?:(?:ذات|علي|من) )?(?:ال)?مرحلتين|\binstrumental variables?\b|\b(?:two stage least squares|2sls)\b/, is: [], absent: true },
  // A decision tree is also a way of teaching, and neural networks are also in the brain and in school books.
  learning: { words: /الغابات? العشوائيه|(?:خوارزمي\S*|نموذج|نماذج|تصنيف|التنبؤ|تحليل)(?: \S+){0,2} (?:و|ب)?(?:ال)?(?:شجره|اشجار|شجرات) (?:ال)?قرار|شبك(?:ه|ات) (?:ال)?عصبيه (?:ال)?(?:اصطناعي|صناعي)|(?:خوارزمي\S*|نموذج|نماذج|تصنيف|التنبؤ|تحليل)(?: \S+){0,2} (?:و|ب)?(?:ال)?شبك(?:ه|ات) (?:ال)?عصبيه|(?:خوارزمي\S*|نموذج|نماذج) (?:ال)?تعلم (?:ال)?ال[يه](?!\p{L})|\brandom forests?\b|\bdecision trees? (?:models?|analys[ei]s|algorithms?|classif\w*|regressions?)\b|\b(?:algorithms?|classif\w*|predict\w*|models?)(?: \S+){0,4} (?:decision trees?|neural networks?)\b|\bartificial neural\b|\bneural networks? (?:models?|analys[ei]s|algorithms?|classif\w*)\b|شبك(?:ه|ات) (?:ال)?عصبيه لل(?:تنبؤ|تصنيف)|\bneural networks? (?:to|for) (?:predict|classif|forecast)\w*|\bmachine learning (?:models?|algorithms?|classif\w*|(?:to|for) (?:predict|classif|forecast)\w*)\b|\bsupport vector\b|\bxgboost\b/u, unless: /^(?!.*(?:خوارزمي|عشوائيه|تنبؤ|تتنبا|random forest|algorithm|predict|classif|xgboost|support vector)).*(?:تنميه|تدريس|استراتيجي|كتاب|مقرر|الاحياء|الدماغ|\bteach|\bbrain\b|\bbiolog)/, alone: /(?:شجره|اشجار|شجرات) (?:ال)?قرار|شبك(?:ه|ات) (?:ال)?عصبيه|تعلم (?:ال)?ال[يه](?!\p{L})|\bdecision trees?\b|\bneural networks?\b|\bmachine learning\b/u, is: [], absent: true },
  // "التحليل الهرمي" alone is also a hierarchical regression.
  weighing: { words: /عمليه (?:ال)?تحليل (?:ال)?هرمي|تحليل (?:ال)?هرمي(?: \S+){0,3} (?:ال)?(?:بدائل|اولويات|اوزان|معايير|خبراء)|توبسيس|\banalytic(?:al)? hierarchy\b|\bahp\b|\btopsis\b/, unless: /انحدار|regression|allied health/, is: [], absent: true },
  envelopment: { words: /(?:تحليل|اسلوب|نموذج|نماذج) (?:مغلف|تطويق|تغليف|غلاف) (?:ال)?بيانات(?! (?:ال)?(?:منتج|سلع))|التحليل التطويقي|\bdata envelopment\b/, alone: /(?:مغلف|تطويق|غلاف) (?:ال)?بيانات/, is: [], absent: true },
  quantile: { words: /انحدار(?: \S+)? (?:ال)?(?:كميني|تجزيئي|مئيني|كوانتايل)|\bquantile regressions?\b/, is: [], absent: true },
  canonical: { words: /(?:تحليل|معامل\S*) (?:ال)?ارتباط (?:ال)?قانوني|ارتباط (?:ال)?(?:قويم|كانوني)|\bcanonical correlations?\b/, unless: /تمييز|تمايز|discriminant/, alone: /ارتباط (?:ال)?قانوني/, is: [], absent: true },
} satisfies Record<string, Method>;
export type MethodId = keyof typeof METHODS;
/** Methods that no analysis of the app is called by. */
export type AbsentId = { [K in MethodId]: (typeof METHODS)[K] extends { absent: true } ? K : never }[MethodId];
/** In the order of a results chapter. */
export const METHOD_IDS = Object.keys(METHODS) as MethodId[];
/** Methods that the app offers for every study, whether its plan names them or not. */
export const isUsual = (id: MethodId) => id === "means" || id === "counts" || id === "alpha" || id === "items";
export const isMethodId = (id: string): id is MethodId => Object.hasOwn(METHODS, id);
const methodOf = (id: MethodId): Method => METHODS[id];
export const isAbsent = (id: MethodId): id is AbsentId => methodOf(id).absent === true;

/** A method that the plan names, with its own words and the heading above them. */
export interface Named {
  id: MethodId;
  text: string;
  section: string;
  /** The person said that it is not needed. */
  off: boolean;
}

/** What is not done, or done only when something else fails, was not promised. "To see if" is no condition. */
const NOT =
  /(?<!\p{L})[وف]?(?:لم|لن|بدلا|دون|بدون|لا يستخدم|لا يمكن|(?<!ما )اذا|في حال|في حاله|عند عدم)(?!\p{L})|\b(?:not|never|without|instead|rather than|(?<!\b(?:see|test|check|know|ask|learn|determine|examine|assess|explore|establish|evaluate|identify|investigate|decide|find out) )if|unless|in case|otherwise|were it)\b/u;
/**
 * What a request does not want: a refusal straight before the method, or straight behind it. "The data are not normal, so use …" and
 * "I do not know how to run …" refuse no method. An answer too many does less harm than silence about a method that somebody wants.
 */
const REFUSED_BEFORE = new RegExp(
  "(?:(?<!\\p{L})[وف]?(?:لا(?= )|لا داعي|(?:لا|لم|لن) [اتين]?(?:ستخدم|ريد|رغب|طبق|جر|عمل|ستعمل|حتاج|فضل|تم |جوز |سمح )\\S*|(?:عدم|بدون|دون|من غير|بلا|ليس|ليست|بدلا? (?:من|عن)|عوضا عن|تجنب\\S*|احذف\\S*|حذف|ازل|ازاله|استبدل\\S*|استبدال|الغ|الغاء)(?!\\p{L}))" +
    "|\\b(?:(?:do|does|did|is|are|was|were|could|would|should|must|wo|ca)n t|cannot|never|(?<!\\bwhy )not|neither|without|no need (?:for|to)|leave out|(?<!\\b(?:is|are|was|were|has|have) )no|skip|omit|drop|avoid\\w*|remov\\w*|delet\\w*|replac\\w*|instead of|rather than))" +
    "(?: (?:to|use|using|want|need|run|running|apply|do|doing|like|include|perform|the|a|an|any|s|test|استخدام|استخدم|تطبيق|اجراء|الي|ان|في|اي|(?:ال|ل|لل|ب)?اختبار\\S*|طريقه|اسلوب|تحليل|مقارنات|نموذج|معامل))* ?(?:ال|ل|لل|ب)?$",
  "u",
);
/** In a plan these words speak of answers and items: "weak items will be deleted using factor analysis". Only a request takes a method away with them. */
const TAKES_AWAY = /(?<!\p{L})(?:remov|delet|replac|omit|drop|skip|leave out|احذف|حذف|ازل|ازاله|استبد|الغ)/u;
const REFUSED_BEHIND = new RegExp(
  "^(?: \\S+){0,2} (?:(?:should|must|will|may|can) not be|(?:is|are) not (?:needed|wanted|allowed)|غير (?:مطلوب|مسموح|مناسب)|لا (?:اريد|نريد|نستخدم|استخدم|يستخدم|تستخدم))" +
    // "In the t test, outliers were excluded" excludes no test, so nothing but the rest of the name stands between.
    "|^(?: (?:regression|selection|entry|tests?|analysis|methods?|models?|procedures?|approach))? (?:(?:is|are) not (?:used|planned)|(?:is|are|was|were) (?:excluded|prohibited|forbidden|avoided|rejected|ruled out)|(?:غير مستخدم|مستبعد|ممنوع|محظور|مرفوض)[هة]?(?!\\p{L}))",
  "u",
);
/** A cell that says itself that what stands before it in its row is not done: "NO; …", "not used". "No difference" says something else. */
const SAYS_NO = /^\s*(?:(?:no|لا|✗|✘|❌)\s*[;؛,،:.(–—-]|(?:not (?:used|allowed|planned|permitted|applied)|excluded|prohibited|forbidden|(?:غير (?:مستخدم|مسموح|مطلوب)|مستبعد|ممنوع|محظور|مرفوض)[ةه]?)(?!\p{L}))/iu;
/** A cell with nothing but a no. It answers what the head of its column asks. */
const BARE_NO = /^\s*(?:no|لا|✗|✘|❌)\s*$/i;
const YES = /^\s*(?:yes|نعم|✓|✔)\s*$/i;
/** A table of two columns without a head: each method, and whether it is used. */
const YES_OR_NO = /^\s*(?:yes|no|نعم|لا|✓|✔|✗|✘|❌)\s*$/i;
const ASKS_USE = /\b(?:used?|planned|allowed|included?|permitted|applied)\b|(?:[تي]?ستخدم|استخدام|مسموح|مطبق|معتمد)/i;
/** What a row of a table promises: its cells without those that a later cell says no to. A sentence stays as it is. `head`: the first row of the table. */
function keptOf(line: string, head: string | null): string {
  const cells = line.split(" | ");
  const heads = head?.split(" | ") ?? [];
  const isNo = (c: string, i: number) => i > 0 && (SAYS_NO.test(c) || (BARE_NO.test(c) && heads.length === cells.length && (ASKS_USE.test(heads[i]) || (cells.length === 2 && YES_OR_NO.test(heads[i])))));
  const no = cells.reduce((last, c, i) => (isNo(c, i) ? i : last), -1);
  // "Needs normal data: no, used: yes": the last answer counts.
  return no < 0 || cells.some((c, i) => i > no && YES.test(c) && ASKS_USE.test(heads[i] ?? "")) ? line : cells.slice(no + 1).join(" | ");
}
/** The first row of the table that a line stands in. */
function headOf(lines: string[], i: number): string | null {
  const isRow = (line: string | undefined) => line?.includes(" | ") === true;
  if (!isRow(lines[i])) return null;
  while (isRow(lines[i - 1])) i--;
  return lines[i];
}
/** "Do not use LSD, Duncan or Dunnett" refuses all three. */
const JOINED = /^(?: (?:and|or|nor|the|s|tests?|او|ولا|و|اختبار\S*|(?:و|ول|وب)اختبار\S*))* ?و?(?:ال)?$/;
/** A name that belongs to a source or a theory: "Friedman (1962)", "نظرية سبيرمان". */
const CITED_BEHIND = /^(?: s)?(?: (?:and|et|و) ?\S+)? (?:(?:19|20)\d\d|(?:١٩|٢٠)[٠-٩]{2})(?!\p{N})|^ (?:et al|واخرون)(?!\p{L})/u;
const CITED_BEFORE = /(?:نظري(?:ه|ات)|كتاب|مرجع|\b(?:theory|theories|book) (?:of|by)) $/;
/** A finished thesis: where a table stands, or what came out. */
const TOLD = /(?:\b(?:tables?|figures?)|جدول|الجداول|شكل)\s*[(\d٠-٩]|=|[.٫][\d٠-٩]{2,}.*[.٫][\d٠-٩]{2,}/i;
const LONGEST = 160;
/** Where a sentence can pass from one method to the next. */
const JOINTS = /(?<=[،؛])\s*|(?<=[,;:])\s+|\s+(?=(?:and|or|then|ثم|أو|او)\s)|\s+(?=و(?:ال(?!يس)|[اأإ]ختبار|تحليل|معامل|[اأإ]نحدار|مربع|مصفوف|نمذج|[أا]لفا|كا|[أا]يض|ل|ب))/u;
const EVERY = new Map(METHOD_IDS.map((id) => [id, new RegExp(methodOf(id).words.source, "gu")]));

interface Span {
  from: number;
  to: number;
}
const meet = (a: Span, b: Span) => a.from < b.to && b.from < a.to;

/** The names that a text refuses, with those that it lists beside them. */
function refusedOf<N extends Span>(text: string, names: N[], inPlan = false): N[] {
  const before = (said: string) => {
    const no = REFUSED_BEFORE.exec(said)?.[0];
    return no !== undefined && !(inPlan && TAKES_AWAY.test(no));
  };
  const refused: N[] = [];
  for (const name of [...names].sort((a, b) => a.from - b.from)) {
    const listed = refused.some((r) => meet(r, name) || (r.to <= name.from && JOINED.test(text.slice(r.to, name.from))));
    if (listed || before(text.slice(0, name.from)) || REFUSED_BEHIND.test(text.slice(name.to))) refused.push(name);
  }
  return refused;
}

/**
 * The methods that one sentence names, and the place of each in it. A plan often names all of them in one sentence, so each
 * is read with its own part. `promised`: only what the sentence says without "not" or "if". Otherwise what it does not refuse.
 */
function namedIn(said: string, promised = true): { id: MethodId; at: number }[] {
  // Each part is made plain on its own, so that its place in the sentence stays known.
  const parts: (Span & { at: number })[] = [];
  let text = "";
  let at = 0;
  for (const raw of said.split(JOINTS)) {
    at = said.indexOf(raw, at);
    const plain = plainText(raw);
    if (plain) {
      const from = text ? text.length + 1 : 0;
      text += `${text ? " " : ""}${plain}`;
      parts.push({ from, to: text.length, at });
    }
    at += raw.length;
  }
  if (promised && NOT.test(text)) return [];
  const names = METHOD_IDS.flatMap((id) => [...text.matchAll(EVERY.get(id)!)].map((m) => ({ id, from: m.index, to: m.index + m[0].length })));
  const refused = refusedOf(text, names, promised);
  const free = parts.map((p) => !names.some((n) => meet(n, p)));
  // What stands before the first method is said of all of them.
  const start = text.slice(0, parts[free.indexOf(false)]?.from ?? 0);
  return names.flatMap((name) => {
    const { needs, unless } = methodOf(name.id);
    // Names that share words are one place, and parts without a method say more about the one beside them.
    const own = names.filter((n) => meet(n, name));
    const place = { from: Math.min(...own.map((n) => n.from)), to: Math.max(...own.map((n) => n.to)) };
    const mine = parts.flatMap((p, i) => (meet(p, place) ? [i] : []));
    if (refused.includes(name) || (!promised && (CITED_BEHIND.test(text.slice(name.to)) || CITED_BEFORE.test(text.slice(0, name.from))))) return [];
    let [first, last] = [mine[0], mine[mine.length - 1]];
    while (free[first - 1]) first--;
    while (free[last + 1]) last++;
    const about = `${start} ${text.slice(parts[first].from, parts[last].to)}`;
    return (needs && !needs.test(about)) || unless?.test(about) ? [] : [{ id: name.id, at: parts[mine[0]].at }];
  });
}

/** The methods that a plan names where it tells how the study is analysed, each once. */
export function methodsIn(sections: PlanSection[]): Named[] {
  const found = new Map<MethodId, Named>();
  for (const s of sections)
    s.lines.forEach((line, i) => {
      if (!saysHow(s, i)) return;
      for (const said of sentencesOf(keptOf(line, headOf(s.lines, i)))) {
        if (TOLD.test(said)) continue;
        for (const { id, at } of namedIn(said)) if (!found.has(id)) found.set(id, { id, text: cutAround(said, at, LONGEST), section: headingOf(s, i), off: false });
      }
    });
  return METHOD_IDS.flatMap((id) => found.get(id) ?? []);
}

/** The methods of a plan without those that their own sentence refuses. An earlier version of the app kept some of these as promised. */
const promisedOf = (named: Named[]): Named[] =>
  named.filter(({ id, text }) => {
    if (!methodOf(id).words.test(plainText(text))) return true;
    const kept = plainText(keptOf(text, null));
    const names = [...kept.matchAll(EVERY.get(id)!)].map((m) => ({ from: m.index, to: m.index + m[0].length }));
    return names.length > refusedOf(kept, names, true).length;
  });

/** The methods that a person names in a request, each once. "If there is no LSD, then …" asks for it too, and "without LSD" does not. */
export function askedFor(text: string): MethodId[] {
  const found = new Set(text.split("\n").flatMap((line) => sentencesOf(line).flatMap((said) => namedIn(said, false).map((m) => m.id))));
  return METHOD_IDS.filter((id) => found.has(id));
}

/** Whether a request names something by these words, read after `plainText`, and neither refuses it nor means a source. */
export const wants = (text: string, words: RegExp) =>
  text.split("\n").flatMap(sentencesOf).map(plainText).some((said) => {
    const found = words.exec(said);
    if (!found) return false;
    const [before, behind] = [said.slice(0, found.index), said.slice(found.index + found[0].length)];
    return !REFUSED_BEFORE.test(before) && !REFUSED_BEHIND.test(behind) && !CITED_BEHIND.test(behind) && !CITED_BEFORE.test(before);
  });

/** The methods that a search is for. Whoever types only "Duncan" into it means the method. */
export function searchedFor(text: string): MethodId[] {
  const [asked, plain] = [askedFor(text), plainText(text)];
  return METHOD_IDS.filter((id) => asked.includes(id) || methodOf(id).alone?.test(plain));
}

/** Whether the p-values of several tests in one result were adjusted for their number. */
export const isCorrected = (result: DataAnalysisResult) => result.tables.some((t) => t.columns.some((c) => c.key === "p_holm"));

/** A plan names the model, and not how its numbers are found. */
const planKey = (result: DataAnalysisResult) => testKey(result)?.replace(/_ordered$/, "");

/** What a result is, by the keys of the methods. */
export function keysOfResult(result: DataAnalysisResult): string[] {
  const key = planKey(result);
  return [...(key ? [key] : []), ...(result.details?.shape ? ["shape"] : []), ...(key === "multiple" || key === "blocks" ? ["vif"] : []), ...(isCorrected(result) ? ["corrected"] : [])];
}

/** What the result of these choices will be, before R has run. */
export function keysOfChoices({ kind, chosen, group, second, ranks, method, shape, askedTwice, covariates, others, roles, task, constructs, paths }: Choices, data: DatasetSummary): string[] {
  const groups = data.columns.find((c) => c.key === group)?.distinct ?? 0;
  if (kind === "descriptives") return shape ? ["descriptives", "shape"] : ["descriptives"];
  if (kind === "compare_groups") return [groups > 2 ? (ranks ? "kruskal" : "welch_anova") : ranks ? "mann_whitney" : "welch"];
  if (kind === "repeated") return [chosen.length > 2 ? (ranks ? "friedman" : "repeated_anova") : ranks ? "wilcoxon" : "paired_test"];
  if (kind === "association") return [askedTwice ? "mcnemar" : "pearson_chi2"];
  if (kind === "correlation") return [method];
  if (kind === "regression") return chosen.length > 1 ? ["multiple", "vif"] : ["simple"];
  if (kind === "blocks") return ["blocks", "vif"];
  if (kind === "factorial") return [!second ? "ancova" : covariates.length > 0 ? "two_way_ancova" : "two_way"];
  if (kind === "outcomes") return [data.columns.some((c) => c.key === group && c.kind === "numeric" && !c.categorical) ? "outcomes_relation" : groups > 2 ? "outcomes_many" : "outcomes_two"];
  if (kind === "manova") return [others.some((k) => roles[k] !== "code" && data.columns.some((c) => c.key === k && c.kind === "numeric")) ? "mancova" : "manova"];
  if (kind === "who_missing") return [`who_${task || "left"}`];
  if (kind === "steadiness") return [task === "twice" ? "steady_twice" : "steady_once"];
  if (kind === "known_number") return [task === "share" ? "known_share" : "known_mean"];
  if (kind === "sem") return [constructs.length > 0 && paths.length === 0 ? "cfa" : "sem"];
  return [kind];
}

export interface Compared extends Named {
  /** there: an analysis is this method. other: one answers the same question in another way. */
  state: "there" | "other" | "missing";
  /** The keys of the analyses that stand in its place. */
  instead: string[];
  extra?: Extra;
}

/** Each named method beside the analyses that are there, by their keys. */
export const compareMethods = (named: Named[], keys: ReadonlySet<string>): Compared[] =>
  promisedOf(named).map((n) => {
    const { near = [], extra, ...method } = methodOf(n.id);
    // A MANOVA has the analysis of variance of each result inside it. A plan often names that in the same sentence.
    const inside = (n.id === "anova" || n.id === "ancova") && methodOf("manova").words.test(plainText(n.text));
    const is = inside ? [...method.is, ...(n.id === "anova" ? ["manova", "manova_unequal"] : ["mancova"])] : method.is;
    const instead = near.filter((k) => keys.has(k));
    const state = is.some((k) => keys.has(k)) ? "there" : instead.length > 0 ? "other" : "missing";
    return { ...n, state, instead: state === "other" ? instead : [], ...(extra && { extra }) };
  });

/** The methods that the plan names for the question of this result, where the result is another one that answers it. */
export function plannedInstead(named: Named[], result: DataAnalysisResult): MethodId[] {
  const compared = compareMethods(named.filter((n) => !n.off), new Set([planKey(result) ?? ""]));
  return compared.some((m) => m.state === "there") ? [] : compared.flatMap((m) => (m.state === "other" ? [m.id] : []));
}

/** What the plan says of the method of a result. "instead": it names another one for the same question. "unread": the app does not look for the name of this method in a plan. */
export function besideWritten(named: Named[], result: DataAnalysisResult): "named" | "instead" | "unnamed" | "unread" {
  const key = planKey(result) ?? "";
  const states = compareMethods(named, new Set([key])).map((m) => m.state);
  if (states.includes("there")) return "named";
  if (states.includes("other")) return "instead";
  return METHOD_IDS.some((id) => methodOf(id).is.includes(key)) ? "unnamed" : "unread";
}

/** The descriptions that the plan names and that are not there, without those that the person took off. */
export const extrasOf = (named: Named[], keys: ReadonlySet<string>): Set<Extra> => new Set(compareMethods(named, keys).flatMap((m) => (m.off || m.state === "there" ? [] : (m.extra ?? []))));

/** The list as it was saved. What cannot be read is left out. */
export function readNamed(raw: unknown): Named[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  return raw.flatMap((x: unknown) => {
    const { id, text, section, off } = (typeof x === "object" && x !== null ? x : {}) as Record<string, unknown>;
    if (typeof id !== "string" || !isMethodId(id) || seen.has(id) || typeof text !== "string" || typeof section !== "string") return [];
    seen.add(id);
    return [{ id, text, section, off: off === true }];
  });
}
