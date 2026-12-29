import type { DataAnalysisResult, ReportFigure, ResultLabel, ResultTable } from "../types/dataAnalysis";
import { intervalPercent } from "./chosenSettings";
import { byNewRules } from "./engineRules";
import { OTHERS } from "./factorWords";

/** Words and sentences for people inside places, change over time, missing answers and hidden groups. */
type Pair = readonly [en: string, ar: string];

export const FURTHER_TITLES: Record<string, Pair> = {
  nested: ["People inside places", "الأشخاص داخل الأماكن"],
  growth: ["Change over time", "التغير مع الوقت"],
  missing_answers: ["Regression with missing answers", "الانحدار مع الإجابات الناقصة"],
  profiles: ["Hidden groups of people", "أنواع الناس"],
  readers: ["Agreement between two people", "الاتفاق بين شخصين"],
};

export const FURTHER_TABLES: Record<string, Pair> = {
  places: ["People and places", "الأشخاص والأماكن"],
  place_share: ["How much depends on the place (intraclass correlation)", "كم يعتمد على المكان (معامل الارتباط داخل الفئة ICC)"],
  nested_coefficients: ["The factors, allowing for the place (multilevel model)", "العوامل مع مراعاة المكان (النموذج متعدد المستويات)"],
  nested_tests: ["Factors with several groups, as a whole", "العوامل متعددة الفئات ككل"],
  nested_by_place: ["The factors, with errors that take each place as one piece (CR2)", "العوامل بأخطاء معيارية تعتبر كل مكان قطعة واحدة (CR2)"],
  nested_place_tests: ["Factors with several groups, as a whole, with errors by place (CR2)", "العوامل متعددة الفئات ككل، بأخطاء معيارية حسب المكان (CR2)"],
  nested_ordinary: ["With and without allowing for the place", "مع مراعاة المكان ودونها"],
  nested_model: ["What the model accounts for", "ما يفسره النموذج"],
  nested_variance: ["Differences between places and between people (variance)", "الاختلاف بين الأماكن وبين الأشخاص (التباين)"],
  growth_means: ["The average at each time", "المتوسط في كل مرة"],
  growth_coefficients: ["The start and the change (growth model)", "البداية والتغير (نموذج النمو)"],
  growth_tests: ["Reasons with several groups, as a whole", "الأسباب متعددة الفئات ككل"],
  growth_spread: ["How much people differ", "كم يختلف الأشخاص"],
  growth_link: ["Start and change together", "البداية والتغير معًا"],
  growth_line: ["Is a straight line enough?", "هل يكفي خط مستقيم؟"],
  growth_people: ["How many people changed", "كم شخصًا تغيّر"],
  growth_up: ["People who clearly went up, by row of the file", "من ارتفعوا بوضوح، برقم الصف في الملف"],
  growth_down: ["People who clearly went down, by row of the file", "من انخفضوا بوضوح، برقم الصف في الملف"],
  growth_lines: ["The points of the drawing", "نقاط الرسم"],
  missing_columns: ["The gaps in each column", "الناقص في كل عمود"],
  missing_people: ["People with and without gaps", "الأشخاص من حيث اكتمال الإجابات"],
  little: ["Are the gaps completely random? (Little's MCAR test)", "هل النقص عشوائي تمامًا؟ (اختبار ليتل MCAR)"],
  missing_model: ["The model as a whole", "النموذج ككل"],
  missing_coefficients: ["The factors, with everyone (multiple imputation)", "العوامل مع كل الأشخاص (التعويض المتعدد)"],
  missing_left_out: ["The factors, leaving incomplete people out", "العوامل مع استبعاد غير المكتملين"],
  missing_filled: ["Given and filled answers", "الإجابات الموجودة والمقدَّرة"],
  missing_shift: ["Whose results are moved in the question “what if”", "من الذين تُغيَّر نتائجهم في سؤال «ماذا لو»"],
  missing_if: ["The factors, if the missing results were lower or higher", "العوامل لو كانت النتائج الناقصة أقل أو أعلى"],
  missing_tips: ["From where the conclusion would change", "من أين يبدأ الاستنتاج في التغير"],
  profile_fit: ["How well each number of groups fits", "ملاءمة كل عدد من الأنواع"],
  profile_test: ["Against one group fewer (bootstrap test)", "مقارنة بنوع أقل (اختبار إعادة المعاينة)"],
  profile_sizes: ["The size of each group", "حجم كل نوع"],
  profile_answers: ["How each group answered (%)", "كيف أجاب كل نوع (%)"],
  profile_means: ["The averages of each group", "متوسطات كل نوع"],
  profile_z: ["Distance from everyone's average, in standard deviations", "البعد عن متوسط الجميع، بالانحراف المعياري"],
  profile_others: ["Other columns: averages", "أعمدة أخرى: المتوسطات"],
  profile_shares: ["Other columns: percentages", "أعمدة أخرى: النسب المئوية"],
  theme_counts: ["What people mentioned", "ما ذكره الناس"],
  readers: ["How far the two people agree (Cohen's kappa)", "مدى اتفاق الشخصين (كابا كوهين)"],
  readers_counts: ["The first person in rows, the second in columns", "الشخص الأول في الصفوف والثاني في الأعمدة"],
  profile_differences: ["Do the groups differ in the other columns?", "هل تختلف الأنواع في الأعمدة الأخرى؟"],
};

export const FURTHER_WORDS: Record<string, Pair> = {
  places: ["Between places", "بين الأماكن"],
  people: ["Between people of one place", "بين أشخاص المكان الواحد"],
  fewest: ["Fewest in a place", "أقل عدد في مكان"],
  most: ["Most in a place", "أكبر عدد في مكان"],
  icc: ["Share of the place (ICC)", "نصيب المكان (ICC)"],
  design_effect: ["Design effect", "أثر التصميم"],
  b_plain: ["B, place ignored", "B دون مراعاة المكان"],
  se_plain: ["Std. Error, place ignored", "الخطأ المعياري دون مراعاة المكان"],
  p_plain: ["Sig., place ignored", "القيمة الاحتمالية دون مراعاة المكان"],
  b_nested: ["B, place included", "B مع مراعاة المكان"],
  se_nested: ["Std. Error, place included", "الخطأ المعياري مع مراعاة المكان"],
  p_nested: ["Sig., place included", "القيمة الاحتمالية مع مراعاة المكان"],
  r2_factors: ["R², factors only", "معامل التحديد للعوامل وحدها"],
  r2_all: ["R², factors and place", "معامل التحديد للعوامل والمكان"],
  before: ["Without the factors", "دون العوامل"],
  after: ["With the factors", "مع العوامل"],
  time: ["Time", "الوقت"],
  start: ["At the start", "عند البداية"],
  step: ["Change for each unit of time", "التغير لكل وحدة زمن"],
  leftover: ["Around each person's own line", "حول خط كل شخص"],
  start_step: ["Start and change", "البداية مع التغير"],
  line: ["Straight line", "خط مستقيم"],
  up: ["Clearly up", "ارتفع بوضوح"],
  unclear: ["Not clear", "غير واضح"],
  down: ["Clearly down", "انخفض بوضوح"],
  slope: ["Change for each unit of time", "التغير لكل وحدة زمن"],
  everyone: ["Everyone", "الجميع"],
  answered: ["Answered", "أجابوا"],
  gone: ["Missing", "الناقص"],
  gone_percent: ["Missing %", "نسبة الناقص %"],
  complete: ["Complete", "مكتملون"],
  incomplete: ["With a gap", "لديهم نقص"],
  little: ["Little's test", "اختبار ليتل"],
  patterns: ["Patterns of gaps", "أشكال النقص"],
  filled: ["Gaps filled", "بعد تقدير الناقص"],
  left_out: ["Incomplete people left out", "باستبعاد غير المكتملين"],
  lost: ["Information lost %", "المعلومات المفقودة %"],
  mean_seen: ["Average of given answers", "متوسط الإجابات الموجودة"],
  mean_filled: ["Average of filled ones", "متوسط المقدَّرة"],
  shift: ["Missing results moved by", "مقدار تغيير النتائج الناقصة"],
  turn_low: ["Changes when they are lower by", "يتغير إذا كانت أقل بمقدار"],
  turn_low_sd: ["Lower, in SD", "أقل، بالانحراف المعياري"],
  turn_high: ["Changes when they are higher by", "يتغير إذا كانت أعلى بمقدار"],
  turn_high_sd: ["Higher, in SD", "أعلى، بالانحراف المعياري"],
  agreed: ["Agreement %", "نسبة الاتفاق %"],
  kappa: ["Kappa", "كابا"],
  no_theme: ["None of these", "لم يذكر أيًا منها"],
  answers_read: ["Answers read", "الإجابات المقروءة"],
  loglik: ["Log-likelihood", "لوغاريتم الاحتمال"],
  parameters: ["Parameters", "عدد المعالم"],
  aic: ["AIC", "AIC"],
  bic: ["BIC", "BIC"],
  sabic: ["Adjusted BIC", "BIC المعدل"],
  entropy: ["Entropy", "وضوح التقسيم (Entropy)"],
  smallest: ["Smallest group", "أصغر نوع"],
  smallest_percent: ["Smallest group %", "أصغر نوع %"],
  one_fewer: ["One group fewer", "بنوع أقل"],
  samples: ["Samples", "عدد العينات"],
  estimated_percent: ["Estimated %", "النسبة المقدرة %"],
  certainty: ["Average certainty %", "متوسط الثقة في التصنيف %"],
};

export const FURTHER_COUNTS = ["places", "fewest", "most", "up", "unclear", "down", "answered", "gone", "patterns", "parameters", "smallest", "samples", "people"];
export const FURTHER_ONE_DECIMAL = ["lost", "certainty", "agreed"];
export const FURTHER_PROBABILITIES = ["p_plain", "p_nested"];

/** Words that mean something else in one table than in the rest. */
const HEADINGS: Record<string, Pair> = {
  "places|n": ["People", "الأشخاص"],
  "places|places": ["Places", "الأماكن"],
  "places|mean": ["Average in a place", "متوسط العدد في المكان"],
  "growth_lines|x_low": ["From: time", "من: الوقت"],
  "growth_lines|x_high": ["To: time", "إلى: الوقت"],
  "growth_lines|y_low": ["From: average", "من: المتوسط"],
  "growth_lines|y_high": ["To: average", "إلى: المتوسط"],
  "missing_shift|people": ["People whose result is missing", "أشخاص نتيجتهم ناقصة"],
  "missing_shift|sd": ["SD of the given results", "الانحراف المعياري للنتائج الموجودة"],
};
const ROWS: Record<string, Pair> = {
  "places|people": ["All", "الكل"],
  "growth_coefficients|": ["at the start", "عند البداية"],
  time: ["change for each unit of time", "التغير لكل وحدة زمن"],
  within: ["inside the place", "داخل المكان"],
  between: ["between places", "بين الأماكن"],
  mean: ["average", "المتوسط"],
  se: ["standard error", "الخطأ المعياري"],
  "missing_shift|shift": ["The result", "النتيجة"],
  lower_1: ["1 SD lower", "أقل بانحراف معياري واحد"],
  lower_half: ["0.5 SD lower", "أقل بنصف انحراف معياري"],
  as_filled: ["as filled", "كما قُدِّرت"],
  higher_half: ["0.5 SD higher", "أعلى بنصف انحراف معياري"],
  higher_1: ["1 SD higher", "أعلى بانحراف معياري واحد"],
  own: ["only this group", "هذه المجموعة وحدها"],
  ref: ["only the group it is compared with", "المجموعة التي تُقارن بها وحدها"],
};

/** The kind of number in a cell, where the name of its column does not say it. */
export const furtherFormat = (table: string, column: string) =>
  table === "profile_shares" || table === "profile_answers" ? "percent" : table === "growth_lines" && column.startsWith("x_") ? "time" : column;

/** Tables with a row for each person or period. */
export const PERSON_TABLES = ["growth_up", "growth_down", "pulling_people", "signed_people", "disputed_rows", "trend_points"];
/** Those that say something about single people. They go into a file only when the researcher allows it. */
export const isOfPeople = (id: string) => PERSON_TABLES.includes(id) && id !== "trend_points";

const isOurs = (analysis: string) => analysis in FURTHER_TITLES;

/** The name of a column or a row where these analyses need more than the shared words; undefined elsewhere. */
export function furtherLabel(result: DataAnalysisResult, table: string, l: ResultLabel, side: "column" | "row", locale: "ar" | "en"): string | undefined {
  if (!isOurs(result.analysis)) return undefined;
  const L = (pair: Pair) => pair[locale === "ar" ? 1 : 0];
  const group = /^group(s?)(\d+)$/.exec(l.key);
  if (group) return group[1] ? L([`Groups: ${group[2]}`, `عدد الأنواع: ${group[2]}`]) : L([`Group ${group[2]}`, `النوع ${group[2]}`]);
  if (side === "column") return HEADINGS[`${table}|${l.key}`] && L(HEADINGS[`${table}|${l.key}`]);
  if (l.names.length === 0) return ROWS[`${table}|${l.key}`] && L(ROWS[`${table}|${l.key}`]);
  const [name, part] = [l.names[0], l.key.split("|")[1]];
  const more = part ? ROWS[part] : table === "growth_coefficients" ? ROWS["growth_coefficients|"] : undefined;
  // The mark keeps the parts in order when the name is in the other language.
  return more ? `${L(["\u200e", "\u200f"])}${name}: ${L(more)}` : name;
}

export const FURTHER_NOTES: Record<string, (x: string) => Pair> = {
  few_places: (x) => [
    `There are only ${x} places. Use this result as a description: with fewer than 10 places, the numbers about places are not dependable.`,
    `عدد الأماكن ${x} فقط. استخدم النتيجة للوصف: مع أقل من 10 أماكن لا يُعتمد على الأرقام الخاصة بالأماكن.`,
  ],
  some_places: (x) => [`There are ${x} places. Usual guidance asks for 30 or more, so read the numbers about places with care.`, `عدد الأماكن ${x}. الإرشاد المعتاد هو 30 أو أكثر، فاقرأ الأرقام الخاصة بالأماكن بحذر.`],
  few_places_behind: (x) => [
    `Too few places stand behind the errors by place of: ${x}. With fewer than 4 degrees of freedom their p-values and intervals are not dependable. Use them as a description only.`,
    `عدد الأماكن التي تقوم عليها الأخطاء المعيارية حسب المكان قليل جدًا في: ${x}. ومع أقل من 4 درجات حرية لا يُعتمد على قيمها الاحتمالية ولا على فترات الثقة. استخدمها للوصف فقط.`,
  ],
  few_places_whole: (x) => [
    `Too few places stand behind the test by place of all the groups together of: ${x}. It has fewer than 4 degrees of freedom, or cannot be calculated at all, so nothing can be concluded from it.`,
    `عدد الأماكن قليل جدًا لاختبار كل الفئات معًا، بالأخطاء المعيارية حسب المكان، في: ${x}. فدرجات حريته أقل من 4، أو لا يمكن حسابه أصلًا، ولذلك لا يمكن الاستنتاج منه.`,
  ],
  places_alike: () => ["The places are so alike that the model gives the same answers as an ordinary regression.", "الأماكن متشابهة لدرجة أن النموذج يعطي نفس إجابات الانحدار العادي."],
  partly_followed: (x) => [
    `${x} people missed one or more of the times. They are included with the answers they gave, which is fair if the gaps can be explained by those answers.`,
    `عدد من غابوا عن مرة أو أكثر: ${x}. تم الحساب بما أجابوا عنه، وهذا سليم إذا كانت إجاباتهم الموجودة تفسر غيابهم.`,
  ],
  growth_edge: () => [
    "People hardly differ in their start or in their change here, so the numbers about differences between people, and the counts of who went up or down, are rough.",
    "الأشخاص لا يكادون يختلفون هنا في البداية أو في التغير، لذلك فالأرقام الخاصة باختلاف الأشخاص، وعدد من ارتفع أو انخفض، تقريبية.",
  ],
  mostly_missing: (x) => [`More than half of the answers are missing in: ${x}. Filling so many gaps rests mostly on assumptions.`, `أكثر من نصف الإجابات ناقص في: ${x}. تقدير هذا القدر يعتمد في معظمه على الافتراضات.`],
  no_complete_model: () => ["Too few people answered everything, so there is no comparison with leaving people out.", "عدد من أجابوا عن كل شيء قليل جدًا، لذلك لا توجد مقارنة مع طريقة الاستبعاد."],
  profiles_small: (x) => [`Usual guidance asks for about ${x} people to find hidden groups. With fewer, small groups may be missed and the number of groups may change with another sample.`, `الإرشاد المعتاد هو ${x} شخص تقريبًا للبحث عن الأنواع. مع عدد أقل قد لا تظهر الأنواع الصغيرة، وقد يتغير عدد الأنواع مع عينة أخرى.`],
  profiles_unsure: () => ["The best solution was found from only one starting point, so another may exist. Try fewer groups.", "أفضل حل ظهر من نقطة بداية واحدة فقط، فقد يوجد حل آخر. جرّب عددًا أقل من الأنواع."],
  profiles_untested: () => [
    "The test against one group fewer is left out, because it would take too long with a file of this size. The number of groups rests on the BIC.",
    "اختبار المقارنة بنوع أقل غير محسوب، لأنه يستغرق وقتًا طويلًا مع ملف بهذا الحجم. وعدد الأنواع مبني على مؤشر BIC.",
  ],
  profiles_stopped: (x) => [`More than ${x} groups were not tried, because the fit (BIC) had already become worse twice in a row.`, `لم يُجرَّب أكثر من ${x} أنواع، لأن الملاءمة (BIC) ساءت مرتين متتاليتين.`],
  profiles_tiny: () => ["One group holds fewer than 5% of the people. It may be a few unusual people instead of a kind of its own.", "أحد الأنواع فيه أقل من 5% من الأشخاص. قد يكون بضعة أشخاص مختلفين وليس نوعًا قائمًا بذاته."],
  profiles_blurred: () => ["The groups overlap (entropy below 0.60), so do not rely on the group of a single person.", "الأنواع متداخلة (وضوح التقسيم أقل من 0.60)، فلا تعتمد على تصنيف شخص بعينه."],
  one_answer_only: (x) => [`Kappa cannot be calculated for “${x}”, because both people gave every case the same answer.`, `لا يمكن حساب كابا في «${x}»، لأن الشخصين أعطيا كل الحالات نفس الإجابة.`],
  uneven_answers: (x) => [
    `For “${x}”, the two agree on most cases, but kappa is low because almost all cases have the same answer. Report both numbers.`,
    `في «${x}» يتفق الشخصان في معظم الحالات، لكن كابا منخفضة لأن أغلب الحالات لها نفس الإجابة. اذكر الرقمين.`,
  ],
  few_shared_cases: (x) => [`Fewer than ${x} cases were judged by both people, so the numbers are rough. 50 or more is better.`, `الحالات التي حكم عليها الشخصان أقل من ${x}، لذلك فالأرقام تقريبية. الأفضل 50 أو أكثر.`],
  other_unusable: (x) => [`These columns could not be compared between the groups: ${x}.`, `أعمدة تعذرت مقارنتها بين الأنواع: ${x}.`],
};

/** What stands after the title, for results without an outcome: the first and the last of their columns. */
export function furtherAbout(result: DataAnalysisResult, locale: "ar" | "en"): string | undefined {
  const id = { growth: "growth_means", profiles: "profile_means", readers: "readers" }[result.analysis as "growth"];
  const names = result.tables.find((t) => t.id === id)?.rows.map((r) => r.label.names[0]) ?? [];
  const comma = locale === "ar" ? "، " : ", ";
  return names.length > 3 ? `${names[0]} ... ${names[names.length - 1]}` : names.join(comma) || undefined;
}

interface Tools {
  locale: "ar" | "en";
  num: (key: string, v: number | null) => string;
  pText: (p: number) => string;
  ltr: (s: string) => string;
}

/** The usual words for a value of kappa. */
const agreementWord = (kappa: number): Pair =>
  kappa <= 0 ? ["no", "غير موجود"] : kappa <= 0.2 ? ["slight", "طفيفًا"] : kappa <= 0.4 ? ["fair", "مقبولًا"] : kappa <= 0.6 ? ["moderate", "متوسطًا"] : kappa <= 0.8 ? ["substantial", "كبيرًا"] : ["almost perfect", "شبه تام"];

/** How far a group's average must lie from everyone's to be called high or low, in standard deviations. */
const NOTABLE = 0.5;
/** More sentences than this about single factors would bury the others. */
const MOST = 8;

/** Whose filled answers were moved in "what if": everybody's, or those of one side of a comparison of groups. */
const WHOSE: Record<string, Pair> = {
  "": ["the missing results", "النتائج الناقصة"],
  "|own": ["the missing results of this group alone", "النتائج الناقصة لهذه المجموعة وحدها"],
  "|ref": ["the missing results of the group that it is compared with alone", "النتائج الناقصة للمجموعة التي تُقارن بها وحدها"],
};

const cell = (t: ResultTable | undefined, row: number, col: string): number | null => t?.rows[row]?.cells[t.columns.findIndex((c) => c.key === col)] ?? null;

export function describeFurther(result: DataAnalysisResult, { locale, ...tools }: Tools) {
  // Without a mark after it, a number and the next one would swap places in an Arabic sentence.
  const apart = (s: string) => (locale === "ar" ? `${s}\u200f` : s);
  const num = (key: string, v: number | null) => apart(tools.num(key, v));
  const pText = (p: number) => apart(tools.pText(p));
  const ltr = (s: string) => apart(tools.ltr(s));
  const paragraphs: string[] = [];
  const figures: ReportFigure[] = [];
  const footnotes: string[] = [];
  const cautions: string[] = [];
  const nothing = { paragraphs, figures, footnotes, cautions };
  if (result.analysis === "descriptives") {
    const L = (en: string, ar: string) => (locale === "ar" ? ar : en);
    for (const t of result.tables.filter((x) => x.id === "theme_counts")) {
      const top = t.rows.flatMap((r, i) => (r.label.names.length > 0 && (cell(t, i, "n") ?? 0) > 0 ? [{ name: r.label.names[0], n: cell(t, i, "n"), percent: cell(t, i, "percent") }] : [])).slice(0, 3);
      const read = num("n", cell(t, t.rows.findIndex((r) => r.label.key === "answers_read"), "n"));
      const names = top.map((x) => L(`“${x.name}” (${num("n", x.n)}, ${ltr(`${(x.percent ?? 0).toFixed(1)}%`)})`, `«${x.name}» (${num("n", x.n)}، ${ltr(`${(x.percent ?? 0).toFixed(1)}%`)})`));
      if (top.length > 0) paragraphs.push(L(`In ${read} answers read, people mentioned most: ${names.join(", ")}.`, `من ${read} إجابة مقروءة، أكثر ما ذكره الناس: ${names.join("، ")}.`));
      footnotes.push(L("One person can mention several ideas, so the percentages do not add up to 100.", "يمكن للشخص الواحد أن يذكر أكثر من فكرة، لذلك لا يكون مجموع النسب 100."));
    }
    return nothing;
  }
  if (!isOurs(result.analysis)) return nothing;
  const L = (pair: Pair) => pair[locale === "ar" ? 1 : 0];
  const say = (en: string, ar: string) => paragraphs.push(L([en, ar]));
  const warn = (en: string, ar: string) => (say(en, ar), cautions.push(L([en, ar])));
  const foot = (en: string, ar: string) => footnotes.push(L([en, ar]));
  const quote = (n: string) => L([`“${n}”`, `«${n}»`]);
  const list = (names: string[]) => names.map(quote).join(L([", ", "، "]));
  const find = (id: string) => result.tables.find((t) => t.id === id);
  const noted = (code: string) => result.notes.find((n) => n.code === code)?.detail.key ?? "";
  const share = (v: number | null) => ltr(`${(100 * (v ?? 0)).toFixed(1)}%`);
  const percent = (v: number | null) => ltr(`${(v ?? 0).toFixed(1)}%`);
  const outcome = quote(result.outcome ?? "");
  const rowName = (table: string, l: ResultLabel) => furtherLabel(result, table, l, "row", locale) ?? l.names.join(" - ");
  const size = (v: number | null) => num("b", v === null ? null : Math.abs(v));
  /** The groups that the categories of a model are compared with. */
  const references = result.notes.filter((n) => n.code === "reference_group").map((n) => rowName("", n.detail));

  if (result.analysis === "readers") {
    const t = find("readers");
    const rows = t?.rows.map((r, i) => {
      const [n, agreed, kappa, low, high] = ["n", "agreed", "kappa", "ci_low", "ci_high"].map((c) => cell(t, i, c));
      return { name: quote(rowName("", r.label)), n, agreed, kappa, low, high };
    }) ?? [];
    for (const r of rows.slice(0, 12)) {
      const part = (en: string, ar: string) => (r.kappa === null ? "" : L([en, ar]));
      const range = r.low === null ? "" : L([`, 95% interval ${num("kappa", r.low)} to ${num("kappa", r.high)}`, `، وفترة الثقة 95% من ${num("kappa", r.low)} إلى ${num("kappa", r.high)}`]);
      const word = agreementWord(r.kappa ?? 0);
      say(
        `${r.name}: the two agree on ${percent(r.agreed)} of ${num("n", r.n)} cases${part(` (kappa ${num("kappa", r.kappa)}${range}). Beyond chance, this is usually called ${word[0]} agreement`, "")}.`,
        `${r.name}: يتفق الشخصان في ${percent(r.agreed)} من الحالات، وعددها ${num("n", r.n)}${part("", ` (كابا ${num("kappa", r.kappa)}${range}). ويسمى هذا عادة اتفاقًا ${word[1]} بعد استبعاد أثر الصدفة`)}.`,
      );
    }
    const weak = rows.filter((r) => r.kappa !== null && r.kappa < 0.6).map((r) => r.name);
    if (weak.length > 0) {
      say(
        `Discuss the cases where the two differ, above all for: ${weak.join(", ")}. A clearer description of the choices often helps.`,
        `ناقشا الحالات المختلف عليها، وخصوصًا في: ${weak.join("، ")}. غالبًا يساعد توضيح معنى كل اختيار.`,
      );
    }
    foot(
      "Kappa is the agreement beyond what chance would give: 0 is no better than chance and 1 is full agreement (Cohen). Its interval uses the large-sample formula of Fleiss, Cohen and Everitt.",
      "كابا هي الاتفاق الزائد عما تعطيه الصدفة: صفر يعني لا أفضل من الصدفة، و1 يعني اتفاقًا كاملًا (كوهين). وفترة الثقة بمعادلة فليس وكوهين وإيفريت للعينات الكبيرة.",
    );
    foot(
      `The words for kappa are a common convention, not a test: ${ltr("≤ 0.20")} slight, ${ltr("≤ 0.40")} fair, ${ltr("≤ 0.60")} moderate, ${ltr("≤ 0.80")} substantial, above that almost perfect (Landis and Koch).`,
      `أوصاف كابا عُرف شائع، وليست اختبارًا: ${ltr("≤ 0.20")} طفيف، ${ltr("≤ 0.40")} مقبول، ${ltr("≤ 0.60")} متوسط، ${ltr("≤ 0.80")} كبير، وما فوقها شبه تام (Landis & Koch).`,
    );
  }

  if (result.analysis === "nested") {
    const about = find("place_share");
    const [icc, low, high, p] = ["icc", "ci_low", "ci_high", "p"].map((c) => cell(about, 0, c));
    say(
      `${share(icc)} of the differences in ${outcome} lie between the places, and the rest between people of the same place (95% interval ${share(low)} to ${share(high)}).`,
      `${share(icc)} من الاختلاف في ${outcome} يقع بين الأماكن، والباقي بين أشخاص المكان الواحد (فترة الثقة 95% من ${share(low)} إلى ${share(high)}).`,
    );
    if ((p ?? 1) < 0.05) {
      say(
        `People of one place are more alike than people of different places (${pText(p!)}), so an ordinary analysis, which treats them as unrelated, can mislead.`,
        `أشخاص المكان الواحد أكثر تشابهًا من أشخاص أماكن مختلفة (${pText(p!)})، لذلك قد يضلل التحليل العادي، لأنه يعاملهم كأنهم لا علاقة بينهم.`,
      );
    } else {
      say(
        `There is no sufficient evidence that the places differ (${pText(p ?? 1)}). This does not prove that they are the same.`,
        `لا توجد أدلة كافية على اختلاف الأماكن (${pText(p ?? 1)}). وهذا لا يثبت أنها متساوية.`,
      );
    }
    const byPlace = find("nested_by_place");
    const t = byPlace ?? find("nested_coefficients");
    const rows = t?.rows.flatMap((r, i) => (r.label.key === "constant" ? [] : [{ label: r.label, b: cell(t, i, "b") ?? 0, p: cell(t, i, "p") ?? 1 }])) ?? [];
    const clear = rows.filter((r) => r.p < 0.05);
    for (const { label, b, p: sure } of clear.slice(0, MOST)) {
      const [ref, part] = label.key.split("|");
      const category = ref.includes("=");
      const name = quote(rowName("", { ...label, key: ref }));
      const more = b > 0 ? "higher" : "lower";
      const moreAr = b > 0 ? "أعلى" : "أقل";
      if (category && !part) {
        say(`${outcome} is ${more} by ${size(b)} for ${name} than for the group it is compared with, allowing for the place (${pText(sure)}).`, `${outcome} ${moreAr} بمقدار ${size(b)} عند ${name} مقارنة بالفئة المرجعية، مع مراعاة المكان (${pText(sure)}).`);
      } else if (part === "within") {
        say(`Inside a place: a person who is one unit above the average of their place in ${name} has ${outcome} ${more} by ${size(b)} on average (${pText(sure)}).`, `داخل المكان: من يزيد وحدة واحدة عن متوسط مكانه في ${name} يكون عنده ${outcome} ${moreAr} بمقدار ${size(b)} في المتوسط (${pText(sure)}).`);
      } else if (part === "between") {
        say(`Between places: a place whose average in ${name} is one unit higher has an average ${outcome} ${more} by ${size(b)} (${pText(sure)}).`, `بين الأماكن: المكان الذي يزيد متوسطه وحدة واحدة في ${name} يكون متوسط ${outcome} فيه ${moreAr} بمقدار ${size(b)} (${pText(sure)}).`);
      } else {
        say(`Each extra unit of ${name} goes with ${outcome} ${more} by ${size(b)}, allowing for the place and with the other factors alike (${pText(sure)}).`, `كل زيادة بوحدة واحدة في ${name} يقابلها ${outcome} ${moreAr} بمقدار ${size(b)}، مع مراعاة المكان وتساوي باقي العوامل (${pText(sure)}).`);
      }
    }
    if (clear.length > MOST) say(...OTHERS);
    const unsure = rows.filter((r) => r.p >= 0.05).map((r) => rowName("nested_coefficients", r.label));
    if (unsure.length > 0) {
      say(`There is no sufficient evidence of a relationship for: ${list(unsure)}. This does not prove that there is none.`, `لا توجد أدلة كافية على وجود علاقة لـ: ${list(unsure)}. وهذا لا يثبت عدم وجودها.`);
    }
    if (byPlace) {
      const usual = find("nested_coefficients");
      const p = (from: ResultTable | undefined, i: number) => cell(from, i, "p") ?? 1;
      const turned = byPlace.rows.filter((r, i) => r.label.key !== "constant" && p(byPlace, i) < 0.05 !== p(usual, i) < 0.05).map((r) => rowName("nested_by_place", r.label));
      say(
        `This reading rests on errors that take each place as one piece. ${turned.length > 0 ? `With the errors of the model alone, the conclusion would be another one about: ${list(turned)}.` : "The errors of the model alone lead to the same conclusions."}`,
        `تقوم هذه القراءة على أخطاء معيارية تحسب كل مكان قطعة واحدة. ${turned.length > 0 ? `وبأخطاء النموذج وحدها يختلف الاستنتاج عن: ${list(turned)}.` : "وأخطاء النموذج وحدها تؤدي إلى الاستنتاجات نفسها."}`,
      );
    }
    const both = find("nested_ordinary");
    // The other side is the p that the reading above rests on.
    const read = (i: number) => (byPlace ? cell(byPlace, byPlace.rows.findIndex((r) => r.label.key === both!.rows[i].label.key), "p") : cell(both, i, "p_nested"));
    const flipped = both?.rows.filter((_, i) => (cell(both, i, "p_plain") ?? 1) < 0.05 !== (read(i) ?? 1) < 0.05).map((r) => rowName("", r.label)) ?? [];
    if (flipped.length > 0) {
      say(`Ignoring the places would change the conclusion about: ${list(flipped)}.`, `تجاهل الأماكن كان سيغيّر الاستنتاج عن: ${list(flipped)}.`);
    }
    if (rows.length > 0) say("This shows a relationship, not a cause.", "هذه علاقة، وليست دليلًا على السبب.");
    foot(
      "Method: a multilevel (mixed) model with an average of its own for each place, estimated by REML. The degrees of freedom of the factors follow Satterthwaite, and the interval of the share of the place follows the likelihood.",
      "الطريقة: نموذج متعدد المستويات له متوسط خاص بكل مكان، بطريقة REML. درجات الحرية للعوامل بطريقة ساترثويت (Satterthwaite)، وفترة الثقة لنصيب المكان من دالة الاحتمال.",
    );
    foot(
      "Sig. of the share of the place is half of the usual chi-square value, because a variance cannot be below zero.",
      "القيمة الاحتمالية لنصيب المكان هي نصف قيمة مربع كاي المعتادة، لأن التباين لا يقل عن الصفر.",
    );
    if (byPlace) {
      foot(
        "Errors by place: the CR2 correction of Bell and McCaffrey with the degrees of freedom of Satterthwaite (Pustejovsky and Tipton). They hold as well where a factor matters more in some places than in others. The coefficients are those of the model.",
        "الأخطاء المعيارية حسب المكان: تصحيح CR2 بطريقة بيل وماكافري (Bell & McCaffrey) ودرجات حرية ساترثويت (Pustejovsky & Tipton). وتصلح أيضًا عندما يختلف أثر أحد العوامل من مكان إلى آخر. والمعاملات هي معاملات النموذج نفسها.",
      );
    }
    if (find("nested_model")) foot("R² here is the marginal and the conditional R² of Nakagawa and Schielzeth.", "معامل التحديد هنا هو الهامشي والمشروط بطريقة ناكاجاوا وشيلزيث (Nakagawa & Schielzeth).");
  }

  if (result.analysis === "growth") {
    const t = find("growth_coefficients");
    const at = (key: string, col: string) => cell(t, t?.rows.findIndex((r) => r.label.key === key) ?? -1, col);
    const [b, p] = [at("step", "b") ?? 0, at("step", "p") ?? 1];
    const range = `${num("b", at("step", "ci_low"))}${L([" to ", " إلى "])}${num("b", at("step", "ci_high"))}`;
    const who = references.length > 0 ? L([`For ${list(references)}, on average: `, `عند ${list(references)} في المتوسط: `]) : L(["On average: ", "في المتوسط: "]);
    if (p < 0.05) {
      say(`${who}the measure goes ${b > 0 ? "up" : "down"} by ${size(b)} with each unit of time (95% interval ${range}, ${pText(p)}).`, `${who}${b > 0 ? "يزيد" : "ينقص"} المقياس بمقدار ${size(b)} مع كل وحدة زمن (فترة الثقة 95% من ${range}، ${pText(p)}).`);
    } else {
      say(`${who}there is no sufficient evidence of a change (${pText(p)}). This does not prove that there is none.`, `${who}لا توجد أدلة كافية على وجود تغير (${pText(p)}). وهذا لا يثبت عدم وجوده.`);
    }
    const people = find("growth_people");
    const [n, up, unclear, down] = ["n", "up", "unclear", "down"].map((c) => num("n", cell(people, 0, c)));
    say(
      `Of ${n} people, ${up} clearly went up, ${down} clearly went down, and for ${unclear} the change is not clear.`,
      `من ${n} شخصًا: ارتفع ${up} بوضوح، وانخفض ${down} بوضوح، والتغير غير واضح عند ${unclear}.`,
    );
    const reasons = t?.rows.flatMap((r, i) => (r.label.key.endsWith("|time") ? [{ label: { ...r.label, key: r.label.key.split("|")[0] }, b: cell(t, i, "b") ?? 0, p: cell(t, i, "p") ?? 1 }] : [])) ?? [];
    const clear = reasons.filter((x) => x.p < 0.05);
    for (const r of clear.slice(0, MOST)) {
      const name = quote(rowName("", r.label));
      if (r.label.key.includes("=")) {
        say(`For ${name}, the change with each unit of time is ${r.b > 0 ? "higher" : "lower"} by ${size(r.b)} than for the group it is compared with (${pText(r.p)}).`, `عند ${name}، التغير مع كل وحدة زمن ${r.b > 0 ? "أعلى" : "أقل"} بمقدار ${size(r.b)} مقارنة بالفئة المرجعية (${pText(r.p)}).`);
      } else {
        say(`Each extra unit of ${name} goes with a change that is ${r.b > 0 ? "higher" : "lower"} by ${size(r.b)} for each unit of time (${pText(r.p)}).`, `كل زيادة بوحدة واحدة في ${name} يقابلها تغير ${r.b > 0 ? "أعلى" : "أقل"} بمقدار ${size(r.b)} لكل وحدة زمن (${pText(r.p)}).`);
      }
    }
    if (clear.length > MOST) say(...OTHERS);
    const unsure = reasons.filter((r) => r.p >= 0.05).map((r) => rowName("", r.label));
    if (unsure.length > 0) say(`There is no sufficient evidence that the change differs with: ${list(unsure)}.`, `لا توجد أدلة كافية على أن التغير يختلف حسب: ${list(unsure)}.`);
    const spread = find("growth_spread");
    const differ = cell(spread, spread?.rows.findIndex((r) => r.label.key === "step") ?? -1, "p");
    if (differ !== null) {
      const rest = reasons.length > 0;
      if (differ < 0.05) say(`People differ in how much they change${rest ? ", even after these reasons" : ""} (${pText(differ)}).`, `الأشخاص يختلفون في مقدار التغير${rest ? "، حتى بعد هذه الأسباب" : ""} (${pText(differ)}).`);
      else say(`There is no sufficient evidence that people differ in how much they change${rest ? " beyond these reasons" : ""} (${pText(differ)}), so read the counts of people as a description.`, `لا توجد أدلة كافية على أن الأشخاص يختلفون في مقدار التغير${rest ? " بعد هذه الأسباب" : ""} (${pText(differ)})، فاقرأ أعداد الأشخاص كوصف فقط.`);
    }
    const bend = cell(find("growth_line"), 0, "p");
    if (bend !== null && bend < 0.05) {
      say(`A straight line does not describe the averages well (${pText(bend)}): the change was not the same at all times. Read the averages at each time as well.`, `الخط المستقيم لا يصف المتوسطات جيدًا (${pText(bend)}): التغير لم يكن واحدًا في كل الأوقات. اقرأ متوسطات كل مرة أيضًا.`);
    }
    if (reasons.length > 0) say("These reasons go with the change. They are not proof of its cause.", "هذه الأسباب مرتبطة بالتغير، وليست دليلًا على أنها سببه.");
    const lines = find("growth_lines");
    if (lines && lines.rows.length <= 4) {
      figures.push({
        type: "lines",
        caption: L(["The average line of the model.", "الخط المتوسط حسب النموذج."]),
        x: L(FURTHER_WORDS.time),
        y: L(["Expected average", "المتوسط المتوقع"]),
        ordered: false,
        lines: lines.rows.map((r, i) => ({
          name: r.label.key === "everyone" ? L(FURTHER_WORDS.everyone) : rowName("", r.label),
          from: [cell(lines, i, "x_low") ?? 0, cell(lines, i, "y_low") ?? 0],
          to: [cell(lines, i, "x_high") ?? 0, cell(lines, i, "y_high") ?? 0],
        })),
      });
    }
    foot(
      "Method: a mixed (growth) model by REML, in which each person has a start and a change of their own. Degrees of freedom follow Satterthwaite.",
      "الطريقة: نموذج نمو مختلط بطريقة REML، ولكل شخص فيه بداية وتغير خاصان به. درجات الحرية بطريقة ساترثويت (Satterthwaite).",
    );
    const wrong = { 90: ["ten", "عشرة"], 99: ["a hundred", "مئة"] }[intervalPercent(result)] ?? ["twenty", "عشرين"];
    foot(
      `A person clearly went up or down when the 95% interval of their own change does not include zero. That change leans towards the average of similar people, and about one person in ${wrong[0]} may be placed wrongly by chance.`,
      `يُعد الشخص مرتفعًا أو منخفضًا بوضوح إذا كانت فترة الثقة 95% لتغيره لا تشمل الصفر. وتغير كل شخص مقدَّر بالاستعانة بمتوسط من يشبهونه، وقد يُصنَّف نحو شخص من كل ${wrong[1]} خطأً بالصدفة.`,
    );
    if (byNewRules(result)) foot("The start is the first measurement.", "البداية هي القياس الأول.");
    else foot("The start is time 0.", "البداية هي الوقت 0.");
    const middle = result.notes.filter((x) => x.code === "centred").map((x) => x.detail.names[0]);
    if (middle.length > 0) foot(`The start and the change are for people at the average of: ${list(middle)}.`, `البداية والتغير محسوبان لمن هم عند متوسط: ${list(middle)}.`);
  }

  /** What each conclusion would be if the people without a result had answered lower or higher than the filled in answers. */
  function describeWhatIf() {
    if (result.notes.some((n) => n.code === "result_complete")) {
      foot("Nobody left the result empty, so there is no question of what it would be if they had answered differently. The gaps are in the factors.", "لم يترك أحد النتيجة فارغة، لذلك لا يوجد هنا سؤال «ماذا لو أجابوا بشكل مختلف». النقص في العوامل.");
      return;
    }
    const [moved, tips, given] = ["missing_shift", "missing_tips", "missing_coefficients"].map(find);
    if (!moved || !tips) return;
    say(
      `What if they had answered differently? ${num("people", cell(moved, 0, "people"))} people left ${outcome} empty. The filled answers suppose that they would have answered like people with the same other answers. So the results were moved, for all of them alike, up to 2 standard deviations lower and higher.`,
      `ماذا لو كانوا سيجيبون بشكل مختلف؟ عدد من تركوا ${outcome} فارغًا ${num("people", cell(moved, 0, "people"))}. والإجابات المقدَّرة تفترض أن من ترك النتيجة فارغة كان سيجيب مثل شخص له نفس باقي الإجابات. لذلك تم تغيير نتائجهم جميعًا بنفس المقدار، إلى أقل أو أعلى حتى انحرافين معياريين.`,
    );
    const turning = tips.rows.flatMap((r) => {
      if (r.label.key.includes("|")) return [];
      /** The smallest movement to one side that changes the conclusion: for everyone, for this group alone, or for the one that it is compared with. */
      const ways = Object.entries(WHOSE).flatMap(([side, whose]) => {
        const row = tips.rows.findIndex((x) => x.label.key === `${r.label.key}${side}`);
        return (["low", "high"] as const).flatMap((way) => {
          const [by, sd] = [cell(tips, row, `turn_${way}`), cell(tips, row, `turn_${way}_sd`)];
          return by === null || sd === null ? [] : [{ by, sd, lower: way === "low", whose }];
        });
      });
      const first = ways.sort((a, b) => Math.abs(a.sd) - Math.abs(b.sd))[0];
      const p = cell(given, given?.rows.findIndex((x) => x.label.key === r.label.key) ?? -1, "p") ?? 1;
      return [{ name: rowName("", r.label), first, clear: p < 0.05 }];
    });
    const [change, stay] = [turning.filter((x) => x.first), turning.filter((x) => !x.first)];
    for (const { name, first, clear } of change.slice(0, MOST)) {
      const amount = `${size(first.by)} (${ltr(`${Math.abs(first.sd).toFixed(2)} SD`)})`;
      say(
        `${quote(name)}: the conclusion is “${clear ? "clear" : "not clear"}” now, and would change if ${first.whose[0]} were ${first.lower ? "lower" : "higher"} than the filled ones by about ${amount}.`,
        `${quote(name)}: الاستنتاج الآن «${clear ? "واضح" : "غير واضح"}»، ويتغير لو كانت ${first.whose[1]} ${first.lower ? "أقل" : "أعلى"} من المقدَّرة بنحو ${amount}.`,
      );
    }
    if (change.length > MOST) say(...OTHERS);
    if (stay.length > 0) say(`Within these limits the conclusion stays the same for: ${list(stay.map((x) => x.name))}.`, `وفي هذه الحدود يبقى الاستنتاج كما هو في: ${list(stay.map((x) => x.name))}.`);
    if (change.length > 0) {
      warn(
        "Whether the missing people really differ that much cannot be judged from the file. Say in your thesis why such a difference is likely or not.",
        "لا يمكن الحكم من الملف هل يختلف الغائبون فعلًا بهذا القدر. اكتب في رسالتك لماذا يكون هذا الاختلاف متوقعًا أو غير متوقع.",
      );
    } else {
      warn(
        "How much the missing people really differ cannot be judged from the file. Say in your thesis why a difference beyond these limits is likely or not.",
        "لا يمكن الحكم من الملف كم يختلف الغائبون فعلًا. اكتب في رسالتك لماذا يكون الاختلاف الأكبر من هذه الحدود متوقعًا أو غير متوقع.",
      );
    }
    if (tips.rows.some((x) => x.label.key.endsWith("|own"))) {
      foot(
        "For a group, the missing results of this group alone, and of the group that it is compared with alone, were moved too.",
        "وفي حالة المجموعات تم أيضًا تغيير النتائج الناقصة لهذه المجموعة وحدها، وللمجموعة التي تُقارن بها وحدها.",
      );
    }
    foot(
      "The question “what if” moves the filled results by a fixed amount and combines the copies again (delta adjustment; van Buuren, 2018). Factors with gaps stay as they were filled.",
      `سؤال «ماذا لو» يغيّر النتائج المقدَّرة بمقدار ثابت ثم يجمع النسخ من جديد (${ltr("Delta adjustment; van Buuren, 2018")}). أما العوامل الناقصة فتبقى كما قُدِّرت.`,
    );
  }

  if (result.analysis === "missing_answers") {
    const people = find("missing_people");
    const place = people?.rows.findIndex((r) => r.label.key === "incomplete") ?? -1;
    const [gaps, part] = [cell(people, place, "n"), cell(people, place, "percent")];
    say(
      `${num("n", gaps)} people (${percent(part)}) have at least one gap. An ordinary analysis would leave them out. Here everyone counts: each gap was filled ${noted("copies")} times with likely answers, and the results were combined.`,
      `عدد من لديهم إجابة ناقصة على الأقل: ${num("n", gaps)} (${percent(part)}). التحليل العادي يستبعدهم. هنا تم حساب الجميع: قُدِّر كل ناقص ${ltr(noted("copies"))} مرة بإجابات محتملة، ثم جُمعت النتائج.`,
    );
    const t = find("missing_coefficients");
    const plain = find("missing_left_out");
    const model = find("missing_model");
    const [r2, sure] = ["r2", "p"].map((c) => cell(model, 0, c));
    if (r2 !== null && sure !== null) {
      if (sure < 0.05) say(`Together the factors go with ${share(r2)} of the differences in ${outcome} (${pText(sure)}).`, `تفسر العوامل معًا ${share(r2)} من التباين في ${outcome} (${pText(sure)}).`);
      else say(`There is no sufficient evidence that the factors together go with ${outcome} (${pText(sure)}).`, `لا توجد أدلة كافية على ارتباط العوامل معًا بـ${outcome} (${pText(sure)}).`);
    }
    const rows = t?.rows.flatMap((r, i) => (r.label.key === "constant" ? [] : [{ name: rowName("", r.label), key: r.label.key, b: cell(t, i, "b") ?? 0, p: cell(t, i, "p") ?? 1 }])) ?? [];
    const clear = rows.filter((x) => x.p < 0.05);
    for (const r of clear.slice(0, MOST)) {
      if (r.key.includes("=")) say(`${outcome} is ${r.b > 0 ? "higher" : "lower"} by ${size(r.b)} for ${quote(r.name)} than for the group it is compared with (${pText(r.p)}).`, `${outcome} ${r.b > 0 ? "أعلى" : "أقل"} بمقدار ${size(r.b)} عند ${quote(r.name)} مقارنة بالفئة المرجعية (${pText(r.p)}).`);
      else say(`Each extra unit of ${quote(r.name)} goes with ${outcome} ${r.b > 0 ? "higher" : "lower"} by ${size(r.b)}, with the other factors alike (${pText(r.p)}).`, `كل زيادة بوحدة واحدة في ${quote(r.name)} يقابلها ${outcome} ${r.b > 0 ? "أعلى" : "أقل"} بمقدار ${size(r.b)}، مع تساوي باقي العوامل (${pText(r.p)}).`);
    }
    if (clear.length > MOST) say(...OTHERS);
    const unsure = rows.filter((r) => r.p >= 0.05).map((r) => r.name);
    if (unsure.length > 0) say(`There is no sufficient evidence of a relationship for: ${list(unsure)}. This does not prove that there is none.`, `لا توجد أدلة كافية على وجود علاقة لـ: ${list(unsure)}. وهذا لا يثبت عدم وجودها.`);
    if (plain) {
      const flipped = rows.filter((r) => (cell(plain, plain.rows.findIndex((x) => x.label.key === r.key), "p") ?? 1) < 0.05 !== r.p < 0.05).map((r) => r.name);
      if (flipped.length > 0) say(`Leaving incomplete people out would change the conclusion about: ${list(flipped)}. Report both.`, `استبعاد غير المكتملين كان سيغيّر الاستنتاج عن: ${list(flipped)}. اذكر النتيجتين.`);
      else say("Leaving incomplete people out leads to the same conclusions.", "استبعاد غير المكتملين يؤدي إلى نفس الاستنتاجات.");
    }
    const little = cell(find("little"), 0, "p");
    if (little !== null) {
      if (little < 0.05) say(`The gaps are not completely random (${pText(little)}): people with gaps differ from the rest in their other answers.`, `النقص ليس عشوائيًا تمامًا (${pText(little)}): أصحاب الإجابات الناقصة يختلفون عن الباقين في إجاباتهم الأخرى.`);
      else say(`There is no sufficient evidence that the gaps are other than random (${pText(little)}). This does not prove that they are random.`, `لا توجد أدلة كافية على أن النقص غير عشوائي (${pText(little)}). وهذا لا يثبت أنه عشوائي.`);
    }
    describeWhatIf();
    say(
      "This is right only if the columns you chose can explain who left a gap. If people hid an answer because of the answer itself, no method can tell from the file.",
      "هذا سليم فقط إذا كانت الأعمدة التي اخترتها تفسر من ترك الإجابة. أما إذا أخفى الناس إجابة بسبب الإجابة نفسها، فلا تكشف ذلك أي طريقة من الملف.",
    );
    foot("The filled answers are used only in this calculation. Your data did not change.", "الإجابات المقدَّرة مستخدمة في هذا الحساب فقط. بياناتك لم تتغير.");
    foot(
      `Method: multiple imputation by chained equations, ${noted("copies")} copies, seed ${noted("impute_seed")}, so the same file gives the same numbers. Amounts are filled from a linear regression with chance added, so a filled value can fall between or outside the usual answers. The results are combined with Rubin's rules, with the degrees of freedom of Barnard and Rubin.`,
      `الطريقة: التعويض المتعدد بالمعادلات المتسلسلة، بعدد ${ltr(noted("copies"))} نسخة وبداية ثابتة ${ltr(noted("impute_seed"))}، فنفس الملف يعطي نفس الأرقام. المقادير تُقدَّر من انحدار خطي مع إضافة عنصر الصدفة، فقد تقع القيمة المقدَّرة بين الإجابات المعتادة أو خارجها. وجُمعت النتائج بقواعد روبين ودرجات حرية بارنارد وروبين.`,
    );
  }

  if (result.analysis === "profiles") {
    const sizes = find("profile_sizes");
    const lowest = Number(noted("lowest_bic"));
    const k = sizes?.rows.length ?? 1;
    if (!sizes) {
      say(
        "One group describes these answers best (lowest BIC), so there is no sufficient evidence of hidden groups. Differences between people look gradual here.",
        "مجموعة واحدة هي أفضل وصف لهذه الإجابات (أقل BIC)، فلا توجد أدلة كافية على وجود أنواع. الفروق بين الأشخاص هنا تبدو متدرجة.",
      );
    } else {
      const [kinds, chosen] = k === 2 ? ["نوعان", "نوعين"] : [`${k} أنواع`, `${k} أنواع`];
      if (result.further?.count == null) say(`${k} groups fit these answers best (lowest BIC).`, `العدد الأنسب لهذه الإجابات هو ${kinds} (أقل BIC).`);
      else if (lowest !== k) say(`You chose ${k} groups. The best fit has ${lowest} (lowest BIC), so explain your choice.`, `اخترت ${chosen}. العدد الأنسب للبيانات هو ${lowest} (أقل BIC)، فوضّح سبب اختيارك.`);
      else say(`You chose ${k} groups, which is also the best fit (lowest BIC).`, `اخترت ${chosen}، وهو أيضًا العدد الأنسب للبيانات (أقل BIC).`);
      const test = cell(find("profile_test"), 0, "p");
      if (test !== null && test >= 0.05) say(`There is no sufficient evidence that ${k} groups are better than ${k - 1} (${pText(test)}).`, `لا توجد أدلة كافية على أن ${k} أفضل من ${k - 1} (${pText(test)}).`);
      if (test !== null && test < 0.05) say(`${k} groups describe the answers better than ${k - 1} (${pText(test)}).`, `التقسيم إلى ${chosen} يصف الإجابات أفضل من ${k === 2 ? "مجموعة واحدة" : `التقسيم إلى ${k - 1}`} (${pText(test)}).`);
      const z = find("profile_z");
      sizes.rows.forEach((r, i) => {
        const far = z?.rows.map((x, j) => ({ name: x.label.names[0], z: cell(z, j, r.label.key) ?? 0 })) ?? [];
        const [high, low] = [far.filter((x) => x.z >= NOTABLE), far.filter((x) => x.z <= -NOTABLE)].map((x) => list(x.map((y) => y.name)));
        const en = [high && `high in ${high}`, low && `low in ${low}`].filter(Boolean).join("; ") || "close to everyone's average in all columns";
        const ar = [high && `مرتفع في ${high}`, low && `منخفض في ${low}`].filter(Boolean).join("؛ ") || "قريب من متوسط الجميع في كل الأعمدة";
        const head = rowName("profile_sizes", r.label);
        say(`${head} (${num("n", cell(sizes, i, "n"))} people, ${percent(cell(sizes, i, "percent"))}): ${en}.`, `${head} (${num("n", cell(sizes, i, "n"))} شخصًا، ${percent(cell(sizes, i, "percent"))}): ${ar}.`);
      });
      const tests = find("profile_differences");
      const col = tests?.columns.some((c) => c.key === "p_holm") ? "p_holm" : "p";
      const [differ, same] = [true, false].map((want) => tests?.rows.filter((_, i) => (cell(tests, i, col) ?? 1) < 0.05 === want).map((r) => rowName("", r.label)) ?? []);
      if (differ.length > 0) say(`The groups also differ in: ${list(differ)}.`, `الأنواع تختلف أيضًا في: ${list(differ)}.`);
      if (same.length > 0) say(`There is no sufficient evidence that the groups differ in: ${list(same)}.`, `لا توجد أدلة كافية على اختلاف الأنواع في: ${list(same)}.`);
      // The correction for people in the wrong group subtracts, and can subtract more than there is.
      const beyond = find("profile_shares")?.rows.filter((r) => r.cells.some((v) => v !== null && (v < 0 || v > 100))).map((r) => quote(rowName("profile_shares", r.label))) ?? [];
      if (beyond.length > 0) {
        warn(
          `Percentages below 0 or above 100 came out for: ${beyond.join(", ")}. That cannot be, so these percentages have no meaning. The groups are too small or overlap too much for the correction that the comparison of the other columns needs.`,
          `خرجت نسب أقل من 0 أو أكبر من 100 في: ${beyond.join("، ")}. وهذا غير ممكن، فهذه النسب بلا معنى. فالمجموعات أصغر أو أكثر تداخلًا مما يحتاجه التصحيح المستخدم في مقارنة الأعمدة الأخرى.`,
        );
      }
      if (z && k <= 4 && z.rows.length >= 2 && z.rows.length <= 12) {
        figures.push({
          type: "profiles",
          caption: L(["The distance of each group from everyone's average, which is the zero line.", "بُعد كل نوع عن متوسط الجميع، وهو خط الصفر."]),
          y: L(["Standard deviations", "انحرافات معيارية"]),
          columns: z.rows.map((r) => r.label.names[0]),
          lines: z.columns.map((c, i) => ({ name: rowName("", c), values: z.rows.map((r) => r.cells[i] ?? 0) })),
        });
      }
    }
    say(
      "The groups are a summary of these answers, and not proof that such kinds of people exist. Their names are yours to give.",
      "الأنواع تلخيص لهذه الإجابات، وليست دليلًا على وجود هذه الأنواع من الناس فعلًا. وتسميتها قرارك أنت.",
    );
    foot(
      "Method: latent profile analysis, a normal mixture in which columns are unrelated inside a group and have the same spread in every group. High and low mean at least half a standard deviation from everyone's average, which is a convention.",
      "الطريقة: تحليل البروفايل الكامن (Latent profile analysis)، ويفترض أن الأعمدة غير مرتبطة داخل النوع الواحد وأن تشتتها واحد في كل الأنواع. مرتفع ومنخفض تعني نصف انحراف معياري على الأقل عن متوسط الجميع، وهو حد متعارف عليه.",
    );
    const counted = result.notes.filter((n) => n.code === "answers_counted").map((n) => n.detail.names[0]);
    if (counted.length > 0) {
      foot(
        `Columns with 7 different answers or fewer enter by the share of each answer in a group, as in latent class analysis, and not by a curve: ${list(counted)}.`,
        `الأعمدة التي فيها 7 إجابات مختلفة أو أقل تدخل بنسبة كل إجابة داخل النوع، كما في تحليل الفئات الكامنة (Latent class analysis)، وليس بمنحنى: ${list(counted)}.`,
      );
    }
    const samples = cell(find("profile_test"), 0, "samples");
    if (samples !== null) foot(`Against one group fewer: a parametric bootstrap with ${samples} samples, seed ${noted("profile_seed")}.`, `المقارنة بنوع أقل: إعادة معاينة بعدد ${ltr(String(samples))} عينة وبداية ثابتة ${ltr(noted("profile_seed"))}.`);
    if (find("profile_differences")) {
      foot(
        "The other columns are compared with the BCH method, which allows for people who may be placed in the wrong group. They do not shape the groups.",
        "الأعمدة الأخرى تُقارن بطريقة BCH، وهي تراعي احتمال وضع بعض الأشخاص في نوع غير نوعهم. ولا تدخل هذه الأعمدة في تكوين الأنواع.",
      );
    }
  }
  return nothing;
}
