import { directionOf } from "../i18n/direction";
import type { DataAnalysisResult, ResultLabel, ResultTable } from "../types/dataAnalysis";
import { at, rowOf, writer, type Report, type Tools, type Writer } from "./surveyReport";

/** Words and sentences for must-haves, recipes, choices between options, and a model on published tables. */
type Locale = "ar" | "en";
type Pair = readonly [en: string, ar: string];

export const STRONGER_TITLES: Record<string, Pair> = {
  must_have: ["What the result was never seen without", "ما لم تظهر النتيجة من غيره (الشرط اللازم)"],
  recipes: ["Recipes for the result", "خلطات النجاح"],
  choices: ["How people choose", "كيف يختار الناس"],
};
export const JOINT_TITLE: Pair = ["A model tested on published studies (meta-analytic structural model)", "اختبار نموذج على دراسات منشورة"];

export const STRONGER_TABLES: Record<string, Pair> = {
  must_effects: ["How large the empty corner is", "حجم الركن الخالي"],
  must_levels: ["The least of each factor at every level of the result", "أقل قدر ظهر من كل عامل عند كل مستوى من النتيجة"],
  recipes: ["The recipes", "الخلطات"],
  recipe_total: ["All the recipes together", "كل الخلطات معًا"],
  recipe_parts: ["What each recipe holds", "مكونات كل خلطة"],
  recipe_rows: ["The combinations that people have", "الخلطات الموجودة عند الأشخاص"],
  recipe_needed: ["Is one thing needed every time?", "هل يوجد شيء واحد لازم في كل مرة؟"],
  recipe_short: ["The shortest answer (parsimonious solution)", "أقصر إجابة (Parsimonious solution)"],
  recipe_long: ["The answer without any assumption (complex solution)", "الإجابة بدون أي افتراض (Complex solution)"],
  recipe_chance: ["Could it be chance?", "هل يمكن أن تكون صدفة؟"],
  recipe_sets: ["Who belongs to each set", "من ينتمي إلى كل مجموعة"],
  choice_importance: ["How much each part moves the choice", "مدى تأثير كل عنصر في الاختيار"],
  choice_effects: ["What each level adds to the choice", "ما يضيفه كل مستوى إلى فرصة الاختيار"],
  offer_counts: ["How often each level was chosen", "كم مرة تم اختيار كل مستوى"],
  choice_places: ["The place of the chosen option", "مكان الخيار الذي تم اختياره"],
  choice_fit: ["How well the model knows the choices", "مدى معرفة النموذج بالاختيارات"],
  joint_paths: ["The arrows", "الأسهم"],
  joint_through: ["Relationships that pass through another measure", "العلاقات التي تمر بمقياس آخر"],
  joint_fit: ["Does the model agree with the studies?", "هل يتفق النموذج مع الدراسات؟"],
  joint_left: ["The correlation that the model misses most", "الارتباط الذي يبتعد عنه النموذج أكثر من غيره"],
  joint_explained: ["What the model explains", "ما يفسره النموذج"],
  joint_pooled: ["One correlation table from all the studies", "جدول ارتباطات واحد من كل الدراسات"],
  joint_spread: ["Do the studies agree with each other?", "هل تتفق الدراسات فيما بينها؟"],
  joint_studies: ["The studies", "الدراسات"],
};
/** The answer first, and what it was made of after it. */
export function inStrongerOrder<T extends { id: string }>(tables: T[]): T[] {
  const place = (t: T) => Object.keys(STRONGER_TABLES).indexOf(t.id) + 1 || Infinity;
  return [...tables].sort((a, b) => (place(a) < place(b) ? -1 : place(a) > place(b) ? 1 : 0));
}

/** Kept with the result for the drawing only. */
export const DRAWN_ONLY = ["must_cells", "must_steps", "must_line", "must_edges"];
export const STRONGER_COUNTS = ["inside_n", "outside_n", "shown", "chosen", "people", "choices", "studies", "given", "above_line", "leads"];
export const STRONGER_ONE_DECIMAL = ["importance", "hits", "by_chance"];
/** Rows that hold two names with an arrow between them, or without one. */
export const JOINT_ARROWS = ["joint_paths", "joint_through"];
export const JOINT_PAIRS = ["joint_pooled", "joint_left"];

const RANGE: Record<string, Pair> = { ci_low: ["95% CI, Lower", "فترة الثقة 95%: من"], ci_high: ["95% CI, Upper", "فترة الثقة 95%: إلى"] };
const SE: Record<string, Pair> = { se: ["Std. Error", "الخطأ المعياري"], z: ["z", "z"] };
const LEVELS: Record<string, Pair> = Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`level${i * 10}`, [`${i * 10}% of the way up`, `\u200e${i * 10}%\u200e من المدى`]]));

const WORDS: Record<string, Record<string, Pair>> = {
  must_have: {
    ...LEVELS,
    steps_d: ["Size (steps, CE-FDH)", "الحجم (الدرجات CE-FDH)"],
    line_d: ["Size (line, CR-FDH)", "الحجم (الخط CR-FDH)"],
    line_p: ["Sig. (line)", "القيمة الاحتمالية (الخط)"],
    without_one: ["Size without one person", "الحجم بدون شخص واحد"],
    above_line: ["Corners above the line", "الأركان فوق الخط"],
    y_value: ["The result", "النتيجة"],
  },
  recipes: {
    n: ["People", "الأشخاص"],
    consistency: ["Consistency", "الاتساق (Consistency)"],
    pri: ["PRI", "PRI"],
    coverage: ["Coverage", "التغطية (Coverage)"],
    unique_coverage: ["Covered by it alone", "ما تغطيه وحدها"],
    ron: ["Relevance (RoN)", "الأهمية (RoN)"],
    leads: ["Counts (1 = yes)", "تُحسب (1 = نعم)"],
    mark_out: ["Fully outside", "خارجها تمامًا"],
    mark_middle: ["Middle", "المنتصف"],
    mark_in: ["Fully inside", "داخلها تمامًا"],
    inside_n: ["People inside", "الأشخاص داخلها"],
    outside_n: ["People outside", "الأشخاص خارجها"],
    together: ["All recipes", "كل الخلطات"],
    real_rows: ["Combinations that count", "الخلطات المحسوبة"],
    chance_mean: ["By chance, on average", "بالصدفة، في المتوسط"],
    chance_high: ["By chance, 95% are below", "بالصدفة، 95% أقل من"],
  },
  choices: {
    ...RANGE,
    ...SE,
    none: ["None of these", "لا شيء منها"],
    model: ["Model", "النموذج"],
    importance: ["Importance %", "الأهمية %"],
    chi_square: ["Wald chi-square", "مربع كاي (Wald)"],
    b: ["B", "B"],
    ratio: ["Odds ratio", "نسبة الأرجحية (OR)"],
    shown: ["Times shown", "مرات الظهور"],
    chosen: ["Times chosen", "مرات الاختيار"],
    percent: ["Chosen when shown %", "تم اختياره عند ظهوره %"],
    people: ["People", "الأشخاص"],
    choices: ["Choices", "الاختيارات"],
    r2: ["McFadden's R²", "معامل ماكفادن (R²)"],
    hits: ["Choices guessed right %", "اختيارات توقعها النموذج صوابًا %"],
    by_chance: ["By chance %", "بالصدفة %"],
  },
  joint: {
    ...RANGE,
    ...SE,
    beta: ["Path (standardised)", "المسار (معياري)"],
    lowest_without: ["Lowest without one study", "الأقل بدون دراسة واحدة"],
    highest_without: ["Highest without one study", "الأعلى بدون دراسة واحدة"],
    indirect: ["Through others", "عبر غيره"],
    total: ["Total", "الكلي"],
    total_low: ["Total, 95% CI, Lower", "الكلي، فترة الثقة 95%: من"],
    total_high: ["Total, 95% CI, Upper", "الكلي، فترة الثقة 95%: إلى"],
    total_p: ["Sig. (total)", "القيمة الاحتمالية (الكلي)"],
    chi_square: ["Chi-square", "مربع كاي"],
    rmsea: ["RMSEA", "RMSEA"],
    cfi: ["CFI", "CFI"],
    srmr: ["SRMR", "SRMR"],
    value: ["Value", "القيمة"],
    seen: ["In the studies", "في الدراسات"],
    expected: ["By the model", "حسب النموذج"],
    left: ["Difference", "الفرق"],
    r: ["Correlation (r)", "معامل الارتباط (r)"],
    r2: ["R²", "R²"],
    studies: ["Studies", "الدراسات"],
    n: ["People", "الأشخاص"],
    given: ["Correlations reported", "الارتباطات المذكورة"],
    tau: ["Spread between studies (tau)", "التشتت بين الدراسات (tau)"],
    new_low: ["A new study, from", "دراسة جديدة: من"],
    new_high: ["A new study, to", "دراسة جديدة: إلى"],
    between: ["Between the studies", "بين الدراسات"],
    q: ["Q", "Q"],
  },
};

export const isJoint = (r: DataAnalysisResult) => r.analysis === "published" && r.tables.some((t) => t.id === "joint_paths");
export const isStrongerResult = (r: DataAnalysisResult) => r.analysis in STRONGER_TITLES || isJoint(r);
const pick = (pair: Pair, locale: Locale) => pair[locale === "ar" ? 1 : 0];

export function strongerWords(result: DataAnalysisResult, locale: Locale): Record<string, string> {
  const words = Object.fromEntries(Object.entries(WORDS[isJoint(result) ? "joint" : result.analysis] ?? {}).map(([k, pair]) => [k, pick(pair, locale)]));
  return result.analysis === "must_have" && result.outcome ? { ...words, y_value: result.outcome } : words;
}

/**
 * "Training + no pressure" from the key "V2|~V3". The marks keep each name beside its own "no": Arabic names in an English
 * line, or English names in an Arabic one, would else change places around the plus sign. A name alone is a name as anywhere.
 */
export function recipeName(l: ResultLabel, locale: Locale): string {
  const parts = l.key.split("|");
  const names = parts.length === l.names.length ? l.names : parts;
  if (names.length === 1 && !parts[0].startsWith("~")) return names[0];
  const [no, mark] = locale === "ar" ? ["غياب", "\u200f"] : ["no", "\u200e"];
  return mark + names.map((n, i) => (parts[i].startsWith("~") ? `${no} ${whole(n, locale)}` : whole(n, locale))).join(` ${mark}+${mark} `);
}

/** A name in the other language with a number or a sign at an end, such as "5 years", or an Arabic one with English in it, keeps its parts in place. */
function whole(name: string, locale: Locale): string {
  if (locale === "ar") return directionOf(name) === "rtl" || /^[A-Za-z](.*[A-Za-z])?$/s.test(name) ? name : `\u200e${name}\u200e`;
  return directionOf(name) === "ltr" || /^[\p{Script=Arabic}\s]+$/u.test(name) ? name : `\u2067${name}\u2069`;
}

const NAMED_BY_PARTS = ["recipes", "recipe_rows", "recipe_needed", "recipe_short", "recipe_long"];
export function strongerRow(result: DataAnalysisResult, id: string, l: ResultLabel, locale: Locale): string | null {
  const ar = locale === "ar";
  if (!isStrongerResult(result)) return null;
  if (NAMED_BY_PARTS.includes(id)) return recipeName(l, locale);
  if (id === "recipe_parts") return `${ar ? "الخلطة" : "Recipe"} ${l.key.replace("recipe", "")}`;
  if (id === "choice_places") return `${ar ? "الخيار" : "Option"} ${l.key.replace("place", "")}`;
  if (["choice_effects", "offer_counts", "recipe_sets"].includes(id) && l.names.length === 2) return l.names.join(": ");
  return null;
}

/** The usual signs for a recipe: large for what the shortest answer needs too, a cross for an absence. */
export const partMark = (v: number | null) => (v === null ? "" : { "2": "●", "1": "•", "-1": "×", "-2": "⊗" }[String(v)] ?? "");

/** Dul's guidance for the size of an empty corner. */
const CORNER = [0.1, 0.3, 0.5];
const CORNER_WORDS: Pair[] = [["small", "صغير"], ["medium", "متوسط"], ["large", "كبير"], ["very large", "كبير جدًا"]];
/** Below this an empty corner says little, whatever its p-value. */
export const LEAST_CORNER = CORNER[0];
/** The level of the result that the text gives as an example. */
const HIGH = 80;
/** A single thing that nearly everyone with the result has. */
const NEEDED = 0.9;
/** Below this, something is needed only because nearly everybody has it. */
const TELLING = 0.5;
const FITS = { cfi: 0.95, rmsea: 0.06, srmr: 0.08 };

export function describeStronger(result: DataAnalysisResult, tools: Tools): Report {
  const w = writer(result, tools);
  if (isJoint(result)) describeJoint(w);
  else if (result.analysis === "must_have") describeMust(w);
  else if (result.analysis === "recipes") describeRecipes(w);
  else if (result.analysis === "choices") describeChoices(w);
  return w.report;
}

/** Whether a factor reads as a must-have: a corner large enough, and rare when the result is shuffled. */
export const isMust = (t: ResultTable | undefined, row: number) => (at(t, row, "steps_d") ?? 0) >= LEAST_CORNER && (at(t, row, "p_holm") ?? at(t, row, "p") ?? 1) < 0.05;

function describeMust({ result, report, say, warn, foot, find, notes, num, pText, quote, label, ltr, L, ar }: Writer) {
  const comma = ar ? "، " : ", ";
  const [effects, levels] = [find("must_effects"), find("must_levels")];
  const low = result.more?.task === "low";
  const y = quote(result.outcome ?? "");
  const rows = effects?.rows.map((r, i) => ({ i, key: r.label.key, name: label(r.label), d: at(effects, i, "steps_d") ?? 0, p: at(effects, i, "p_holm") ?? at(effects, i, "p") ?? 1, one: at(effects, i, "without_one") ?? 0, must: isMust(effects, i) })) ?? [];
  const high = rowOf(levels, `level${HIGH}`);
  for (const r of rows.filter((x) => x.must).sort((a, b) => b.d - a.d)) {
    const size = CORNER_WORDS[CORNER.filter((c) => r.d >= c).length];
    say(
      `A high ${y} was not seen without ${low ? "a low" : "enough of"} ${quote(r.name)}. The empty corner takes ${num("steps_d", r.d)} of the drawing, which is ${size[0]} (${pText(r.p)}).`,
      `لم تظهر قيمة عالية في ${y} من غير ${low ? "انخفاض" : "قدر كافٍ من"} ${quote(r.name)}. والركن الخالي يأخذ ${num("steps_d", r.d)} من الرسم، وهو حجم ${size[1]} (${pText(r.p)}).`,
    );
    const needed = at(levels, high, r.key);
    // "35.000" reads as thousands in a sentence.
    const short = (v: number | null) => ltr(String(Number((v ?? 0).toFixed(2))));
    const value = short(at(levels, high, "y_value"));
    if (needed !== null) say(
      `Nobody reached ${value} in ${y} with ${low ? "more" : "less"} than ${short(needed)} in ${quote(r.name)}.`,
      `لم يصل أحد إلى ${value} في ${y} وعنده ${low ? "أكثر" : "أقل"} من ${short(needed)} في ${quote(r.name)}.`,
    );
    if (Math.abs(r.one - r.d) > Math.max(0.05, r.d / 4)) warn(
      `This rests on few people: without a single one of them, the size becomes ${num("steps_d", r.one)}.`,
      `هذه النتيجة تعتمد على عدد قليل جدًا: بدون شخص واحد فقط يصبح الحجم ${num("steps_d", r.one)}.`,
    );
  }
  const not = rows.filter((r) => !r.must).map((r) => `${quote(r.name)} (${pText(r.p)})`);
  if (not.length > 0) say(
    `There is no sufficient evidence that a high ${y} needs: ${not.join(comma)}. ${not.length === 1 ? "It" : "They"} may still go with it.`,
    `لا توجد أدلة كافية على أن القيمة العالية في ${y} تحتاج إلى: ${not.join(comma)}. وقد تكون بينهما علاقة رغم ذلك.`,
  );
  foot(
    "A must-have is not a promise: with it, the result can still be low. What was not seen among these people may exist among others.",
    "الشرط اللازم ليس ضمانًا: فقد يوجد وتبقى النتيجة منخفضة. وما لم يظهر عند هؤلاء الأشخاص قد يوجد عند غيرهم.",
  );
  const [shuffles] = notes("shuffles");
  foot(
    `Necessary condition analysis (Dul). The p-value is how often a corner this large appears when the results are shuffled among the people ${shuffles} times${rows.length > 1 ? ", with Holm's correction for the number of factors" : ""}. A factor is read as a must-have from a size of .10 and p < .05.`,
    `تحليل الشرط الضروري (Dul). والقيمة الاحتمالية هي نسبة ظهور ركن بهذا الحجم عند خلط النتائج بين الأشخاص ${ltr(shuffles ?? "")} مرة${rows.length > 1 ? "، مع تصحيح هولم لعدد العوامل" : ""}. ويُعد العامل شرطًا لازمًا من حجم ${ltr("0.10")} وقيمة احتمالية أقل من ${ltr("0.05")}.`,
  );
  if (levels) foot("An empty cell means that this level was reached even at the end of the factor where the least is asked.", "الخانة الفارغة تعني أن هذا المستوى ظهر حتى عند أقل قدر مطلوب من العامل.");
  for (const r of rows) {
    const of = (id: string) => result.tables.find((t) => t.id === id && t.subject?.key === r.key);
    const [cells, steps, line, edges] = DRAWN_ONLY.map(of);
    if (!cells || !steps || !edges) continue;
    const points = (t: ResultTable) => t.rows.map((_, i) => ({ x: at(t, i, "x") ?? 0, y: at(t, i, "y_value") ?? 0, n: at(t, i, "n") ?? 0 }));
    report.figures.push({
      type: "corner",
      caption: L(`${r.name} and ${result.outcome}. Nobody stands in the coloured corner. A larger circle holds more people.`, `${r.name} مع ${result.outcome}. لا يوجد أحد في الركن الملوّن. والدائرة الأكبر فيها أشخاص أكثر.`),
      x: r.name,
      y: result.outcome ?? "",
      keys: ar ? ["الحد بالدرجات", "الحد بخط مستقيم"] : ["The border in steps", "The border as a line"],
      xRange: [at(edges, 0, "x_min") ?? 0, at(edges, 0, "x_max") ?? 1],
      yRange: [at(edges, 0, "y_min") ?? 0, at(edges, 0, "y_max") ?? 1],
      turned: low,
      cells: points(cells),
      steps: points(steps).map((p) => [p.x, p.y]),
      line: line ? { slope: at(line, 0, "slope") ?? 0, intercept: at(line, 0, "intercept") ?? 0 } : null,
    });
  }
}

function describeRecipes({ result, say, foot, find, notes, num, percent, pText, quote, list, ltr, L, locale }: Writer) {
  const [found, total, needed, chance] = [find("recipes"), find("recipe_total"), find("recipe_needed"), find("recipe_chance")];
  const y = result.more?.task === "low" ? L(`the absence of ${quote(result.outcome ?? "")}`, `غياب ${quote(result.outcome ?? "")}`) : quote(result.outcome ?? "");
  const share = (v: number | null) => percent(100 * (v ?? 0));
  const count = found?.rows.length ?? 0;
  if (found && total) {
    say(
      `${count === 1 ? "One recipe leads" : `${count} recipes lead`} to ${y}. Together they cover ${share(at(total, 0, "coverage"))} of it, and hold in ${share(at(total, 0, "consistency"))}.`,
      `${count === 1 ? `توجد خلطة واحدة تؤدي إلى ${y}` : `عدد الخلطات التي تؤدي إلى ${y}: ${ltr(String(count))}`}. وهي معًا تغطي ${share(at(total, 0, "coverage"))} منه، وتصدق بنسبة ${share(at(total, 0, "consistency"))}.`,
    );
    found.rows.slice(0, 6).forEach((r, i) => say(
      `Recipe ${i + 1}: ${quote(recipeName(r.label, "en"))}. It holds in ${share(at(found, i, "consistency"))} and covers ${share(at(found, i, "coverage"))}.`,
      `الخلطة ${ltr(String(i + 1))}: ${quote(recipeName(r.label, "ar"))}. تصدق بنسبة ${share(at(found, i, "consistency"))} وتغطي ${share(at(found, i, "coverage"))}.`,
    ));
  } else if (notes("every_row_leads").length > 0) {
    say(`Every combination leads to ${y} often enough, so no recipe stands out. The marks of the set of the result may be too easy.`, `كل الخلطات تؤدي إلى ${y} بنسبة كافية، فلا توجد خلطة تتميز. قد تكون علامات مجموعة النتيجة سهلة جدًا.`);
  } else {
    say(`No combination leads to ${y} often enough.`, `لا توجد خلطة تؤدي إلى ${y} بنسبة كافية.`);
  }
  const p = at(chance, 0, "p");
  if (p !== null) {
    if (p < 0.05) say(`Chance hardly gives this much: in shuffled data the combinations covered ${share(at(chance, 0, "chance_mean"))} on average (${pText(p)}).`, `من الصعب أن تعطي الصدفة هذا القدر: ففي بيانات مخلوطة غطت الخلطات ${share(at(chance, 0, "chance_mean"))} في المتوسط (${pText(p)}).`);
    else say(`These recipes may be chance: shuffled data often gives combinations that cover as much (${pText(p)}).`, `قد تكون هذه الخلطات صدفة: فالبيانات المخلوطة تعطي كثيرًا خلطات تغطي نفس القدر (${pText(p)}).`);
  }
  const always = needed?.rows.flatMap((r, i) => ((at(needed, i, "consistency") ?? 0) >= NEEDED ? [{ name: recipeName(r.label, locale), telling: (at(needed, i, "ron") ?? 1) >= TELLING }] : [])) ?? [];
  if (always.length > 0) {
    say(`Nearly always there when ${y} is there: ${list(always.map((a) => a.name))}.`, `موجود دائمًا تقريبًا عندما يوجد ${y}: ${list(always.map((a) => a.name))}.`);
    const common = always.filter((a) => !a.telling).map((a) => a.name);
    if (common.length > 0) say(`But nearly everybody has this, with the result or without it: ${list(common)}.`, `لكن هذا موجود عند الجميع تقريبًا، مع النتيجة أو بدونها: ${list(common)}.`);
  } else say(`No single thing is there every time that ${y} is there.`, `لا يوجد شيء واحد يظهر في كل مرة يوجد فيها ${y}.`);
  const [ways, rare, empty] = ["several_solutions", "rare_rows", "empty_rows"].map((c) => notes(c)[0]);
  if (ways) say(`The data allows ${ways} answers of the same length. The one that covers most is shown.`, `البيانات تسمح بإجابات أخرى بنفس الطول، وعددها كلها ${ltr(ways)}. والمعروضة هي التي تغطي أكثر.`);
  if (rare) say(`People in combinations that are too rare to count: ${rare}.`, `أشخاص في خلطات نادرة لم تُحسب، وعددهم ${ltr(rare)}.`);
  const middle = notes("in_the_middle");
  if (middle.length > 0) say(`Some people stand exactly on the middle mark of ${list(middle)}. They were counted as just inside. A mark between two answers avoids this.`, `بعض الأشخاص عند علامة المنتصف تمامًا في ${list(middle)}، وحُسبوا داخل المجموعة. ويمكن تجنب ذلك بعلامة بين إجابتين.`);
  if (notes("solution_searched").length > 0) foot("There are too many possible answers to try them all, so a short one was built step by step.", "الإجابات الممكنة كثيرة جدًا، لذلك تم بناء إجابة قصيرة خطوة بخطوة.");
  const { cut = 0.8, least = 1 } = result.more ?? {};
  foot(
    `Fuzzy-set qualitative comparative analysis (Ragin), intermediate solution. A combination counts with at least ${least} ${least === 1 ? "person" : "people"}, a consistency of ${num("cut", cut)} and a PRI of .50. Combinations that nobody has: ${empty ?? 0}.`,
    `التحليل المقارن الكيفي بالمجموعات الضبابية (fsQCA)، والمعروض هو الحل الوسيط (Intermediate). تُحسب الخلطة إذا كان فيها ${ltr(String(least))} من الأشخاص على الأقل، واتساقها ${num("cut", cut)}، وقيمة ${ltr("PRI")} لها ${ltr("0.50")}. وعدد الخلطات التي لا توجد عند أحد: ${ltr(empty ?? "0")}.`,
  );
  if (found) foot("● there, and in the shortest answer too. • there. ⊗ absent, and in the shortest answer too. × absent. An empty cell: it does not matter.", "● موجود، وموجود في أقصر إجابة أيضًا. • موجود. ⊗ غائب، وغائب في أقصر إجابة أيضًا. × غائب. الخانة الفارغة: لا يفرق.");
  foot("The answer depends on the marks of the sets. Recipes say what goes together with the result, and do not show that one thing makes another.", "الإجابة تعتمد على علامات المجموعات. والخلطات تقول ما يجتمع مع النتيجة، ولا تثبت أن شيئًا يسبب شيئًا.");
}

function describeChoices({ report, say, warn, foot, find, notes, plain, percent, pText, quote, list, label, ltr, L, ar }: Writer) {
  const [parts, effects, fit, counts] = [find("choice_importance"), find("choice_effects"), find("choice_fit"), find("offer_counts")];
  const comma = ar ? "، " : ", ";
  const range = (i: number) => ltr(`${plain("importance", at(parts, i, "ci_low"))}% - ${plain("importance", at(parts, i, "ci_high"))}%`);
  const order = parts?.rows.map((r, i) => ({ i, name: label(r.label), clear: (at(parts, i, "p") ?? 1) < 0.05, share: percent(at(parts, i, "importance")), p: pText(at(parts, i, "p") ?? 1) })) ?? [];
  const lead = order[0];
  if (lead && order.length > 1) say(
    `${quote(lead.name)} moves the choice most: ${lead.share} of the importance (95% interval ${range(0)}). The order is: ${order.map((o) => `${quote(o.name)} (${o.share}${comma}${o.p})`).join(comma)}.`,
    `${quote(lead.name)} هو الأكثر تأثيرًا في الاختيار: ${lead.share} من الأهمية (فترة الثقة 95%: ${range(0)}). والترتيب: ${order.map((o) => `${quote(o.name)} (${o.share}${comma}${o.p})`).join(comma)}.`,
  );
  const groups = order.map((o) => {
    const rows = effects?.rows.flatMap((r, i) => (r.label.names.length === 2 && r.label.names[0] === o.name ? [{ level: r.label.names[1], b: at(effects, i, "b") ?? 0 }] : [])) ?? [];
    return { ...o, rows: [...rows].sort((a, b) => b.b - a.b), first: rows.find((r) => r.b === 0)?.level ?? "" };
  });
  for (const g of groups.filter((x) => x.clear && x.rows.length > 1)) say(
    `In ${quote(g.name)}, people like ${quote(g.rows[0].level)} best and ${quote(g.rows[g.rows.length - 1].level)} least.`,
    `في ${quote(g.name)}، المستوى المفضل أكثر هو ${quote(g.rows[0].level)}، والأقل تفضيلًا هو ${quote(g.rows[g.rows.length - 1].level)}.`,
  );
  const unclear = groups.filter((g) => !g.clear).map((g) => g.name);
  if (unclear.length > 0) say(`There is no sufficient evidence that the choice depends on: ${list(unclear)}.`, `لا توجد أدلة كافية على أن الاختيار يتأثر بـ: ${list(unclear)}.`);
  const none = rowOf(counts, "none");
  if (none >= 0) say(`People chose none of the options in ${percent(at(counts, none, "percent"))} of the questions that allowed it.`, `لم يختر الأشخاص أي خيار في ${percent(at(counts, none, "percent"))} من الأسئلة التي تسمح بذلك.`);
  say(
    `The model guesses ${percent(at(fit, 0, "hits"))} of the choices right, against ${percent(at(fit, 0, "by_chance"))} by chance.`,
    `النموذج يتوقع ${percent(at(fit, 0, "hits"))} من الاختيارات صوابًا، مقابل ${percent(at(fit, 0, "by_chance"))} بالصدفة.`,
  );
  const [few, lazy, broken, blank] = ["few_choosers", "same_place_always", "broken_sets", "unanswered_choices"].map((c) => notes(c)[0]);
  if (few) warn(`Only ${few} people answered, so the numbers are not steady.`, `عدد من أجابوا ${ltr(few)} فقط، لذلك الأرقام غير مستقرة.`);
  if (lazy) warn(`People who picked the same place in every question: ${lazy}. They may not have read the options.`, `أشخاص اختاروا نفس المكان في كل الأسئلة، وعددهم ${ltr(lazy)}. ربما لم يقرؤوا الخيارات.`);
  if (broken) say(`Questions left out, because they do not have exactly one chosen option or because something about them is missing: ${broken}.`, `أسئلة تم استبعادها لأنها ليس فيها خيار واحد تم اختياره أو لأن بياناتها ناقصة، وعددها ${ltr(broken)}.`);
  if (blank) say(`Questions left without an answer that names an option: ${blank}.`, `أسئلة تُركت بدون إجابة تذكر أحد الخيارات، وعددها ${ltr(blank)}.`);
  foot(
    "Conditional logit model (McFadden), with errors from the spread between people, because each person answers several questions. Importance is the distance between the best and the worst level of a part, out of the sum for all parts; it depends on the levels that were shown.",
    "نموذج اللوجيت الشرطي (McFadden)، والأخطاء المعيارية من التباين بين الأشخاص، لأن كل شخص يجيب عن عدة أسئلة. والأهمية هي المسافة بين أفضل مستوى وأسوأ مستوى للعنصر، من مجموع المسافات لكل العناصر، وهي تعتمد على المستويات التي عُرضت.",
  );
  foot("The first level of each part is what its other levels are compared with. The model speaks about people on average, not about each one.", "المستوى الأول من كل عنصر هو الذي تُقارن به باقي مستوياته. والنموذج يتحدث عن الناس في المتوسط، وليس عن كل شخص.");
  if (order.length > 1) report.figures.push({
    type: "shares",
    caption: L("How much each part moves the choice. All of them add up to 100%.", "مدى تأثير كل عنصر في الاختيار، ومجموعها كلها 100%."),
    bars: order.map((o) => ({ name: o.name, percent: at(parts, o.i, "importance") ?? 0, text: `${plain("importance", at(parts, o.i, "importance"))}%`, other: false })),
  });
  const rows = groups.flatMap((g) => effects?.rows.flatMap((r, i) => (r.label.names.length === 2 && r.label.names[0] === g.name && at(effects, i, "ci_low") !== null ? [{
    name: L(`${g.name}: ${r.label.names[1]}, against ${g.first}`, `${g.name}: ${r.label.names[1]} مقابل ${g.first}`),
    value: at(effects, i, "ratio") ?? 1, low: at(effects, i, "ci_low"), high: at(effects, i, "ci_high"), text: plain("ratio", at(effects, i, "ratio")), clear: (at(effects, i, "p") ?? 1) < 0.05,
  }] : [])) ?? []);
  if (rows.length > 0) report.figures.push({ type: "forest", caption: L("Above 1: chosen more often than the first level. The lines are 95% intervals.", "أكبر من 1: يُختار أكثر من المستوى الأول. والخطوط هي فترات الثقة 95%."), x: L("Odds ratio", "نسبة الأرجحية (OR)"), none: 1, ratio: true, rows });
}

function describeJoint({ report, say, warn, foot, find, notes, num, plain, pText, quote, list, ltr, L, ar }: Writer) {
  const [paths, through, fit, left, explained, pooled, spread] = ["joint_paths", "joint_through", "joint_fit", "joint_left", "joint_explained", "joint_pooled", "joint_spread"].map(find);
  const comma = ar ? "، " : ", ";
  const pair = (l: ResultLabel) => L(`${quote(l.names[0])} to ${quote(l.names[1])}`, `من ${quote(l.names[0])} إلى ${quote(l.names[1])}`);
  const index = (key: string) => at(fit, rowOf(fit, key), "value");
  const studies = find("joint_studies")?.rows.length ?? 0;
  if (fit) {
    const [cfi, rmsea, srmr] = [index("cfi") ?? 0, index("rmsea") ?? 1, index("srmr") ?? 1];
    const good = [cfi >= FITS.cfi, rmsea <= FITS.rmsea, srmr <= FITS.srmr].filter(Boolean).length;
    const chi = rowOf(fit, "chi_square");
    const numbers = [ltr(`χ²(${plain("df", at(fit, chi, "df"))}) = ${plain("chi2", at(fit, chi, "value"))}`), pText(at(fit, chi, "p") ?? 1), ltr(`CFI = ${plain("cfi", cfi)}`), ltr(`RMSEA = ${plain("rmsea", rmsea)}`), ltr(`SRMR = ${plain("srmr", srmr)}`)].join(comma);
    if (good === 3) say(`The model agrees well with the ${studies} studies taken together (${numbers}).`, `النموذج يتفق جيدًا مع الدراسات مجتمعة، وعددها ${ltr(String(studies))} (${numbers}).`);
    else if (good > 0) say(`The model agrees with the ${studies} studies only in part (${numbers}).`, `النموذج يتفق جزئيًا فقط مع الدراسات، وعددها ${ltr(String(studies))} (${numbers}).`);
    else say(`The model does not agree with the ${studies} studies (${numbers}).`, `النموذج لا يتفق مع الدراسات، وعددها ${ltr(String(studies))} (${numbers}).`);
    const [worst] = left?.rows ?? [];
    if (worst && good < 3) say(
      `It misses most between ${worst.label.names.map(quote).join(" and ")}: the studies give ${num("r", at(left, 0, "seen"))} and the model ${num("r", at(left, 0, "expected"))}. A missing arrow may be there, if theory supports it.`,
      `أكبر ابتعاد بين ${worst.label.names.map(quote).join(" و")}: الدراسات تعطي ${num("r", at(left, 0, "seen"))} والنموذج ${num("r", at(left, 0, "expected"))}. قد يكون هناك سهم ناقص، إذا كانت النظرية تدعمه.`,
    );
  } else if (notes("model_always_fits").length > 0) say("With this many arrows any numbers fit, so whether the model is right cannot be tested here. The arrows themselves can be read.", "مع هذا العدد من الأسهم تتفق أي أرقام مع النموذج، فلا يمكن اختبار صحته هنا. لكن يمكن قراءة الأسهم نفسها.");
  const arrows = paths?.rows.map((r, i) => ({ r, i, clear: (at(paths, i, "p") ?? 1) < 0.05, b: at(paths, i, "beta") ?? 0, low: at(paths, i, "lowest_without"), high: at(paths, i, "highest_without") })) ?? [];
  const clear = arrows.filter((a) => a.clear).map((a) => `${pair(a.r.label)} (${ltr(`β = ${plain("beta", a.b)}`)})`);
  if (clear.length > 0) say(`Clear arrows: ${clear.join(comma)}.`, `الأسهم الواضحة: ${clear.join(comma)}.`);
  const not = arrows.filter((a) => !a.clear).map((a) => pair(a.r.label));
  if (not.length > 0) say(`There is no sufficient evidence for: ${not.join(comma)}.`, `لا توجد أدلة كافية على السهم: ${not.join(comma)}.`);
  const hangs = arrows.filter((a) => a.clear && a.low !== null && a.high !== null && a.low < 0 !== a.high < 0).map((a) => pair(a.r.label));
  if (hangs.length > 0) say(`The direction of these depends on a single study: ${hangs.join(comma)}.`, `اتجاه هذه الأسهم يعتمد على دراسة واحدة: ${hangs.join(comma)}.`);
  const tried = notes("studies_left_out")[0];
  // Without some studies the model cannot be calculated, so nobody knows whether an arrow depends on them.
  if (tried && Number(tried) < studies) say(
    `Leaving out one study at a time worked for ${tried} of the ${studies} studies. Without one of the others, a pair of measures has no correlation left or the model has no solution, so whether an arrow depends on these studies is not known.`,
    `جُرّب حذف كل دراسة وحدها، ونجح ذلك مع ${ltr(tried)} من ${ltr(String(studies))}. وبدون واحدة من الباقي لا يبقى ارتباط لأحد الأزواج أو لا يوجد حل للنموذج، فلا نعرف هل يعتمد أحد الأسهم على هذه الدراسات.`,
  );
  through?.rows.forEach((r, i) => {
    if ((at(through, i, "p") ?? 1) < 0.05) say(
      `${quote(r.label.names[0])} also goes with ${quote(r.label.names[1])} through other measures (${num("indirect", at(through, i, "indirect"))}, ${pText(at(through, i, "p") ?? 1)}).`,
      `يرتبط ${quote(r.label.names[0])} أيضًا مع ${quote(r.label.names[1])} عبر مقاييس أخرى (${num("indirect", at(through, i, "indirect"))}، ${pText(at(through, i, "p") ?? 1)}).`,
    );
  });
  const q = at(spread, 0, "p");
  if (q !== null && q < 0.05) say("The studies differ from each other more than chance explains, so a new study may find something else. The table shows the range for each correlation.", "الدراسات تختلف فيما بينها أكثر مما تفسره الصدفة، فقد تجد دراسة جديدة شيئًا مختلفًا. والجدول يوضح المدى المتوقع لكل ارتباط.");
  const [few, single] = ["few_studies", "one_study_pairs"].map((c) => notes(c)[0]);
  if (few && q !== null && q < 0.05) warn(
    `The studies differ, and there are only ${few} of them. The intervals of the arrows are then somewhat too narrow, and a right model is rejected too often. Be careful with an arrow that is only just clear.`,
    `الدراسات تختلف فيما بينها، وعددها ${ltr(few)} فقط. في هذه الحالة تكون فترات الثقة للأسهم أضيق من اللازم إلى حد ما، ويُرفض النموذج الصحيح أكثر من اللازم. فاحذر من السهم الذي تجاوز حد الدلالة بقليل.`,
  );
  else if (few) warn(`There are only ${few} studies, so how much studies differ is known poorly.`, `عدد الدراسات ${ltr(few)} فقط، لذلك لا نعرف جيدًا مدى اختلاف الدراسات.`);
  if (single) say(`Correlations that come from one study only: ${single}.`, `ارتباطات جاءت من دراسة واحدة فقط، وعددها ${ltr(single)}.`);
  const odd = notes("impossible_table");
  if (odd.length > 0) warn(`The correlations of these studies cannot all come from the same people, so one of them was printed or typed wrong: ${list(odd)}.`, `ارتباطات هذه الدراسات لا يمكن أن تأتي كلها من نفس الأشخاص، فيوجد رقم خطأ في البحث أو في الكتابة: ${list(odd)}.`);
  foot(
    "Two-stage meta-analytic structural equation modelling (Cheung): the tables become one with random effects by maximum likelihood, then the arrows are fitted to it by weighted least squares.",
    "نمذجة المعادلات البنائية للتحليل البعدي على مرحلتين (Cheung): تُجمع الجداول في جدول واحد بنموذج الآثار العشوائية، ثم تُحسب الأسهم منه بطريقة المربعات الصغرى الموزونة.",
  );
  foot("Usual limits: CFI from .95, RMSEA up to .06, SRMR up to .08. An arrow is an assumption of the model; correlations do not show what comes first.", `الحدود المعتادة: ${ltr("CFI")} من ${ltr("0.95")}، و${ltr("RMSEA")} حتى ${ltr("0.06")}، و${ltr("SRMR")} حتى ${ltr("0.08")}. والسهم افتراض في النموذج، فالارتباطات لا تُظهر ما الذي يأتي أولًا.`);
  // Every measure stands in the table of correlations.
  const names = new Map<string, string>();
  for (const r of pooled?.rows ?? []) r.label.key.split("|").forEach((key, i) => names.set(key, r.label.names[i]));
  const keys = [...names.keys()].sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
  report.figures.push({
    type: "structure",
    caption: L("The model on all the studies together. Dashed: not clear.", "النموذج على كل الدراسات معًا. الخط المتقطع: غير واضح."),
    constructs: keys.map((key) => {
      const i = rowOf(explained, key);
      return { name: names.get(key)!, note: i < 0 ? "" : `R² = ${plain("r2", at(explained, i, "r2"))}` };
    }),
    paths: arrows.map((a) => {
      const [from, to] = a.r.label.key.split("|").map((k) => keys.indexOf(k));
      return { from, to, text: plain("beta", a.b), clear: a.clear };
    }),
  });
}
