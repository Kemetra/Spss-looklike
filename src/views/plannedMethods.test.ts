import { describe, expect, it } from "vitest";
import type { DataAnalysisResult, DataColumn, DatasetSummary } from "../types/dataAnalysis";
import { NO_CHOICES, type Choices } from "./analysisChoices";
import { askedFor, compareMethods, extrasOf, keysOfChoices, keysOfResult, methodsIn, readNamed, type MethodId } from "./plannedMethods";
import type { PlanSection } from "./planText";
import sample from "./testData/sampleResults.json";

const section = (title: string, ...lines: string[]): PlanSection => ({ id: 1, title, kind: "other", lines });
const ids = (...lines: string[]) => methodsIn([section("Statistical analysis", ...lines)]).map((m) => m.id);

describe("the methods that a plan names", () => {
  const each: [string, MethodId[]][] = [
    ["المتوسطات الحسابية والانحرافات المعيارية لوصف المحاور", ["means"]],
    ["التكرارات والنسب المئوية لوصف العينة", ["counts"]],
    ["معامل ألفا كرونباخ لقياس الثبات", ["alpha"]],
    ["معامل أوميجا للثبات", ["omega"]],
    ["الثبات بطريقة التجزئة النصفية ومعادلة سبيرمان براون", ["halves"]],
    ["معامل ارتباط بيرسون بين كل فقرة والدرجة الكلية لمحورها", ["items"]],
    ["اختبار كولموجوروف-سميرنوف للتحقق من التوزيع الطبيعي", ["shape"]],
    ["اختبار كولمجروف سمرنوف، واختبار شابيرو-ويلك", ["shape"]],
    ["التحليل العاملي الاستكشافي", ["factors"]],
    ["التحليل العاملي التوكيدي", ["cfa"]],
    ["معامل ارتباط بيرسون لقياس العلاقة بين المتغيرين", ["pearson"]],
    ["معاملات الارتباط بين المتغيرات", ["pearson"]],
    ["معامل ارتباط الرتب لسبيرمان", ["spearman"]],
    ["اختبار (ت) لعينتين مستقلتين", ["t_two"]],
    ["اختبار ت لدلالة الفروق بين متوسطين", ["t_two"]],
    ["اختبار T-test للفروق حسب النوع", ["t_two"]],
    ["اختبار ت للعينات المرتبطة", ["t_pair"]],
    ["اختبار ت لعينة واحدة", ["t_one"]],
    ["تحليل التباين الأحادي ANOVA", ["anova"]],
    ["تحليل التباين الثنائي", ["anova_two"]],
    ["تحليل التباين المصاحب", ["ancova"]],
    ["تحليل التباين للقياسات المتكررة", ["repeated"]],
    ["اختبار مان ويتني", ["mann_whitney"]],
    ["اختبار كروسكال واليس", ["kruskal"]],
    ["اختبار ويلكوكسون", ["wilcoxon"]],
    ["اختبار فريدمان", ["friedman"]],
    ["اختبار مربع كاي للاستقلالية", ["chi_square"]],
    ["اختبار كا² لحسن التوزيع", ["chi_square"]],
    ["الانحدار الخطي البسيط", ["simple"]],
    ["تحليل الانحدار المتعدد", ["multiple"]],
    ["تحليل الانحدار المتعدد التدريجي", ["stepwise"]],
    ["الانحدار المتعدد الهرمي", ["blocks"]],
    ["معامل تضخم التباين للتأكد من عدم وجود تداخل خطي", ["vif"]],
    ["الانحدار اللوجستي الثنائي", ["logistic"]],
    ["تحليل المتغير الوسيط باختبار سوبل", ["mediation"]],
    ["النمذجة بالمعادلات البنائية ببرنامج AMOS", ["sem"]],
    ["نمذجة المعادلات البنائية بالمربعات الصغرى الجزئية Smart PLS", ["pls"]],
    ["Means and standard deviations describe the axes", ["means"]],
    ["Cronbach's alpha and McDonald's omega", ["alpha", "omega"]],
    ["The Shapiro-Wilk test, skewness and kurtosis", ["shape"]],
    ["An exploratory factor analysis of the items", ["factors"]],
    ["Common method biases will be assessed", ["bias"]],
    ["تحليل التباين المتعدد (MANOVA)", ["manova"]],
    ["تحليل التباين متعدد المتغيرات", ["manova"]],
    ["تحليل التباين المصاحب المتعدد", ["manova"]],
    ["A one-way MANOVA, then a univariate ANOVA for each result", ["anova", "manova"]],
    ["Multivariate analysis of covariance (MANCOVA)", ["manova"]],
    ["Multivariate ANOVA", ["manova"]],
    ["Multivariate ANCOVA", ["manova"]],
    ["اختبار مانوفا", ["manova"]],
    ["تحليل التباين الثنائي متعدد المتغيرات", ["manova"]],
    ["تحليل التباين الأحادي المتعدد المتغيرات", ["manova"]],
    ["تحليل التباين متعدد الاتجاهات", []],
    ["اختبار أنوفا ومانوفا", ["manova"]],
    ["تحليل التباين المتعدد ذو الاتجاهين", []],
    ["Multivariate analyses of variance", ["manova"]],
    ["تحليل التباين الأحادي متعدد المقارنات", ["anova"]],
    ["تحليل التباين الأحادي", ["anova"]],
    ["فحص تباين الطريقة المشتركة", ["bias"]],
    ["فحص تحيز الطرق المشتركة", ["bias"]],
    ["اختبار هارمان بالتحليل العاملي الاستكشافي", ["bias"]],
    ["اختبار هارمان للعامل الواحد باستخدام التحليل العاملي الاستكشافي", ["bias"]],
    ["Harman single factor test through exploratory factor analysis", ["bias"]],
    ["The full collinearity test uses VIF", ["bias"]],
    ["تباين الطرق التدريسية بين المجموعات", []],
    ["CMB is assessed with the full collinearity VIF", ["bias"]],
    ["Harman's one-factor test, an exploratory factor analysis", ["bias"]],
    ["Harman's test, and an exploratory factor analysis of the items", ["factors", "bias"]],
    ["A confirmatory factor analysis", ["cfa"]],
    ["The Pearson correlation of the two axes", ["pearson"]],
    ["Corrected correlations of the items with their axis", ["items"]],
    ["Spearman's rank correlation", ["spearman"]],
    ["An independent-samples t-test", ["t_two"]],
    ["A paired-samples t-test", ["t_pair"]],
    ["A one-sample t-test against the middle of the scale", ["t_one"]],
    ["One-way ANOVA", ["anova"]],
    ["A two-way ANOVA", ["anova_two"]],
    ["A repeated measures ANOVA", ["repeated"]],
    ["The Mann-Whitney U test and the Kruskal-Wallis test", ["mann_whitney", "kruskal"]],
    ["The chi-square test of independence", ["chi_square"]],
    ["Multiple linear regression, with the VIF of each factor", ["multiple", "vif"]],
    ["Stepwise multiple regression", ["stepwise"]],
    ["الانحدار المتعدد بطريقة Stepwise", ["stepwise"]],
    ["الانحدار الخطي المتعدد بأسلوب (Stepwise)", ["stepwise"]],
    ["Multiple regression will be run with the stepwise method", ["stepwise"]],
    ["The stepwise method is used", ["stepwise"]],
    ["Stepwise", ["stepwise"]],
    ["All variables will be entered stepwise into the model", ["stepwise"]],
    ["SPSS (2019) and AMOS (2019)", ["sem"]],
    ["باستخدام برنامجي SPSS وAMOS", ["sem"]],
    ["سيتم اختبار النموذج في AMOS", ["sem"]],
    ["يُستخدم AMOS لاختبار النموذج", ["sem"]],
    ["بالاعتماد على AMOS", ["sem"]],
    ["AMOS is used to test the model", ["sem"]],
    ["AMOS v24", ["sem"]],
    ["AMOS", ["sem"]],
    ["Reliability: omega 6", ["omega"]],
    ["Omega, 3 items per axis", ["omega"]],
    ["معامل أوميجا 3 محاور", ["omega"]],
    ["منهج الفروق في الفروق بين المجموعة التجريبية والضابطة", ["before_after"]],
    ["A difference-in-differences between the treated and the control group", ["before_after"]],
    ["Use machine learning to predict dropout", ["learning"]],
    ["شبكة عصبية للتنبؤ بالدرجات", ["learning"]],
    ["A random forest to predict the quality of teaching", ["learning"]],
    ["اختبار دونيت", ["dunnett"]],
    ["أسلوب التحليل الهرمي لترتيب البدائل", ["weighing"]],
    ["Multiple regression with stepwise selection", ["stepwise"]],
    ["The model is estimated using AMOS", ["sem"]],
    ["يُختبر النموذج باستخدام برنامج AMOS 26", ["sem"]],
    ["Hierarchical multiple regression", ["blocks"]],
    ["Binary logistic regression", ["logistic"]],
    ["A mediation analysis with bootstrap intervals", ["mediation"]],
    ["Structural equation modelling in AMOS", ["sem"]],
    ["يُستخدم تصحيح بونفيروني لمستوى الدلالة", ["correction"]],
    ["A Bonferroni correction of the level", ["correction"]],
    ["اختبار كوكران للعينات المرتبطة", ["cochran"]],
    ["Cochran's Q test", ["cochran"]],
    ["اختبار أقل فرق معنوي (LSD) للمقارنات البعدية", ["loose_pairs"]],
    ["اختبار دنكان للمقارنات المتعددة", ["loose_pairs"]],
    ["المقارنات البعدية باختباري شيفيه ودنكن", ["loose_pairs"]],
    ["Duncan's multiple range test", ["loose_pairs"]],
    ["The Student-Newman-Keuls test (SNK)", ["loose_pairs"]],
    ["اختبار دانيت للمقارنة مع المجموعة الضابطة", ["dunnett"]],
    ["Dunnett's test against the control group", ["dunnett"]],
    ["تحليل التباين الثلاثي", ["anova_three"]],
    ["A three-way ANOVA", ["anova_three"]],
    ["منهج الفروق في الفروق", ["before_after"]],
    ["A difference-in-differences model", ["before_after"]],
    ["المطابقة بدرجات الميل", ["matching"]],
    ["Propensity score matching", ["matching"]],
    ["نموذج راش لتدريج الفقرات", ["item_response"]],
    ["نظرية الاستجابة للفقرة", ["item_response"]],
    ["نظرية الاستجابة للمفردة", ["item_response"]],
    ["Item response theory (IRT)", ["item_response"]],
    ["نموذج بروبيت", ["probit"]],
    ["A probit model", ["probit"]],
    ["نموذج بوكس جنكنز", ["forecast"]],
    ["An ARIMA model of the series", ["forecast"]],
    ["اختبار التكامل المشترك وسببية جرانجر", ["long_series"]],
    ["Granger causality and co-integration", ["long_series"]],
    ["نماذج البيانات اللوحية واختبار هوسمان", ["panel"]],
    ["Panel data regression with the Hausman test", ["panel"]],
    ["المتغيرات الأداتية", ["instruments"]],
    ["Two-stage least squares (2SLS)", ["instruments"]],
    ["الشبكات العصبية الاصطناعية وأشجار القرار", ["learning"]],
    ["خوارزمية شجرة القرار", ["learning"]],
    ["The decision tree algorithm and logistic regression", ["logistic", "learning"]],
    ["A random forest and a neural network", ["learning"]],
    ["عملية التحليل الهرمي", ["weighing"]],
    ["The analytic hierarchy process (AHP) and TOPSIS", ["weighing"]],
    ["تحليل مغلف البيانات", ["envelopment"]],
    ["Data envelopment analysis", ["envelopment"]],
    ["الانحدار الكميني", ["quantile"]],
    ["Quantile regression", ["quantile"]],
    ["تحليل الارتباط القانوني", ["canonical"]],
    ["Canonical correlation of the two sets", ["canonical"]],
  ];
  it.each(each)("%s", (text, expected) => expect(ids(text)).toEqual(expected));

  const lists: [string, MethodId[]][] = [
    ["تستخدم الدراسة المتوسطات الحسابية والانحرافات المعيارية، ومعامل ارتباط بيرسون، واختبار ت للعينات المستقلة، وتحليل التباين الأحادي، وتحليل الانحدار المتعدد.", ["means", "pearson", "t_two", "anova", "multiple"]],
    ["معامل ألفا كرونباخ لثبات الأداة، ومعامل ارتباط بيرسون لصدق الاتساق الداخلي، ومعامل ارتباط بيرسون للعلاقة بين المتغيرات، وتحليل التباين الأحادي، والانحدار البسيط.", ["alpha", "items", "pearson", "anova", "simple"]],
    ["اختبار (ت) للعينات المستقلة واختبار (ت) للعينات المرتبطة.", ["t_pair", "t_two"]],
    ["اختبار ت للعينات المستقلة والمرتبطة.", ["t_pair", "t_two"]],
    ["تحليل التباين الأحادي وتحليل التباين الثنائي للكشف عن الفروق.", ["anova", "anova_two"]],
    ["تحليل التباين الأحادي والثنائي.", ["anova", "anova_two"]],
    ["تحليل الانحدار البسيط والمتعدد لاختبار الفرضيات.", ["simple", "multiple"]],
    ["معاملا ارتباط بيرسون وسبيرمان بين المتغيرات.", ["pearson", "spearman"]],
    ["An independent samples t-test, a paired samples t-test, one-way ANOVA, Pearson correlation and multiple regression.", ["pearson", "t_pair", "t_two", "anova", "multiple"]],
    ["One-way ANOVA compares the groups, and two-way ANOVA looks at gender and stage together.", ["anova", "anova_two"]],
    ["Cronbach's alpha for the items, Pearson correlation coefficients between the axes, and stepwise regression.", ["alpha", "pearson", "stepwise"]],
    ["Simple and multiple linear regression test the hypotheses.", ["simple", "multiple"]],
    ["Paired and independent samples t-tests.", ["t_pair", "t_two"]],
  ];
  it.each(lists)("in one sentence: %s", (text, expected) => expect(ids(text)).toEqual(expected));

  const about: [string, MethodId[]][] = [
    // What stands before the first method is said of all of them.
    ["لحساب صدق الاتساق الداخلي للفقرات، يُستخدم معامل ارتباط بيرسون.", ["items"]],
    ["لحساب ثبات فقرات الأداة وصدقها: معامل ألفا كرونباخ، ومعامل ارتباط بيرسون.", ["alpha", "items"]],
    ["Pearson and Spearman correlations of each item with its axis.", ["items"]],
    ["معامل ارتباط بيرسون، لقياس ارتباط كل فقرة بمحورها.", ["items"]],
    ["تحليل الانحدار المتعدد، بالطريقة التدريجية.", ["stepwise"]],
    ["نمذجة المعادلات البنائية، ببرنامج Smart PLS.", ["pls"]],
    ["اختبار التوزيع الطبيعي للبيانات، وللبواقي بعد الانحدار المتعدد.", ["shape", "multiple"]],
  ];
  it.each(about)("are read with what the sentence says about them: %s", (text, expected) => expect(ids(text)).toEqual(expected));

  it("are promised also where the plan asks whether something is so", () => {
    expect(ids("اختبار ت لمعرفة ما إذا كانت هناك فروق بين المجموعتين.")).toEqual(["t_two"]);
    expect(ids("يُستخدم تحليل التباين الأحادي لتحديد فيما إذا كانت الفروق دالة.")).toEqual(["anova"]);
    expect(ids("An independent samples t-test will determine if the two groups differ.")).toEqual(["t_two"]);
    for (const text of ["وإذا كانت البيانات غير طبيعية يُستخدم اختبار مان ويتني.", "ولم يُستخدم تحليل الانحدار المتعدد.", "لا يُستخدم تحليل التباين، ولا تحليل الانحدار المتعدد."]) expect(ids(text)).toEqual([]);
  });

  it("show the part of a long sentence that names them", () => {
    const long = `${"This part of the study describes the people who answered, ".repeat(5)}and a paired samples t-test compares their first and last answers${", which were given in the same room".repeat(5)}.`;
    const [pair] = methodsIn([section("Data analysis", long)]);
    expect(pair.id).toBe("t_pair");
    expect(pair.text).toMatch(/^….*paired samples t-test.*…$/);
    expect(pair.text.length).toBeLessThanOrEqual(162);
  });

  it("are found once each, in the order of a chapter, with the words of the plan", () => {
    const found = methodsIn([section("الأساليب الإحصائية", "يُستخدم اختبار ت لعينتين مستقلتين. ثم معامل ألفا كرونباخ.", "ومعامل ألفا كرونباخ لكل محور.")]);
    expect(found).toEqual([
      { id: "alpha", text: "ثم معامل ألفا كرونباخ.", section: "الأساليب الإحصائية", off: false },
      { id: "t_two", text: "يُستخدم اختبار ت لعينتين مستقلتين.", section: "الأساليب الإحصائية", off: false },
    ]);
    expect(methodsIn([section("Data analysis", `Cronbach's alpha ${"of each axis ".repeat(30)}`)])[0].text).toMatch(/^Cronbach.*(of|each|axis)…$/);
  });

  it("are no methods of earlier studies, of another part, or of a sentence that takes them back", () => {
    const alpha = "Cronbach's alpha was used.";
    expect(methodsIn([section("2.2 Previous studies and their analysis", alpha), section("Introduction", alpha), section("الدراسات السابقة", "معامل ألفا كرونباخ")])).toEqual([]);
    for (const text of ["Stepwise regression is not used.", "If the data are not normal, the Mann-Whitney test is used.", "لن يُستخدم اختبار ت.", "في حال عدم اعتدالية البيانات يُستخدم اختبار مان ويتني.", "Multiple regression was used instead of a t-test."]) expect(ids(text)).toEqual([]);
  });

  it("are not read where a finished thesis tells its results", () => {
    for (const text of ["Table 4-3: Spearman correlations", "The Pearson correlations stand in Table (4.2).", "Cronbach's alpha was .81 for the first axis and .77 for the second.", "بلغ معامل ألفا كرونباخ = ٠٫٨١", "جدول (4-2): معامل ارتباط بيرسون"]) expect(ids(text)).toEqual([]);
    // A rule with one number is still a plan.
    expect(ids("Cronbach's alpha of .70 or more is accepted.")).toEqual(["alpha"]);
  });

  const alike = [
    "The normality of the residuals is looked at", "التوزيع الطبيعي للبواقي", "The intraclass correlation coefficient", "اختبارات تحصيلية", "The variables of the model", "The LSD that the patients took as a drug", "The difference in the averages of the two groups", "قائمة الأدوات والمتغيرات", "The panel of experts judged the items", "نموذج راشد للقيادة",
    // His formula for the size of a sample, his other test, and his name.
    "حُدد حجم العينة وفق معادلة كوكران", "حُسب حجم العينة باختبار كوكران Q ومعادلته", "The sample size follows Cochran's formula", "Trust is measured as in Duncan (2001)", "Duncan's socioeconomic index", "Cite Duncan (1955)", "اذكر مرجع دنكان", "Dunnett (1955) and others", "Dunnett's T3 for groups that differ in spread", "دانت له السوق", "The scale follows Rasch (1960)",
    // A tendency towards something.
    "توجد علاقة بين درجة الميل نحو المخاطرة والتحصيل", "درجة النزعة الاستهلاكية", "درجات النزعة إلى الكمالية", "درجة ميل الطلاب نحو مهنة التدريس", "Risk propensity scores go with age",
    // Ways of teaching, subjects of study and the brain.
    "Teaching with decision trees raises critical thinking", "استراتيجية شجرة القرار", "وحدة عن الشبكات العصبية في مقرر الأحياء", "Neural networks in the brain", "اتجاهات المعلمين نحو تعلم الآلة", "التعلم العميق لدى الطلاب",
    "التكامل المشترك بين الأسرة والمدرسة", "نوع الارتباط القانوني بالمؤسسة", "Infrared thermography (IRT)", "تعليمات الاستجابة للفقرات", "تغليف بيانات المنتج", "الفروق في الفروق الفردية", "Is there a difference in difference scores", "طريقة التحليل الهرمي للانحدار",
    "Does omega-3 help memory", "أثر أوميغا 3 في الذاكرة", "تحليل المسار الوظيفي للمعلمين", "The pupils of a school called Amos", "A stepwise approach to collect the data", "The body mass index of Granger",
    "أثر نموذج شجرة القرار في تنمية مهارات حل المشكلات", "تحليل محتوى وحدة الشبكات العصبية في كتاب الأحياء", "نموذج التكامل المشترك بين الأسرة والمدرسة", "مطابقة الميل المهني للتخصص", "تعاطي LSD بين الطلاب", "Career path analysis of teachers", "Allied health professionals (AHP)",
    "أثر أحماض أوميغا الدهنية", "Does omega three help", "Omega-3s in fish", "شركة أوميغا", "Amos and his team",
  ];
  it.each(alike)("are not mistaken for words that only look alike: %s", (text) => {
    expect(ids(text).filter((id) => id !== "blocks")).toEqual([]);
    expect(askedFor(text).filter((id) => id !== "blocks")).toEqual([]);
  });
});

const column = (key: string, distinct: number, over: Partial<DataColumn> = {}): DataColumn => ({ key, name: key, description: null, kind: "text", valid: 100, missing: 0, distinct, strayText: [], strayCells: 0, categorical: true, labelled: false, suspectCodes: [], answers: [], origin: null, ...over });
const data: DatasetSummary = { token: "t", fileName: "f.csv", sheet: null, sheets: [], encoding: null, sha256: "x", rows: 100, preview: [], columns: [column("V1", 2), column("V2", 4), column("V3", 40, { kind: "numeric", categorical: false })] };
const keys = (choices: Partial<Choices>) => keysOfChoices({ ...NO_CHOICES, ...choices }, data);
const named = (...list: MethodId[]) => list.map((id) => ({ id, text: id, section: "Method", off: false }));

describe("the analyses that are there", () => {
  it("are known before they run", () => {
    expect(keys({ kind: "compare_groups", group: "V1" })).toEqual(["welch"]);
    expect(keys({ kind: "compare_groups", group: "V2" })).toEqual(["welch_anova"]);
    expect(keys({ kind: "compare_groups", group: "V2", ranks: true })).toEqual(["kruskal"]);
    expect(keys({ kind: "repeated", chosen: ["V3", "V4"] })).toEqual(["paired_test"]);
    expect(keys({ kind: "correlation", method: "spearman" })).toEqual(["spearman"]);
    expect(keys({ kind: "regression", chosen: ["V3"] })).toEqual(["simple"]);
    expect(keys({ kind: "regression", chosen: ["V3", "V4"] })).toEqual(["multiple", "vif"]);
    expect(keys({ kind: "descriptives", shape: true })).toEqual(["descriptives", "shape"]);
    expect(keys({ kind: "outcomes", group: "V3" })).toEqual(["outcomes_relation"]);
    expect(keys({ kind: "outcomes", group: "V2" })).toEqual(["outcomes_many"]);
    expect(keys({ kind: "reliability" })).toEqual(["reliability"]);
  });

  it("are the same as what their results say", () => {
    const results = sample as unknown as Record<string, DataAnalysisResult>;
    const found = Object.values(results).flatMap(keysOfResult);
    for (const key of ["welch", "welch_anova", "pearson", "multiple", "vif", "reliability"]) expect(found).toContain(key);
  });

  it("count the analysis of variance inside a MANOVA, where one sentence of the plan names both", () => {
    const states = (text: string, key: string) => compareMethods(named("anova", "ancova").map((n) => ({ ...n, text })), new Set([key])).map((m) => m.state);
    expect(states("A one-way MANOVA, then a univariate ANOVA for each result", "manova_unequal")).toEqual(["there", "missing"]);
    expect(states("MANCOVA, then ANCOVA for each result", "mancova")).toEqual(["missing", "there"]);
    expect(states("One-way ANOVA compares the age groups on income", "manova")).toEqual(["missing", "missing"]);
  });

  it("stand beside the plan: there, in another way, or missing", () => {
    const list = compareMethods(named("alpha", "shape", "spearman", "mann_whitney", "anova"), new Set(["reliability", "welch", "pearson"]));
    expect(list.map((m) => [m.id, m.state, m.instead, m.extra])).toEqual([
      ["alpha", "there", [], undefined],
      ["shape", "missing", [], "shape"],
      ["spearman", "other", ["pearson"], "ranks"],
      ["mann_whitney", "other", ["welch"], undefined],
      ["anova", "missing", [], undefined],
    ]);
  });

  it("give the descriptions that the plan asks for, without those that were taken off", () => {
    const list = [...named("alpha", "omega", "halves", "shape"), { ...named("pearson")[0], off: true }];
    expect([...extrasOf(list, new Set())]).toEqual(["omega", "shape"]);
    expect([...extrasOf(list, new Set(["steady_once"]))]).toEqual(["shape"]);
  });

  it("are read again from a saved chapter, without what cannot be read", () => {
    const list = [...named("alpha"), { ...named("shape")[0], off: true }];
    expect(readNamed(JSON.parse(JSON.stringify(list)))).toEqual(list);
    expect(readNamed([null, 3, { id: "nothing", text: "", section: "" }, { id: "alpha", text: 1, section: "" }, ...list, list[0]])).toEqual(list);
    expect(readNamed("alpha")).toEqual([]);
  });
});

describe("a method that the plan refuses", () => {
  const refused = [
    "لا stepwise regression في أي نموذج",
    "لا يتم استخدام الانحدار التدريجي",
    "لا يجوز استخدام الانحدار التدريجي",
    "No stepwise regression in any model",
    "Stepwise regression is excluded",
    "Stepwise selection | NO؛ every factor stays in the model",
    "Stepwise regression | No",
    "الانحدار التدريجي | لا",
    "الانحدار التدريجي | غير مستخدم | السبب",
  ];
  it.each(refused)("is not promised: %s", (line) => expect(ids(line)).toEqual([]));
  it("leaves the others of its sentence or its table", () => {
    expect(ids("نستخدم الانحدار المتعدد، لا stepwise regression")).toEqual(["multiple"]);
    expect(ids("Stepwise regression | No", "Multiple regression | Yes")).toEqual(["multiple"]);
    expect(ids("One-way ANOVA | No difference between the groups")).toEqual(["anova"]);
    // What is taken away or answered with no here is something else than the method.
    for (const [line, id] of [["Weak items will be deleted using exploratory factor analysis.", "factors"], ["Missing values will be replaced, ANOVA will compare the groups.", "anova"], ["For the multiple regression, outliers were excluded.", "multiple"], ["Pearson correlation: outliers are excluded first.", "pearson"], ["One-way ANOVA | H1 | No", "anova"], ["معامل ارتباط بيرسون | العلاقة بين المتغيرين | لا", "pearson"]]) expect(ids(line), line).toContain(id);
    expect(ids("Method | Question | Needs normal data", "Mann-Whitney | H1 | No")).toHaveLength(1);
    expect(ids("Test | Assumptions allowed | Used", "One-way ANOVA | No | Yes")).toContain("anova");
    expect(ids("Method | Used | Needs normal data", "One-way ANOVA | No | Yes")).not.toContain("anova");
    expect(ids("Method | Question | Used", "Mann-Whitney | H1 | No")).toEqual([]);
    expect(ids("نمذجة المعادلات البنائية مستبعدة")).toEqual([]);
    expect(ids("اختبار ت للفروق التي لا ترتبط بالعمر")).toEqual(ids("اختبار ت للفروق"));
  });
  it("is no method of a plan that an earlier version saved as promised either", () => {
    const old = (text: string) => compareMethods([{ id: "stepwise", text, section: "", off: false }], new Set(["multiple"]));
    for (const text of refused.filter((r) => !/\| (?:No|لا)$/.test(r))) expect(old(text), text).toEqual([]);
    expect(old("Stepwise multiple regression")).toMatchObject([{ id: "stepwise", state: "other" }]);
    // The words that were kept can be cut in the middle of the name.
    expect(old("…regression of all factors")).toHaveLength(1);
  });
});
