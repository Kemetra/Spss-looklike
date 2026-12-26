import type { DataAnalysisResult, ReportFigure, ResultLabel, ResultTable } from "../types/dataAnalysis";

/** Words and sentences for the items of a test, preferences, maps of answers, trends, groups of people, and studies put together. */
type Locale = "ar" | "en";
type Pair = readonly [en: string, ar: string];

export const SURVEY_TITLES: Record<string, Pair> = {
  test_items: ["The items of a test", "أسئلة الاختبار"],
  preferences: ["What people prefer", "ما يفضله الناس"],
  answer_map: ["Map of the answers", "خريطة الإجابات"],
  trend_change: ["A change in a trend", "تغير في الاتجاه عبر الزمن"],
  clusters: ["Groups of people with alike answers", "مجموعات من أشخاص إجاباتهم متشابهة"],
};
export const STUDIES_TITLE: Pair = ["Published studies put together (meta-analysis)", "تجميع دراسات منشورة (التحليل البعدي)"];

export const SURVEY_TABLES: Record<string, Pair> = {
  test_scale: ["The whole test", "الاختبار ككل"],
  test_items: ["Difficulty and discrimination of each item", "صعوبة كل سؤال وتمييزه"],
  test_answers: ["Who chose each answer", "من اختار كل إجابة"],
  rank_summary: ["The place of each option", "ترتيب كل خيار"],
  prefer_test: ["Are all the options alike?", "هل كل الخيارات متساوية؟"],
  prefer_pairs: ["Each two options against each other", "كل خيارين أحدهما أمام الآخر"],
  worths: ["The strength of each option", "قوة كل خيار"],
  crossmap_test: ["Do the two columns go together?", "هل يرتبط العمودان؟"],
  crossmap_axes: ["What each axis of the map shows", "ما يظهره كل محور في الخريطة"],
  crossmap_rows: ["The answers of the first column on the map", "إجابات العمود الأول على الخريطة"],
  crossmap_columns: ["The answers of the second column on the map", "إجابات العمود الثاني على الخريطة"],
  crossmap_cells: ["Answers that go together more, or less, than chance", "إجابات تجتمع أكثر أو أقل من الصدفة"],
  trend_model: ["The model", "النموذج"],
  trend_coefficients: ["The trend before the change and after it", "الاتجاه قبل التغيير وبعده"],
  trend_gap: ["The last period, with the change and without it", "آخر فترة مع التغيير وبدونه"],
  trend_points: ["The points of the drawing", "نقاط الرسم"],
  cluster_counts: ["How well each number of groups separates people", "مدى انفصال الأشخاص مع كل عدد من المجموعات"],
  cluster_check: ["Are the groups real?", "هل المجموعات حقيقية؟"],
  cluster_sizes: ["The groups", "المجموعات"],
  cluster_means: ["The average of each group", "متوسط كل مجموعة"],
  meta_studies: ["The studies", "الدراسات"],
  meta_model: ["All the studies together", "الدراسات كلها معًا"],
  meta_common: ["If the true effect were the same in every study", "لو كان الأثر الحقيقي واحدًا في كل الدراسات"],
  meta_spread: ["How much the studies differ", "مدى اختلاف الدراسات"],
  meta_without: ["The answer without each study", "النتيجة بدون كل دراسة"],
  meta_small: ["Do small studies say something else?", "هل تقول الدراسات الصغيرة شيئًا مختلفًا؟"],
};
/** Points of a drawing: they say nothing that the other tables do not. */
export const SURVEY_POINTS = ["trend_points"];
export const SURVEY_COUNTS = ["first_n", "before_n", "after_n", "clouds"];
export const SURVEY_ONE_DECIMAL = ["i2", "expected_n", "part1", "part2"];

const RANGE: Record<string, Pair> = { ci_low: ["95% CI, Lower", "فترة الثقة 95%: من"], ci_high: ["95% CI, Upper", "فترة الثقة 95%: إلى"] };
const upTo = (from: number, to: number, key: string, pair: (n: number) => Pair) => Object.fromEntries(Array.from({ length: to - from + 1 }, (_, i) => [`${key}${from + i}`, pair(from + i)]));
const SIDES: Record<string, Pair> = {
  strong_percent: ["Of the high scorers %", "من أصحاب الدرجات العالية %"],
  weak_percent: ["Of the low scorers %", "من أصحاب الدرجات المنخفضة %"],
};
const PLACE: Record<string, Pair> = {
  mass_percent: ["Of everyone %", "من الجميع %"],
  axis1: ["Axis 1", "المحور 1"],
  axis2: ["Axis 2", "المحور 2"],
  part1: ["Its part in axis 1 %", "نصيبه في المحور 1 %"],
  part2: ["Its part in axis 2 %", "نصيبه في المحور 2 %"],
  shown_percent: ["Shown by the map %", "ما تظهره الخريطة منه %"],
};

const WORDS: Record<string, Record<string, Pair>> = {
  test_items: {
    ...RANGE,
    ...SIDES,
    all_items: ["All the items", "كل الأسئلة"],
    items: ["Items", "الأسئلة"],
    mean: ["Average score", "متوسط الدرجة"],
    mean_percent: ["Average score %", "متوسط الدرجة %"],
    kr20: ["KR-20", "KR-20"],
    kr21: ["KR-21", "KR-21"],
    sem: ["Standard error of measurement", "الخطأ المعياري للقياس"],
    right_percent: ["Right answers % (difficulty)", "الإجابات الصحيحة % (الصعوبة)"],
    discrimination: ["Discrimination", "التمييز"],
    item_rest_r: ["Correlation with the other items", "الارتباط بباقي الأسئلة"],
    kr20_if_deleted: ["KR-20 without it", "KR-20 بدونه"],
    n: ["Number", "العدد"],
    chosen_percent: ["Of everyone %", "من الجميع %"],
  },
  preferences: {
    ...RANGE,
    n: ["People", "الأشخاص"],
    mean_rank: ["Average place", "متوسط الترتيب"],
    first_n: ["Put first by", "عدد من وضعه أولًا"],
    first_percent: ["Put first by %", "نسبة من وضعه أولًا %"],
    friedman: ["Friedman test", "اختبار فريدمان"],
    all_equal: ["All strengths equal", "كل القوى متساوية"],
    chi2: ["Chi-square", "مربع كاي"],
    w: ["Kendall's W", "معامل كندال (W)"],
    worth_percent: ["Share of the strength %", "النصيب من القوة %"],
    strength: ["Strength (log scale)", "القوة (مقياس لوغاريتمي)"],
    se: ["Std. Error", "الخطأ المعياري"],
  },
  answer_map: {
    ...PLACE,
    pearson: ["Pearson's chi-square", "مربع كاي لبيرسون"],
    chi2: ["Chi-square", "مربع كاي"],
    inertia: ["Inertia", "القصور الذاتي (Inertia)"],
    singular: ["Singular value", "القيمة المنفردة"],
    percent: ["Of what there is to show %", "من كل ما يمكن إظهاره %"],
    cum_percent: ["Together with the axes before it %", "مع المحاور السابقة %"],
    n: ["Number", "العدد"],
    expected_n: ["Expected by chance", "المتوقع بالصدفة"],
    residual: ["Adjusted residual", "الباقي المعدل"],
  },
  trend_change: {
    ...RANGE,
    model: ["Model", "النموذج"],
    before_n: ["Periods before", "الفترات قبل"],
    after_n: ["Periods after", "الفترات بعد"],
    phi: ["Memory of the period before", "ارتباط كل فترة بالتي قبلها"],
    see: ["Usual distance from the line", "البعد المعتاد عن الخط"],
    slope_before: ["Change each period, before", "التغير كل فترة، قبل"],
    jump: ["Jump at the change", "القفزة عند التغيير"],
    slope_change: ["Difference between the two trends", "الفرق بين الاتجاهين"],
    slope_after: ["Change each period, after", "التغير كل فترة، بعد"],
    b: ["Value", "القيمة"],
    df_real: ["df", "درجات الحرية (df)"],
    last_period: ["Last period", "آخر فترة"],
    with_change: ["With the change", "مع التغيير"],
    without_change: ["If the old trend went on", "لو استمر الاتجاه القديم"],
    time: ["Period", "الفترة"],
    value: ["Real value", "القيمة الحقيقية"],
    fitted: ["The line", "الخط"],
    expected: ["If the old trend went on", "لو استمر الاتجاه القديم"],
  },
  clusters: {
    ...upTo(2, 8, "k", (n) => [`${n} groups`, n === 2 ? "مجموعتان" : `${n} مجموعات`]),
    ...upTo(1, 8, "cluster", (n) => [`Group ${n}`, `المجموعة ${n}`]),
    silhouette: ["Separation (silhouette)", "الانفصال (Silhouette)"],
    real_groups: ["These people", "هؤلاء الأشخاص"],
    cloud_silhouette: ["Without groups, on average", "بدون مجموعات، في المتوسط"],
    cloud_high: ["Without groups, 95% are below", "بدون مجموعات، 95% أقل من"],
    clouds: ["Simulated samples", "عينات المحاكاة"],
    n: ["People", "الأشخاص"],
    kept_percent: ["Found again in other samples %", "نسبة ظهورها في عينات أخرى %"],
    all_people: ["Everyone", "الجميع"],
  },
  published: {
    ...RANGE,
    weight: ["Weight %", "الوزن %"],
    random: ["Together (random effects)", "معًا (نموذج الآثار العشوائية)"],
    common: ["Together (common effect)", "معًا (نموذج الأثر الواحد)"],
    between: ["Between the studies", "بين الدراسات"],
    egger: ["Egger's test", "اختبار إيجر"],
    sizes: ["Egger's test, by the sizes of the groups", "اختبار إيجر حسب حجم المجموعات"],
    peters: ["Peters' test", "اختبار بيترز"],
    new_low: ["A new study, from", "دراسة جديدة: من"],
    new_high: ["A new study, to", "دراسة جديدة: إلى"],
    z: ["z", "z"],
    q: ["Q", "Q"],
    i2: ["I² %", "I² %"],
    tau: ["Spread of the true effects (tau)", "تشتت الآثار الحقيقية (tau)"],
    slope: ["Slope", "الميل"],
    se: ["Std. Error", "الخطأ المعياري"],
  },
};

const EFFECTS: Record<string, { name: Pair; short: string; none: number; about: Pair }> = {
  means: { name: ["Hedges' g", "حجم الفرق (Hedges' g)"], short: "g", none: 0, about: ["Hedges' g. Above zero: the first group is higher.", "حجم الفرق (Hedges' g). أكبر من الصفر: المجموعة الأولى أعلى."] },
  correlations: { name: ["Correlation (r)", "معامل الارتباط (r)"], short: "r", none: 0, about: ["Correlation (r)", "معامل الارتباط (r)"] },
  events: { name: ["Odds ratio", "نسبة الأرجحية (OR)"], short: "OR", none: 1, about: ["Odds ratio. Above 1: more frequent in the first group.", "نسبة الأرجحية (OR). أكبر من 1: يحدث أكثر في المجموعة الأولى."] },
  differences: { name: ["Difference", "الفرق"], short: "", none: 0, about: ["Difference", "الفرق"] },
  ratios: { name: ["Ratio", "النسبة"], short: "", none: 1, about: ["Ratio", "النسبة"] },
};
const kindOf = (result: DataAnalysisResult) => {
  const note = result.notes.find((n) => n.code === "study_kind")?.detail;
  return EFFECTS[note?.names[0] ?? note?.key ?? ""] ?? EFFECTS.differences;
};

export const isStudies = (r: DataAnalysisResult) => r.analysis === "published" && r.tables.some((t) => t.id === "meta_studies");
export const isSurveyResult = (r: DataAnalysisResult) => r.analysis in SURVEY_TITLES || isStudies(r);
const pick = (pair: Pair, locale: Locale) => pair[locale === "ar" ? 1 : 0];

export function surveyWords(result: DataAnalysisResult, locale: Locale): Record<string, string> {
  const words = Object.fromEntries(Object.entries(WORDS[result.analysis] ?? {}).map(([k, pair]) => [k, pick(pair, locale)]));
  return isStudies(result) ? { ...words, effect: pick(kindOf(result).name, locale) } : words;
}

/** Rows whose name is more than the names of its columns. */
export function surveyRow(result: DataAnalysisResult, id: string, l: ResultLabel, locale: Locale): string | null {
  const ar = locale === "ar";
  if (id === "crossmap_axes") return `${ar ? "المحور" : "Axis"} ${l.key.replace("axis", "")}`;
  if (id === "trend_points") return l.key.replace("period", "");
  if (id === "prefer_pairs") return l.names.join(ar ? " قبل " : " before ");
  if (id === "test_answers" && result.notes.some((n) => n.code === "right_answer" && n.detail.key === l.key)) return `${l.names.join(" - ")} ${ar ? "(الصحيحة)" : "(right)"}`;
  if (id === "test_answers") return l.names.join(" - ");
  return null;
}

/** Common conventions, not laws. */
const ENOUGH = 0.7;
/** Ebel's guidance: below this an item hardly tells high scorers from low ones. */
const WEAK_ITEM = 0.2;
const [HARD, EASY] = [20, 90];
/** A wrong answer that fewer people choose does no work. */
const UNUSED = 5;
/** An answer of which less than this is on the map lies there almost by accident. */
const HARDLY_SHOWN = 50;
/** How far from everyone's average, in standard deviations, a group must be to be described by a column. */
const STANDS_OUT = 0.5;
/** Hennig's guidance for how often a group comes back. */
const STEADY = 75;

const columnOf = (t: ResultTable | undefined, key: string) => t?.columns.findIndex((c) => c.key === key) ?? -1;
export const at = (t: ResultTable | undefined, row: number, col: string): number | null => t?.rows[row]?.cells[columnOf(t, col)] ?? null;
export const rowOf = (t: ResultTable | undefined, key: string) => t?.rows.findIndex((r) => r.label.key === key) ?? -1;

export interface Tools {
  locale: Locale;
  label: (l: ResultLabel) => string;
  num: (key: string, v: number | null) => string;
  pText: (p: number) => string;
  ltr: (s: string) => string;
}
export interface Report {
  paragraphs: string[];
  footnotes: string[];
  figures: ReportFigure[];
  /** Those of `paragraphs` that warn about something. */
  cautions: string[];
}

/** What the sentences of a report need: numbers, names and notes, in the language of the page. */
export function writer(result: DataAnalysisResult, { locale, label, num, pText, ltr }: Tools) {
  const report: Report = { paragraphs: [], footnotes: [], figures: [], cautions: [] };
  const ar = locale === "ar";
  const plain = (key: string, v: number | null) => num(key, v).replace(/\u200e/g, "");
  const quote = (s: string) => (ar ? `«${s}»` : `“${s}”`);
  return {
    result, report, locale, ar, label, num, pText, ltr, plain, quote,
    say: (en: string, arabic: string) => void report.paragraphs.push(ar ? arabic : en),
    foot: (en: string, arabic: string) => void report.footnotes.push(ar ? arabic : en),
    warn: (en: string, arabic: string) => void (report.paragraphs.push(ar ? arabic : en), report.cautions.push(ar ? arabic : en)),
    L: (en: string, arabic: string) => (ar ? arabic : en),
    list: (names: string[], most = 12) => names.slice(0, most).map(quote).join(ar ? "، " : ", ") + (names.length > most ? (ar ? "، وغيرها" : ", and others") : ""),
    percent: (v: number | null) => ltr(`${plain("percent", v)}%`),
    range: (t: ResultTable | undefined, i: number, low = "ci_low", high = "ci_high") => ltr(`[${plain("b", at(t, i, low))}, ${plain("b", at(t, i, high))}]`),
    find: (id: string) => result.tables.find((t) => t.id === id),
    notes: (code: string) => result.notes.filter((n) => n.code === code).map((n) => n.detail.names.join(" - ") || n.detail.key),
  };
}
export type Writer = ReturnType<typeof writer>;

export function describeSurvey(result: DataAnalysisResult, tools: Tools): Report {
  const w = writer(result, tools);
  if (isStudies(result)) describeStudies(w);
  else if (result.analysis === "test_items") describeTest(w);
  else if (result.analysis === "preferences") describePreferences(w);
  else if (result.analysis === "answer_map") describeMap(w);
  else if (result.analysis === "trend_change") describeTrend(w);
  else if (result.analysis === "clusters") describeClusters(w);
  return w.report;
}

function describeTest({ say, foot, find, notes, num, range, percent, list, label, ltr }: Writer) {
  const [scale, items, answers] = [find("test_scale"), find("test_items"), find("test_answers")];
  const [count, kr20] = [at(scale, 0, "items"), at(scale, 0, "kr20") ?? 0];
  say(
    `The average score is ${num("mean", at(scale, 0, "mean"))} out of ${num("items", count)} (${percent(at(scale, 0, "mean_percent"))}).`,
    `متوسط الدرجة ${num("mean", at(scale, 0, "mean"))} من ${num("items", count)} (${percent(at(scale, 0, "mean_percent"))}).`,
  );
  const enough = kr20 >= ENOUGH;
  say(
    `The reliability of the test (KR-20) is ${num("kr20", kr20)}, with a 95% interval of ${range(scale, 0)}. This ${enough ? "reaches" : "is below"} .70, the value that is usually asked for.`,
    `ثبات الاختبار (${ltr("KR-20")}) هو ${num("kr20", kr20)}، وفترة الثقة 95% له ${range(scale, 0)}. وهذا ${enough ? "يصل إلى" : "أقل من"} ${ltr("0.70")}، وهي القيمة المطلوبة عادة.`,
  );
  const which = (test: (value: (col: string) => number | null) => boolean) => items?.rows.flatMap((r, i) => (test((c) => at(items, i, c)) ? [label(r.label)] : [])) ?? [];
  const tells = (v: (c: string) => number | null) => v("discrimination") ?? v("item_rest_r");
  const against = which((v) => (tells(v) ?? 0) < 0);
  const weak = which((v) => (tells(v) ?? 1) >= 0 && (tells(v) ?? 1) < WEAK_ITEM);
  const hard = which((v) => (v("right_percent") ?? 50) < HARD);
  const easy = which((v) => (v("right_percent") ?? 50) > EASY);
  if (against.length > 0) say(`Low scorers did better than high scorers on: ${list(against)}. The answer marked as right may be wrong, or the wording may mislead.`, `أصحاب الدرجات المنخفضة أجابوا أفضل من أصحاب الدرجات العالية في: ${list(against)}. قد تكون الإجابة المحددة كصحيحة خاطئة، أو الصياغة مضللة.`);
  if (weak.length > 0) say(`These hardly tell high scorers from low scorers (below .20): ${list(weak)}.`, `أسئلة لا تكاد تميز بين أصحاب الدرجات العالية والمنخفضة (أقل من ${ltr("0.20")}): ${list(weak)}.`);
  if (hard.length > 0) say(`Very hard, with fewer than ${HARD}% right: ${list(hard)}.`, `أسئلة صعبة جدًا، أجاب عنها صوابًا أقل من ${ltr(`${HARD}%`)}: ${list(hard)}.`);
  if (easy.length > 0) say(`Very easy, with more than ${EASY}% right: ${list(easy)}.`, `أسئلة سهلة جدًا، أجاب عنها صوابًا أكثر من ${ltr(`${EASY}%`)}: ${list(easy)}.`);
  if (against.length + weak.length + hard.length + easy.length === 0) say("No item stands out as too hard, too easy, or unable to tell high scorers from low ones.", "لا يوجد سؤال صعب جدًا أو سهل جدًا أو عاجز عن التمييز بين أصحاب الدرجات العالية والمنخفضة.");
  const right = notes("right_answer");
  const wrong = answers?.rows.flatMap((r, i) => (right.includes(r.label.names.join(" - ") || r.label.key) ? [] : [{ name: r.label.names.join(" - "), i }])) ?? [];
  const unused = wrong.filter(({ i }) => (at(answers, i, "chosen_percent") ?? 0) < UNUSED).map((x) => x.name);
  const pulls = wrong.filter(({ i }) => (at(answers, i, "chosen_percent") ?? 0) >= UNUSED && (at(answers, i, "strong_percent") ?? 0) > (at(answers, i, "weak_percent") ?? 0)).map((x) => x.name);
  if (unused.length > 0) say(`Wrong answers that hardly anyone chose: ${list(unused)}. They make the choice easier than it looks.`, `إجابات خاطئة لم يخترها أحد تقريبًا: ${list(unused)}. وجودها يجعل السؤال أسهل مما يبدو.`);
  if (pulls.length > 0) say(`Wrong answers that high scorers chose more often than low scorers: ${list(pulls)}.`, `إجابات خاطئة اختارها أصحاب الدرجات العالية أكثر من أصحاب الدرجات المنخفضة: ${list(pulls)}.`);
  const [empty] = notes("empty_as_wrong");
  if (empty) say(`Items left without an answer count as wrong: ${ltr(empty)}.`, `أسئلة تُركت بدون إجابة وحُسبت خطأ، وعددها ${ltr(empty)}.`);
  if (notes("no_two_sides").length > 0) say("The scores are too close to each other to compare high scorers with low scorers.", "الدرجات متقاربة جدًا، فلا يمكن مقارنة أصحاب الدرجات العالية بالمنخفضة.");
  const [[strong], [low]] = [notes("strong_people"), notes("weak_people")];
  if (strong) foot(
    `High and low scorers: the top and the bottom 27%, where people with the same score stay together (${strong} and ${low} people). Discrimination is the difference between their shares of right answers.`,
    `أصحاب الدرجات العالية والمنخفضة: أعلى 27% وأقل 27%، ومن لهم نفس الدرجة يبقون معًا (${ltr(strong)} و${ltr(low)}). والتمييز هو الفرق بين نسبتي الإجابات الصحيحة عندهم.`,
  );
  foot("The interval of KR-20 follows Feldt. KR-21 takes all the items as equally hard, so KR-20 usually leads.", `فترة الثقة لمعامل ${ltr("KR-20")} بطريقة فيلدت (Feldt). أما ${ltr("KR-21")} فيفترض أن الأسئلة متساوية الصعوبة، لذلك يُقدَّم ${ltr("KR-20")} عادة.`);
  if (count !== null && count < 10) foot("A short test is less steady than a long one with items of the same quality.", "الاختبار القصير أقل ثباتًا من اختبار طويل أسئلته بنفس الجودة.");
}

function describePreferences({ report, say, foot, find, notes, plain, pText, percent, quote, list, label, ltr, L, ar }: Writer) {
  const [ranks, test, pairs, worths] = [find("rank_summary"), find("prefer_test"), find("prefer_pairs"), find("worths")];
  const comma = ar ? "، " : ", ";
  const order = worths?.rows.map((r) => label(r.label)) ?? [];
  const lead = order[0];
  if (lead) {
    say(
      `${quote(lead)} comes first, with ${percent(at(worths, 0, "worth_percent"))} of the strength. The order is: ${list(order)}.`,
      `يأتي ${quote(lead)} أولًا بنسبة ${percent(at(worths, 0, "worth_percent"))} من القوة. والترتيب هو: ${list(order)}.`,
    );
  } else if (notes("no_worth").length > 0) {
    say(
      "The strengths could not be calculated, because an option, or a few of them together, won every time against the rest, or was never set beside them.",
      "تعذر حساب قوة الخيارات، لأن أحدها أو بعضها معًا فاز في كل مرة على الباقي، أو لم يوضع أمامه أبدًا.",
    );
  }
  if (ranks) {
    const best = ranks.rows.map((r, i) => ({ name: label(r.label), n: at(ranks, i, "first_n") ?? 0, share: at(ranks, i, "first_percent") })).sort((a, b) => b.n - a.n)[0];
    if (best) say(`The option that most people put first is ${quote(best.name)} (${percent(best.share)}).`, `أكثر خيار وضعه الناس أولًا هو ${quote(best.name)} (${percent(best.share)}).`);
  }
  const i = rowOf(test, "friedman") >= 0 ? rowOf(test, "friedman") : 0;
  const p = at(test, i, "p");
  if (p !== null) {
    const numbers = at(test, i, "chi2") !== null
      ? [ltr(`χ²(${plain("df", at(test, i, "df"))}) = ${plain("chi2", at(test, i, "chi2"))}`), pText(p), ltr(`W = ${plain("w", at(test, i, "w"))}`)].join(comma)
      : [ltr(`F(${plain("df1", at(test, i, "df1"))}, ${plain("df2", at(test, i, "df2"))}) = ${plain("f", at(test, i, "f"))}`), pText(p)].join(comma);
    if (p < 0.05) say(`The options are not all preferred alike (${numbers}).`, `الخيارات ليست مفضلة بنفس القدر (${numbers}).`);
    else say(`There is no sufficient evidence that some options are preferred to others (${numbers}).`, `لا توجد أدلة كافية على تفضيل بعض الخيارات على غيرها (${numbers}).`);
  }
  const clear = pairs?.rows.flatMap((r, row) => {
    const [a = "", b = ""] = r.label.names;
    const share = at(pairs, row, "first_percent") ?? 50;
    return (at(pairs, row, "p_holm") ?? 1) < 0.05 ? [share > 50 ? { a, b, share } : { a: b, b: a, share: 100 - share }] : [];
  }) ?? [];
  if (clear.length > 0) {
    const said = clear.slice(0, 8).map((c) => L(`${quote(c.a)} before ${quote(c.b)} (${percent(c.share)})`, `${quote(c.a)} قبل ${quote(c.b)} (${percent(c.share)})`)).join(comma) + (clear.length > 8 ? L(", and others", "، وغيرها") : "");
    say(`Set against each other, the clear preferences are: ${said}.`, `عند وضع كل خيارين أحدهما أمام الآخر، التفضيلات الواضحة هي: ${said}.`);
  } else if (pairs) {
    say("Taken two at a time, no preference is clear.", "عند وضع كل خيارين أحدهما أمام الآخر، لا يظهر تفضيل واضح.");
  }
  const [[same], [some]] = [notes("same_rank_twice"), notes("ranked_some")];
  if (same) say(`People who gave one place to two options, and were left out: ${ltr(same)}.`, `أشخاص أعطوا نفس الترتيب لخيارين وتم استبعادهم، وعددهم ${ltr(same)}.`);
  if (some) say(`People who placed only some of the options: ${ltr(some)}. What they left out counts as after what they placed.`, `أشخاص رتبوا بعض الخيارات فقط، وعددهم ${ltr(some)}. وما تركوه يُحسب بعد ما رتبوه.`);
  if (worths) {
    foot("Strengths add up to 100%. Between two options, the chance of each is its strength divided by the sum of the two.", `مجموع القوى ${ltr("100%")}. وبين أي خيارين، فرصة كل منهما هي قوته مقسومة على مجموع القوتين.`);
    foot(
      ranks ? "Plackett-Luce model, with errors from the spread between people." : "Bradley-Terry model, with errors from the spread between people, because each person answers several questions.",
      ranks ? "نموذج بلاكيت-لوس (Plackett-Luce)، والأخطاء المعيارية من التباين بين الأشخاص." : "نموذج برادلي-تيري (Bradley-Terry)، والأخطاء المعيارية من التباين بين الأشخاص، لأن كل شخص يجيب عن عدة أسئلة.",
    );
  }
  if (ranks) foot("Place 1 is the best.", "الترتيب 1 هو الأفضل.");
  foot("Each two options: exact binomial test, with Holm's correction for the number of pairs.", "كل خيارين: اختبار ذات الحدين الدقيق، مع تصحيح هولم لعدد المقارنات.");
  if (worths && worths.rows.length > 1) {
    report.figures.push({
      type: "shares",
      caption: L("The strength of each option. All of them add up to 100%.", "قوة كل خيار، ومجموعها كلها 100%."),
      bars: worths.rows.map((r, row) => ({ name: label(r.label), percent: at(worths, row, "worth_percent") ?? 0, text: `${plain("percent", at(worths, row, "worth_percent"))}%`, other: false })),
    });
  }
}

function describeMap({ result, report, say, warn, foot, find, notes, plain, pText, percent, quote, list, label, ltr, L, ar }: Writer) {
  const [test, axes, rows, columns, cells] = ["crossmap_test", "crossmap_axes", "crossmap_rows", "crossmap_columns", "crossmap_cells"].map(find);
  const [a, b] = [result.outcome ?? "", result.group ?? ""];
  const p = at(test, 0, "p") ?? 1;
  const numbers = `${ltr(`χ²(${plain("df", at(test, 0, "df"))}) = ${plain("chi2", at(test, 0, "chi2"))}`)}${ar ? "، " : ", "}${pText(p)}`;
  if (p < 0.05) say(`The answers to ${quote(a)} and ${quote(b)} go together (${numbers}).`, `توجد علاقة بين إجابات ${quote(a)} و${quote(b)} (${numbers}).`);
  else say(`There is no sufficient evidence that the answers to ${quote(a)} and ${quote(b)} go together (${numbers}), so the map may show chance only.`, `لا توجد أدلة كافية على علاقة بين إجابات ${quote(a)} و${quote(b)} (${numbers})، لذلك قد تكون الخريطة صورة للصدفة فقط.`);
  for (const [more, en, arabic] of [[true, "more often", "أكثر"], [false, "less often", "أقل"]] as const) {
    const found = cells?.rows.filter((_, i) => (at(cells, i, "residual") ?? 0) > 0 === more).map((r) => r.label.names.join(" - ")) ?? [];
    if (found.length > 0) say(`These go together ${en} than chance would give: ${list(found, 6)}.`, `إجابات تجتمع ${arabic} مما تعطيه الصدفة: ${list(found, 6)}.`);
  }
  if (notes("clear_cells")[0] === "0" && p < 0.05) say("No single pair of answers stands out on its own.", "لا توجد إجابتان بعينهما تجتمعان بوضوح أكثر أو أقل من الصدفة.");
  const shown = at(axes, 1, "cum_percent");
  say(`The map shows ${percent(shown)} of what there is to show.`, `الخريطة تظهر ${percent(shown)} من كل ما يمكن إظهاره.`);
  const places = [rows, columns].flatMap((t, side) => t?.rows.map((r, i) => ({ name: label(r.label), x: at(t, i, "axis1") ?? 0, y: at(t, i, "axis2") ?? 0, second: side === 1, clear: (at(t, i, "shown_percent") ?? 100) >= HARDLY_SHOWN })) ?? []);
  const hidden = places.filter((x) => !x.clear).map((x) => x.name);
  if (hidden.length > 0) say(`The map shows less than half of what sets these apart: ${list(hidden)}.`, `الخريطة تظهر أقل من نصف ما يميز هذه الإجابات: ${list(hidden)}.`);
  const [small] = notes("small_expected");
  if (small !== undefined) warn(`Many cells expect fewer than 5 people (${percent(Number(small))}), so the p-value is approximate.`, `كثير من الخلايا يُتوقع فيها أقل من 5 أشخاص (${percent(Number(small))})، لذلك القيمة الاحتمالية تقريبية.`);
  foot("Correspondence analysis, with principal coordinates for both columns.", "تحليل المراسلات (Correspondence analysis)، بالإحداثيات الرئيسية للعمودين.");
  foot("Adjusted residuals, with Holm's correction for the number of cells.", "البواقي المعدلة، مع تصحيح هولم لعدد الخلايا.");
  const axis = (i: number) => `${L("Axis", "المحور")} ${i + 1} (${plain("percent", at(axes, i, "percent"))}%)`;
  report.figures.push({
    type: "places",
    caption: L(
      "Two answers of one column that lie close together go with alike answers of the other. An answer far from the middle is far from the average. The distance between an answer of one column and one of the other has no exact meaning; the table of cells shows what goes together. A hollow mark: the map shows less than half of it.",
      "إجابتان متقاربتان من نفس العمود تتشابه معهما إجابات العمود الآخر. والإجابة البعيدة عن المنتصف بعيدة عن المتوسط. أما المسافة بين إجابة من عمود وإجابة من العمود الآخر فليس لها معنى دقيق، وجدول الخلايا يبين ما يجتمع معًا. العلامة المفرغة: الخريطة تظهر أقل من نصفها.",
    ),
    x: axis(0),
    y: axis(1),
    keys: [a, b],
    points: places,
  });
}

function describeTrend({ result, report, say, warn, foot, find, notes, num, plain, pText, range, quote, ltr, L, ar }: Writer) {
  const [model, t, gap, points] = ["trend_model", "trend_coefficients", "trend_gap", "trend_points"].map(find);
  const y = quote(result.outcome ?? "");
  const row = (key: string) => rowOf(t, key);
  const b = (key: string) => at(t, row(key), "b") ?? 0;
  const p = (key: string) => at(t, row(key), "p") ?? 1;
  const numbers = (key: string) => `95% CI ${range(t, row(key)).replace(/\u200e/g, "")}`;
  const inside = (key: string) => `${ltr(numbers(key))}${ar ? "، " : ", "}${pText(p(key))}`;
  if (p("jump") < 0.05) say(`At the change, ${y} jumped ${b("jump") > 0 ? "up" : "down"} by ${num("b", Math.abs(b("jump")))} (${inside("jump")}).`, `عند التغيير، ${b("jump") > 0 ? "ارتفع" : "انخفض"} ${y} فجأة بمقدار ${num("b", Math.abs(b("jump")))} (${inside("jump")}).`);
  else say(`There is no sufficient evidence of a sudden jump in ${y} at the change (${inside("jump")}).`, `لا توجد أدلة كافية على قفزة مفاجئة في ${y} عند التغيير (${inside("jump")}).`);
  say(
    `Before it, ${y} moved by ${num("b", b("slope_before"))} each period, and after it by ${num("b", b("slope_after"))}.`,
    `قبل التغيير كان ${y} يتحرك بمقدار ${num("b", b("slope_before"))} كل فترة، وبعده بمقدار ${num("b", b("slope_after"))}.`,
  );
  if (p("slope_change") < 0.05) say(`The two trends differ (${inside("slope_change")}).`, `الاتجاهان مختلفان (${inside("slope_change")}).`);
  else say(`There is no sufficient evidence that the two trends differ (${inside("slope_change")}).`, `لا توجد أدلة كافية على اختلاف الاتجاهين (${inside("slope_change")}).`);
  const away = at(gap, 0, "b") ?? 0;
  say(
    `At the last period, the line is ${num("b", Math.abs(away))} ${away >= 0 ? "above" : "below"} where the old trend would have led (95% interval ${range(gap, 0)}).`,
    `في آخر فترة، الخط ${away >= 0 ? "أعلى" : "أقل"} بمقدار ${num("b", Math.abs(away))} مما كان الاتجاه القديم سيصل إليه (فترة الثقة 95%: ${range(gap, 0)}).`,
  );
  say("Anything else that began at the same time would give the same picture.", "أي شيء آخر بدأ في نفس الوقت يعطي نفس الصورة.");
  const [[short], [averaged], [missing]] = ["short_side", "averaged_periods", "missing_periods"].map(notes);
  if (short) warn(`One side has only ${short} periods. With fewer than 8, the numbers are uncertain.`, `أحد الجانبين فيه ${ltr(short)} فترات فقط. ومع أقل من 8 تكون الأرقام غير مؤكدة.`);
  if (averaged) say(`Several rows share a period, so the average of each period was used (${averaged} periods).`, `يوجد أكثر من صف لنفس الفترة، لذلك تم استخدام متوسط كل فترة (عدد الفترات ${ltr(averaged)}).`);
  if (missing) say(`Periods that are missing between the others: ${missing}.`, `فترات ناقصة بين باقي الفترات، وعددها ${ltr(missing)}.`);
  const phi = at(model, 0, "phi");
  foot(
    `Interrupted time series: segmented regression by restricted maximum likelihood, where each period remembers the one before it (AR(1), ${ltr(`φ = ${plain("phi", phi)}`)}), with Satterthwaite's degrees of freedom.`,
    `السلاسل الزمنية المتقطعة (Interrupted time series): انحدار مجزأ بطريقة ${ltr("REML")}، ترتبط فيه كل فترة بالتي قبلها (${ltr(`AR(1), φ = ${plain("phi", phi)}`)})، ودرجات الحرية بطريقة ساترثويت (Satterthwaite).`,
  );
  if (result.more?.task === "quarters" || result.more?.task === "months") foot(`The part that returns every year is taken out (${result.more.task}).`, `تم فصل الجزء الذي يتكرر كل سنة (${result.more.task === "months" ? "بيانات شهرية" : "بيانات ربع سنوية"}).`);
  if (notes("months_read").length > 0) foot("The times are read as year and month, such as 202401.", `تُقرأ الأوقات كسنة وشهر، مثل ${ltr("202401")}.`);
  const before = at(model, 0, "before_n") ?? 0;
  if (points) report.figures.push({
    type: "trend",
    caption: L("Dots are the real values, the line is the trend, and the dashed line is where the old trend would have led. The upright line is the change.", "النقاط هي القيم الحقيقية، والخط هو الاتجاه، والخط المتقطع هو ما كان الاتجاه القديم سيصل إليه. والخط الرأسي هو وقت التغيير."),
    x: result.group ?? L("Period", "الفترة"),
    y: result.outcome ?? "",
    keys: [L("Real value", "القيمة الحقيقية"), L("Trend", "الاتجاه"), L("If the old trend went on", "لو استمر الاتجاه القديم")],
    change: before,
    points: points.rows.map((_, i) => ({ time: plain("time", at(points, i, "time")), value: at(points, i, "value") ?? 0, fitted: at(points, i, "fitted") ?? 0, expected: at(points, i, "expected") })),
  });
}

function describeClusters({ report, say, foot, find, notes, num, pText, percent, quote, label, ltr, L, ar }: Writer) {
  const [check, sizes, means] = ["cluster_check", "cluster_sizes", "cluster_means"].map(find);
  const comma = ar ? "، " : ", ";
  const [suggested, asked] = [notes("clusters_suggested")[0], notes("clusters_asked")[0]];
  const k = suggested ?? asked ?? "";
  const arabicCount = k === "2" ? "مجموعتين" : `${ltr(k)} مجموعات`;
  const p = at(check, 0, "p") ?? 1;
  const numbers = `${L("separation", "الانفصال")} ${num("silhouette", at(check, 0, "silhouette"))}${comma}${L("against", "مقابل")} ${num("silhouette", at(check, 0, "cloud_silhouette"))} ${L("without groups", "بدون مجموعات")}${comma}${pText(p)}`;
  if (p < 0.05) say(`These people form groups: they lie further apart than people without groups would (${numbers}).`, `هؤلاء الأشخاص يكوّنون مجموعات: فهم أكثر انفصالًا من أشخاص بلا مجموعات (${numbers}).`);
  else say(
    `There is no sufficient evidence that real groups exist (${numbers}). What follows divides one crowd into parts, and does not show different kinds of people.`,
    `لا توجد أدلة كافية على وجود مجموعات حقيقية (${numbers}). وما يلي تقسيم لجمهور واحد إلى أجزاء، ولا يعني وجود أنواع مختلفة من الناس.`,
  );
  if (suggested) say(`People separate best into ${k} groups.`, `أفضل انفصال بين الأشخاص عند تقسيمهم إلى ${arabicCount}.`);
  else say(`The number of groups, ${k}, was set beforehand.`, `عدد المجموعات (${ltr(k)}) محدد مسبقًا.`);
  sizes?.rows.forEach((r, g) => {
    const marks = means?.rows.flatMap((v, i) => {
      const [everyone, sd, own] = ["all_people", "sd", `cluster${g + 1}`].map((c) => at(means, i, c) ?? 0);
      const far = sd > 0 ? (own - everyone) / sd : 0;
      return Math.abs(far) >= STANDS_OUT ? [{ name: label(v.label), far }] : [];
    }).sort((x, z) => Math.abs(z.far) - Math.abs(x.far)).slice(0, 6) ?? [];
    const said = marks.map((m) => (m.far > 0 ? L(`higher in ${quote(m.name)}`, `أعلى في ${quote(m.name)}`) : L(`lower in ${quote(m.name)}`, `أقل في ${quote(m.name)}`))).join(comma) || L("close to the average in everything", "قريبة من المتوسط في كل شيء");
    say(`${label(r.label)} (${num("n", at(sizes, g, "n"))} people, ${percent(at(sizes, g, "percent"))}): ${said}.`, `${label(r.label)} (${num("n", at(sizes, g, "n"))} شخصًا، ${percent(at(sizes, g, "percent"))}): ${said}.`);
  });
  const shaky = sizes?.rows.filter((_, i) => (at(sizes, i, "kept_percent") ?? 100) < STEADY).map((r) => label(r.label)) ?? [];
  if (shaky.length > 0) say(`Other samples would change these groups: ${shaky.join(comma)}. Less than ${STEADY}% of each was found again.`, `هذه المجموعات تتغير مع عينات أخرى: ${shaky.join(comma)}. فأقل من ${ltr(`${STEADY}%`)} من كل منها يظهر مرة أخرى.`);
  say(
    "The groups were made from these columns, so testing whether they differ in the same columns says nothing new.",
    "المجموعات تكونت من هذه الأعمدة نفسها، لذلك اختبار الفروق بينها في نفس الأعمدة لا يضيف شيئًا.",
  );
  const [part] = notes("checked_part");
  foot(
    `Ward's method gives the starting centres and k-means finishes, on standardised columns. The check compares with ${num("clouds", at(check, 0, "clouds"))} simulated samples without groups that have the same correlations${part ? `, using ${part} of the people` : ""}.`,
    `طريقة وارد (Ward) تعطي المراكز الأولى، ثم طريقة ${ltr("k-means")}، على أعمدة معيارية. والفحص مقارنة مع ${num("clouds", at(check, 0, "clouds"))} عينة محاكاة بلا مجموعات لها نفس الارتباطات${part ? `، باستخدام ${ltr(part)} من الأشخاص` : ""}.`,
  );
  foot("Found again: the overlap (Jaccard) with the groups of 50 samples drawn from the same people. The start is fixed, so the same file gives the same groups.", `نسبة الظهور مرة أخرى: التداخل (Jaccard) مع مجموعات 50 عينة مسحوبة من نفس الأشخاص. ونقطة البداية ثابتة، فنفس الملف يعطي نفس المجموعات.`);
  if (sizes && means && sizes.rows.length <= 4 && means.rows.length >= 2 && means.rows.length <= 12) report.figures.push({
    type: "profiles",
    caption: L("How far each group lies from everyone's average, in standard deviations.", "مدى بعد كل مجموعة عن متوسط الجميع، بالانحرافات المعيارية."),
    y: L("Standard deviations from the average", "انحرافات معيارية عن المتوسط"),
    columns: means.rows.map((r) => label(r.label)),
    lines: sizes.rows.map((r, g) => ({ name: label(r.label), values: means.rows.map((_, i) => ((at(means, i, `cluster${g + 1}`) ?? 0) - (at(means, i, "all_people") ?? 0)) / (at(means, i, "sd") || 1)) })),
  });
}

function describeStudies({ result, report, say, foot, find, notes, plain, pText, range, list, label, ltr, L, ar }: Writer) {
  const [studies, model, spread, without, small] = ["meta_studies", "meta_model", "meta_spread", "meta_without", "meta_small"].map(find);
  const { short, none, about } = kindOf(result);
  const comma = ar ? "، " : ", ";
  const k = studies?.rows.length ?? 0;
  const p = at(model, 0, "p") ?? 1;
  const effect = at(model, 0, "effect") ?? none;
  const lead = `${ltr(`${short ? `${short} = ` : ""}${plain("effect", effect)}`)}${comma}${ltr(`95% CI ${range(model, 0).replace(/\u200e/g, "")}`)}${comma}${pText(p)}`;
  if (p < 0.05) say(`Put together, the ${k} studies show an effect ${effect > none ? "above" : "below"} ${none} (${lead}).`, `بتجميع الدراسات، وعددها ${ltr(String(k))}، يظهر أثر ${effect > none ? "أكبر" : "أقل"} من ${ltr(String(none))} (${lead}).`);
  else say(`Put together, the ${k} studies give no sufficient evidence of an effect (${lead}).`, `بتجميع الدراسات، وعددها ${ltr(String(k))}، لا توجد أدلة كافية على وجود أثر (${lead}).`);
  const [i2, q] = [at(spread, 0, "i2") ?? 0, at(spread, 0, "p") ?? 1];
  const spreadNumbers = `${ltr(`I² = ${plain("percent", i2)}%`)}${comma}${ltr(`Q(${plain("df", at(spread, 0, "df"))}) = ${plain("q", at(spread, 0, "q"))}`)}${comma}${pText(q)}`;
  if (q < 0.05) say(`The studies differ more than chance explains (${spreadNumbers}), so what differs between them matters as much as their average.`, `الدراسات تختلف أكثر مما تفسره الصدفة (${spreadNumbers})، لذلك ما يميز بعضها عن بعض مهم بقدر متوسطها.`);
  else say(`There is no sufficient evidence that the true effect differs between the studies (${spreadNumbers}). With few studies, a difference is easy to miss.`, `لا توجد أدلة كافية على اختلاف الأثر الحقيقي بين الدراسات (${spreadNumbers}). ومع عدد قليل من الدراسات يسهل ألا يظهر الاختلاف.`);
  const [low, high] = [at(model, 0, "new_low"), at(model, 0, "new_high")];
  if (low !== null && high !== null) say(
    `The true effect in a new study like these would probably lie in ${range(model, 0, "new_low", "new_high")}${low < none && high > none ? ", on either side" : ""}.`,
    `الأثر الحقيقي في دراسة جديدة تشبه هذه الدراسات يقع غالبًا في المدى ${range(model, 0, "new_low", "new_high")}${low < none && high > none ? "، أي في أي من الاتجاهين" : ""}.`,
  );
  const turns = without?.rows.filter((_, i) => (at(without, i, "p") ?? 1) < 0.05 !== p < 0.05).map((r) => label(r.label)) ?? [];
  if (turns.length > 0) say(`The answer rests on single studies. It would change without: ${list(turns)}.`, `النتيجة تعتمد على دراسات بعينها، وتتغير بدون: ${list(turns)}.`);
  else if (without) say("Leaving out any one study gives the same answer.", "حذف أي دراسة واحدة يعطي نفس النتيجة.");
  if (small) {
    const e = at(small, 0, "p") ?? 1;
    const numbers = `${ltr(`t(${plain("df", at(small, 0, "df"))}) = ${plain("t", at(small, 0, "t"))}`)}${comma}${pText(e)}`;
    if (e < 0.05) say(`Small studies give other effects than large ones (${numbers}). Small studies without a result may have stayed unpublished.`, `الدراسات الصغيرة تعطي آثارًا تختلف عن الكبيرة (${numbers}). وقد توجد دراسات صغيرة بلا نتيجة لم تُنشر.`);
    else say(`There is no sufficient evidence that small studies give other effects than large ones (${numbers}).`, `لا توجد أدلة كافية على أن الدراسات الصغيرة تعطي آثارًا تختلف عن الكبيرة (${numbers}).`);
    const by = small.rows[0]?.label.key;
    if (by === "sizes") foot("The error of a difference in standard deviations contains the difference itself, so the usual test of Egger finds a link where there is none. Here the sizes of the groups take its place.", "الخطأ المعياري للفرق بالانحراف المعياري يدخل فيه الفرق نفسه، لذلك قد يجد اختبار إيجر المعتاد ارتباطًا غير موجود. هنا حل محله حجم المجموعات.");
    else if (by === "peters") foot("The error of an odds ratio contains the ratio itself, so the test of Peters is used: it compares the effects with the number of people.", "الخطأ المعياري لنسبة الأرجحية يدخل فيه النسبة نفسها، لذلك تم استخدام اختبار بيترز الذي يقارن الآثار بعدد الأشخاص.");
    else if (e < 0.05 && kindOf(result) !== EFFECTS.correlations) foot("If these numbers are differences in standard deviations or odds ratios, this test can find a link where there is none, because the error contains the effect itself.", "إذا كانت هذه الأرقام فروقًا بالانحراف المعياري أو نسب أرجحية، فقد يجد هذا الاختبار ارتباطًا غير موجود، لأن الخطأ المعياري يدخل فيه الأثر نفسه.");
  } else say("Unpublished studies cannot be looked for with fewer than 10 studies.", "لا يمكن البحث عن أثر الدراسات غير المنشورة بأقل من 10 دراسات.");
  const [half] = notes("half_added");
  if (half) say(`Studies with a zero, where half a person was added to each cell: ${half}.`, `دراسات فيها صفر وأضيف نصف شخص إلى كل خلية فيها، وعددها ${ltr(half)}.`);
  const lopsided = notes("lopsided_study");
  if (lopsided.length > 0) say(`The number does not lie in the middle of its interval in: ${list(lopsided)}. This can be a typing error, or an interval of another kind.`, `الرقم لا يقع في منتصف فترة الثقة في: ${list(lopsided)}. قد يكون خطأ في الكتابة، أو فترة ثقة من نوع آخر.`);
  foot("Random effects by restricted maximum likelihood, with the interval of Knapp and Hartung, never narrower than the usual one.", `نموذج الآثار العشوائية بطريقة ${ltr("REML")}، وفترة الثقة بطريقة ناب وهارتونج (Knapp-Hartung) على ألا تكون أضيق من المعتادة.`);
  foot("I² is the share of the differences between the studies that chance does not explain.", `معامل ${ltr("I²")} هو نسبة الاختلاف بين الدراسات التي لا تفسرها الصدفة.`);
  const row = (t: ResultTable | undefined, i: number, title: string) => ({
    name: title, value: at(t, i, "effect") ?? none, low: at(t, i, "ci_low"), high: at(t, i, "ci_high"),
    text: `${title}: ${plain("effect", at(t, i, "effect"))} ${range(t, i).replace(/\u200e/g, "")}`, clear: (at(t, i, "ci_low") ?? none) > none || (at(t, i, "ci_high") ?? none) < none,
  });
  report.figures.push({
    type: "forest",
    caption: L("Each study with its 95% interval. A larger mark weighs more. The diamond is all of them together, and the thin line through it is where a new study would probably lie.", "كل دراسة مع فترة الثقة 95%. العلامة الأكبر وزنها أكبر. والمعيّن هو كل الدراسات معًا، والخط الرفيع حوله هو المدى المتوقع لدراسة جديدة."),
    x: pick(about, ar ? "ar" : "en"),
    none,
    ratio: none === 1,
    rows: [
      ...(studies?.rows.map((r, i) => ({ ...row(studies, i, label(r.label)), weight: at(studies, i, "weight") ?? 0 })) ?? []),
      { ...row(model, 0, L("All together", "كل الدراسات معًا")), total: { low, high } },
    ],
  });
}
