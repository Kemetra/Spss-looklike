import type { AnalysisKind, DataAnalysisResult, ResultLabel } from "../types/dataAnalysis";
import { keepsEveryone } from "./everyoneCounts";
import { isOrdered } from "./orderedAnswers";

/** What a model takes for granted, what the app looked for, and what it says when the data do not keep to it.
    The limits are in `warn_about_*` of analyze_data.R; how often they are right is counted by scripts/compare_with_r/cautions.R. */

type Pair = readonly [en: string, ar: string];

/** Notes that say that a model does not hold for these data. Nothing is repaired: the person decides. */
export const MODEL_DOUBTS = ["one_person_group", "one_person_holds", "one_person_turns", "one_person_pulls", "uneven_spread", "uneven_arrow", "bent_relation", "bent_arrow", "curve_or_interaction", "end_of_scale", "uneven_by_group", "leaning_small_group", "uneven_pair", "changes_by_place", "arrow_from_weights", "arrow_size_unsure"];

/** Whether a result has a doubt about its model that nothing in it answers. Errors by place allow for lines that differ between places. */
export const isDoubted = ({ notes, tables }: DataAnalysisResult): boolean =>
  notes.some((n) => MODEL_DOUBTS.includes(n.code) && !(n.code === "changes_by_place" && tables.some((t) => t.id === "nested_by_place")));

const LOOKS = {
  spread: ["errors that are larger for some people than for others (Koenker's test, beside HC3 errors)", "أخطاء أكبر عند بعض الأشخاص من غيرهم (اختبار Koenker مع أخطاء HC3)"],
  bends: ["bent relationships (a square of each factor added to the model)", "علاقات منحنية (بإضافة مربع كل عامل إلى النموذج)"],
  person: ["one person who decides a number alone (the model again without whoever weighs most)", "شخص واحد يحسم رقمًا وحده (بإعادة النموذج من دون صاحب أكبر وزن)"],
  weights: ["arrows that rest on the weights of the items alone, or whose size is not dependable (the model again with plain averages, and the alpha of the axes; not for interactions and indirect relationships)", "أسهم تقوم على أوزان الفقرات وحدها، أو لا يُعتمد على حجمها (بإعادة النموذج بمتوسطات بسيطة، وبالنظر إلى معامل ألفا للمحاور، ولا يشمل ذلك التفاعلات والعلاقات غير المباشرة)"],
} satisfies Record<string, Pair>;
/** The three that every model can need. Only PLS-SEM chooses weights. */
type Look = Exclude<keyof typeof LOOKS, "weights">;
/** The same where the rows are months or years and not people. */
const OF_PERIODS: Record<Look, Pair> = {
  spread: ["errors that are larger in some periods than in others", "أخطاء أكبر في بعض الفترات من غيرها"],
  bends: ["bent lines before or after the change", "خطوط منحنية قبل التغير أو بعده"],
  person: ["one period that decides a number alone", "فترة واحدة تحسم رقمًا وحدها"],
};
/** The same for a correlation, which has no result and no model, and says how many people each look needs. */
const OF_PAIRS: Record<Look, Pair> = {
  spread: ["a column that is spread more widely where the other one is far from its middle (Koenker's test, beside HC3 errors; where at least 20 people answered both)", "عمود أوسع انتشارًا عندما يكون الآخر بعيدًا عن وسطه (اختبار Koenker مع أخطاء HC3، حيث أجاب 20 شخصًا على الأقل عن العمودين معًا)"],
  bends: ["bent relationships (with a square of one column; where at least 20 people answered both)", "علاقات منحنية (بإضافة مربع أحد العمودين، حيث أجاب 20 شخصًا على الأقل عن العمودين معًا)"],
  person: ["one person who decides a number alone (the coefficient again without whoever moves it most; where at least 6 people answered both)", "شخص واحد يحسم رقمًا وحده (بإعادة حساب المعامل من دون أكثر من يغيّره، حيث أجاب 6 أشخاص على الأقل عن العمودين معًا)"],
};
const ALL: readonly Look[] = ["spread", "bends", "person"];
/** The ordered way of a covariance model takes this for granted: each answer is a step of an opinion that has the shape of a bell. */
const BEHIND_THE_ANSWERS: Pair = ["opinions behind the answers that do not have the shape of a bell", "آراء وراء الإجابات لا يأخذ توزيعها شكل الجرس"];

/** The errors of such a model take a normal shape for granted, and only people who answered every item can show it. */
const SHAPE_UNSEEN: Pair = ["answers that are not normally distributed together, because too few people answered every item (the errors and the p values take this for granted)", "إجابات لا تتبع معًا التوزيع الطبيعي، لأن عدد من أجابوا عن كل الفقرات قليل (والأخطاء المعيارية وقيم الدلالة تفترض هذا التوزيع)"];
/** What a model that keeps everybody takes for granted, and no data can show. */
const WHY_SKIPPED: Pair = ["whether people skipped an item because of the very answer that is missing", "هل ترك الأشخاص فقرة بسبب الإجابة الناقصة نفسها"];

/** The most items that a covariance model takes, `MAX_SEM_ITEMS` of data_analysis.rs. PLS-SEM takes more. */
export const MOST_SEM_ITEMS = 60;

/** What the app does not look for in each kind of analysis. Saying nothing would look as if the model had passed.
    A new kind has to be sorted here, or the types fail. */
const NEVER: Record<AnalysisKind, readonly Look[]> = {
  // Looked for in R, whose notes say what was done.
  regression: [],
  blocks: [],
  ask: [],
  pair_links: [],
  mediation: [],
  moderation: [],
  logistic: [],
  many_answers: [],
  counts: [],
  // Models without some of the checks. Errors that come from drawn samples or from the people need no even spread.
  theories: ALL,
  cause_map: ALL,
  missing_answers: ALL,
  importance: ALL,
  partial: ALL,
  nested: ALL,
  prediction: ALL,
  trend_change: ALL,
  agreement: ["spread", "person"],
  turning: ["spread", "person"],
  // It has a test of its own for the line over time.
  growth: ["spread", "person"],
  waiting: ["bends", "person"],
  pls: ["bends", "person"],
  sem: ["bends", "person"],
  // Levene's or Box's test stands in their tables. A curve needs a number that is held.
  factorial: ["bends", "person"],
  manova: ["bends", "person"],
  mixed_design: ["person"],
  fairness: ["person"],
  choices: ["person"],
  // Comparisons and correlations of amounts. A correlation looks for all three and notes it; one saved before did not look for both of these.
  correlation: ["spread", "person"],
  compare_groups: ["person"],
  repeated: ["person"],
  outcomes: ["person"],
  weighted: ["person"],
  known_number: ["person"],
  who_missing: ["person"],
  // These describe, count, sort or find axes. Some of their results have more behind them: `never` looks at the tables.
  descriptives: [],
  reliability: [],
  item_table: [],
  method_bias: [],
  association: [],
  profiles: [],
  readers: [],
  answer_signs: [],
  find_factors: [],
  raters: [],
  steadiness: [],
  many_choices: [],
  test_items: [],
  preferences: [],
  answer_map: [],
  clusters: [],
  must_have: [],
  recipes: [],
  // It repeats numbers of other results, each with its own checks.
  joined: [],
  // Numbers of published studies show no person. The page leaves out each study in turn.
  published: [],
  // Pages of checks themselves.
  checkup: [],
  shake: [],
};

/** Tests on ranks and shares: one far value has no more weight there than any other. */
const BY_RANKS = ["group_ranks", "repeated_medians", "known_share"];
/** The agreement of amounts has a test that one person far out can decide, and that takes an even spread for granted. */
const OF_AMOUNTS = ["icc", "twice_icc"];

const never = (result: DataAnalysisResult): readonly Look[] => {
  const has = (...ids: string[]) => result.tables.some((t) => ids.includes(t.id));
  // Correlations of several results at once and between axes, which look for no curve as the analysis of correlations does.
  const looks = has("outcome_relations", "axis_bias") ? ALL
    : has(...OF_AMOUNTS) ? (["spread", "person"] as const)
    // Averages of another column in each profile.
    : has("profile_others") ? (["person"] as const)
    : NEVER[result.analysis];
  // Curves of waiting alone have no factor, and shares of groups have no far value.
  if ((result.analysis === "waiting" && !has("cox_coefficients")) || (result.analysis === "who_missing" && !has("gone_gaps")) || has(...BY_RANKS)) return [];
  if ((result.analysis === "correlation" || result.analysis === "partial") && result.method !== "pearson") return looks.filter((l) => l === "bends");
  // Axes without arrows, and groups without a number that is held, have no relationship that could bend.
  const straight = result.analysis === "factorial" || result.analysis === "manova" ? !has("slopes_check", "manova_slopes") : result.analysis === "sem" && result.structure?.paths.length === 0;
  return looks.filter((l) => !(straight && l === "bends") && !(result.robust && l === "spread"));
};

/** Which checks were made, which could not be, and which do not exist. A result of an older version says nothing. */
export function modelChecks(result: DataAnalysisResult): Pair[] {
  const pairs = result.analysis === "correlation";
  const words = result.analysis === "trend_change" ? OF_PERIODS : pairs ? OF_PAIRS : LOOKS;
  const noted = (code: string) => Object.entries(pairs ? OF_PAIRS : LOOKS).filter(([look]) => result.notes.some((n) => n.code === code && n.detail.key === look)).map(([, said]) => said);
  const en = (looks: readonly Pair[]) => looks.map((l) => l[0]).join("; ");
  const ar = (looks: readonly Pair[]) => looks.map((l) => l[1]).join("؛ ");
  const [looked, could, not] = [noted("looked_at"), [...noted("not_looked_at"), ...(result.notes.some((n) => n.code === "shape_unseen") ? [SHAPE_UNSEEN] : [])], never(result).filter((l) => !result.notes.some((n) => ["looked_at", "not_looked_at"].includes(n.code) && n.detail.key === l))];
  const lacks = [...not.map((l) => words[l].map((t) => t.replace(/ \(.*/, ""))), ...(isOrdered(result) ? [BEHIND_THE_ANSWERS] : []), ...(keepsEveryone(result) ? [WHY_SKIPPED] : [])];
  return [
    ...(looked.length > 0 ? [[
      `Looked for ${pairs ? "between these columns" : "in this model"}, because it can make the result mislead: ${en(looked)}. What was found is said beside the result. No warning is no proof that ${pairs ? "a correlation" : "the model"} suits the data.`,
      `تم البحث ${pairs ? "بين هذه الأعمدة" : "في هذا النموذج"} عما قد يجعل ${pairs ? "النتيجة" : "نتيجته"} مضللة: ${ar(looked)}. وما ظهر من ذلك مذكور مع النتيجة. وعدم وجود تنبيه لا يثبت أن ${pairs ? "الارتباط" : "النموذج"} يناسب البيانات.`,
    ] as const] : []),
    ...(could.length > 0 ? [[
      `Could not be looked for in these data: ${en(could)}. So the result says nothing about it.`,
      `تعذر البحث في هذه البيانات عن: ${ar(could)}. لذلك لا تقول النتيجة شيئًا عن ذلك.`,
    ] as const] : []),
    ...(lacks.length > 0 ? [[
      `This analysis has no check for: ${lacks.map((l) => l[0]).join("; ")}. Look at drawings of your data before you rely on the result.`,
      `لا يوجد في هذا التحليل فحص لما يلي: ${lacks.map((l) => l[1]).join("؛ ")}. انظر إلى رسوم بياناتك قبل الاعتماد على النتيجة.`,
    ] as const] : []),
  ];
}

/** What a doubt is about: a factor, a group of it, an interaction, or an arrow of a mediation (`result|factor`). */
export function doubtAbout({ key, names }: ResultLabel, arrow: string | null): string {
  const parts = key.split("|");
  if (names.length !== parts.length) return names.join(" × ") || key;
  const said: string[] = [];
  parts.forEach((part, i) => {
    // `V2|V2=3` is the third group of V2.
    if (i > 0 && part.startsWith(`${parts[i - 1]}=`)) said[said.length - 1] += `: ${names[i]}`;
    else said.push(names[i]);
  });
  if (!arrow || said.length < 2) return said.join(" × ");
  const [to, ...from] = said;
  return from.join(" × ") + arrow + to;
}

/** What each doubt means for the result, and what can be done. */
export function doubtNotes({ analysis, notes, tables, method, structure }: DataAnalysisResult): Record<string, (x: string) => Pair> {
  const several = (code: string) => notes.filter((n) => n.code === code).length > 1;
  const pairs = analysis === "correlation";
  const who: Pair =
    pairs
      ? ["Look in your file for someone whose answers in two such columns are far from all the others, or do not go together as they do for the others.", "ابحث في ملفك عن شخص إجاباته في عمودين كهذين بعيدة عن كل الآخرين، أو لا تتفق إحداهما مع الأخرى كما عند غيره."]
      : analysis === "regression" || analysis === "ask"
      ? ["“Can it be trusted?” beside the regression shows who it is.", "ويبيّن «هل نثق فيه؟» بجانب الانحدار من هو."]
      : analysis === "blocks"
      ? ["Run a regression with the same factors: “Can it be trusted?” there shows who it is.", "شغّل انحدارًا بالعوامل نفسها، وسيبيّن «هل نثق فيه؟» هناك من هو."]
      : ["Look in your file for someone whose answers in these columns are far from all the others, or whose result does not go with the rest.", "ابحث في ملفك عن شخص إجاباته في هذه الأعمدة بعيدة عن كل الآخرين، أو نتيجته لا تتفق مع بقية إجاباته."];
  const then: Pair = [
    "If it is a mistake, correct it. If it is a real answer, keep it, and report the result with and without this person. Do not leave anyone out because the result looks better that way.",
    "إذا كانت إجابته خطأ فصححها. وإذا كانت حقيقية فأبقِها، واذكر النتيجة به ومن دونه. ولا تستبعد أحدًا لأن النتيجة تبدو أفضل من دونه.",
  ];
  const byRanks = tables.some((t) => t.id === "group_ranks");
  // It is not calculated where everybody in a group gave the same answer.
  const welch = tables.some((t) => t.id === "welch_anova" || (t.id === "t_test" && t.rows.some((r) => r.label.key === "welch")));
  const ratios = ["logistic", "counts", "many_answers"].includes(analysis);
  // Its drawing knows no axes made up of their items and no moderators, and it takes fewer items.
  const amos = structure && !structure.moderations?.length && structure.constructs.every((c) => !c.formative)
    && structure.constructs.flatMap((c) => c.items).length <= MOST_SEM_ITEMS;
  return {
    one_person_group: (x) => several("one_person_group") ? [
      `Each of these has a group with only one person in it: ${x}. Every comparison with such a group rests on the answer of this one person and says nothing about others like them. Join it in your file with a group that it belongs to, or write that nothing can be said about it.`,
      `في كل مما يلي مجموعة ليس فيها إلا شخص واحد: ${x}. وكل مقارنة مع مجموعة كهذه تقوم على إجابة هذا الشخص وحده، ولا تقول شيئًا عن غيره ممن يشبهونه. ادمجها في ملفك مع مجموعة تناسبها، أو اكتب أنه لا يمكن قول شيء عنها.`,
    ] : [
      `A group has only one person in it: ${x}. Every comparison with that group rests on the answer of this one person and says nothing about others like them. Join it in your file with a group that it belongs to, or write that nothing can be said about it.`,
      `توجد مجموعة ليس فيها إلا شخص واحد: ${x}. وكل مقارنة مع هذه المجموعة تقوم على إجابة هذا الشخص وحده، ولا تقول شيئًا عن غيره ممن يشبهونه. ادمجها في ملفك مع مجموعة تناسبها، أو اكتب أنه لا يمكن قول شيء عنها.`,
    ],
    // Also where it takes two: each of them alone is enough.
    one_person_holds: (x) => pairs ? several("one_person_holds") ? [
      `Leaving out one person is enough to lose each of these correlations: ${x}. In one of the two columns all the others gave the same answer. No conclusion can rest on them.`,
      `يكفي استبعاد شخص واحد حتى يضيع كل معامل من معاملات الارتباط هذه: ${x}. ففي أحد العمودين أعطى كل الآخرين الإجابة نفسها. ولا يصح بناء استنتاج عليها.`,
    ] : [
      `Leaving out one person is enough to lose this correlation: ${x}. In one of the two columns all the others gave the same answer. No conclusion can rest on it.`,
      `يكفي استبعاد شخص واحد حتى يضيع معامل الارتباط هذا: ${x}. ففي أحد العمودين أعطى كل الآخرين الإجابة نفسها. ولا يصح بناء استنتاج عليه.`,
    ] : several("one_person_holds") ? [
      `Leaving out one person is enough to lose each of these numbers: ${x}. The answers of the others then allow no such number. No conclusion can rest on them. More people would help, or fewer factors, or small groups joined together.`,
      `يكفي استبعاد شخص واحد حتى يضيع كل رقم من هذه الأرقام: ${x}. فإجابات الآخرين لا تسمح عندئذ بحسابه. ولا يصح بناء استنتاج عليها. وقد يفيد جمع إجابات أكثر، أو تقليل العوامل، أو دمج المجموعات الصغيرة.`,
    ] : [
      `Leaving out one person is enough to lose this number: ${x}. The answers of the others then allow no such number. No conclusion can rest on it. More people would help, or fewer factors, or small groups joined together.`,
      `يكفي استبعاد شخص واحد حتى يضيع هذا الرقم: ${x}. فإجابات الآخرين لا تسمح عندئذ بحسابه. ولا يصح بناء استنتاج عليه. وقد يفيد جمع إجابات أكثر، أو تقليل العوامل، أو دمج المجموعات الصغيرة.`,
    ],
    one_person_turns: (x) => several("one_person_turns") ? [
      `One person alone decides the answer about each of these, and it can be another person each time: ${x}. Without that person the test says something else, so do not take it for the answer of everybody. ${who[0]} ${then[0]}`,
      `شخص واحد وحده يحسم الإجابة عن كل مما يلي، وقد يكون شخصًا مختلفًا في كل مرة: ${x}. ومن دونه يقول الاختبار شيئًا آخر، فلا تعتبرها إجابة الجميع. ${who[1]} ${then[1]}`,
    ] : [
      `One person alone decides the answer about: ${x}. Without this person the test says something else, so do not take it for the answer of everybody. ${who[0]} ${then[0]}`,
      `شخص واحد وحده يحسم الإجابة عن: ${x}. ومن دونه يقول الاختبار شيئًا آخر، فلا تعتبرها إجابة الجميع. ${who[1]} ${then[1]}`,
    ],
    one_person_pulls: (x) => several("one_person_pulls") ? [
      `One person weighs far more than anyone else in each of these numbers, and it can be another person each time: ${x}. Their size would be clearly different without that person. ${who[0]} ${then[0]}`,
      `شخص واحد وزنه أكبر بكثير من أي شخص آخر في كل من هذه الأرقام، وقد يكون شخصًا مختلفًا في كل مرة: ${x}. ومن دونه كان حجمها سيختلف بوضوح. ${who[1]} ${then[1]}`,
    ] : [
      `One person weighs far more than anyone else in the number of: ${x}. Its size would be clearly different without this person. ${who[0]} ${then[0]}`,
      `شخص واحد وزنه أكبر بكثير من أي شخص آخر في رقم: ${x}. ومن دونه كان حجم الرقم سيختلف بوضوح. ${who[1]} ${then[1]}`,
    ],
    uneven_spread: (x) => [
      `The results are not spread alike for everyone, so the usual errors are too small here and the p-values are not safe: ${x}. Run it again with “robust standard errors (HC3)”, which allow for that.`,
      `تشتت النتائج ليس متساويًا عند الجميع، لذلك فالأخطاء المعيارية المعتادة هنا أصغر من اللازم ولا يُعتمد على القيم الاحتمالية: ${x}. أعد التحليل مع «أخطاء معيارية متينة (HC3)»، فهي تراعي ذلك.`,
    ],
    uneven_arrow: (x) => [
      `The results are not spread alike for everyone, so the usual errors are too small here and the p-values are not safe: ${x}. Run it again with “robust standard errors (HC3)”, which allow for that. The intervals of the indirect relationships come from samples of the people themselves, so they need no even spread.`,
      `تشتت النتائج ليس متساويًا عند الجميع، لذلك فالأخطاء المعيارية المعتادة هنا أصغر من اللازم ولا يُعتمد على القيم الاحتمالية: ${x}. أعد التحليل مع «أخطاء معيارية متينة (HC3)»، فهي تراعي ذلك. أما فترات الثقة للعلاقات غير المباشرة فتأتي من عينات من الأشخاص أنفسهم، ولا تحتاج إلى تشتت متساوٍ.`,
    ],
    bent_relation: (x) => ratios ? [
      `The relationship with the result is not the same from low to high values: ${x}. One ratio does not describe it. Compare people with low, middle and high values, for example with this factor divided into groups in your file, and write how it changes.`,
      `العلاقة مع النتيجة ليست واحدة من القيم المنخفضة إلى المرتفعة: ${x}. نسبة واحدة لا تصفها. قارن بين أصحاب القيم المنخفضة والمتوسطة والمرتفعة، مثلًا بتقسيم هذا العامل إلى مجموعات في ملفك، واكتب كيف تتغير.`,
    ] : [
      `The relationship with the result is bent and not a straight line: ${x}. One slope does not describe it. The analysis “Turning point” can show where it changes.`,
      `العلاقة مع النتيجة منحنية وليست خطًا مستقيمًا: ${x}. ميل واحد لا يصفها. ويمكن لتحليل «نقطة التحول» أن يوضح أين تتغير.`,
    ],
    bent_arrow: (x) => several("bent_arrow") ? [
      `These arrows are bent and not straight lines: ${x}. One number does not describe them, nor an indirect relationship that goes through them. The analysis “Turning point” can show where each one changes.`,
      `هذه الأسهم منحنية وليست خطوطًا مستقيمة: ${x}. رقم واحد لا يصفها، ولا يصف علاقة غير مباشرة تمر بها. ويمكن لتحليل «نقطة التحول» أن يوضح أين يتغير كل منها.`,
    ] : [
      `This arrow is bent and not a straight line: ${x}. One number does not describe it, nor an indirect relationship that goes through it. The analysis “Turning point” can show where it changes.`,
      `هذا السهم منحنٍ وليس خطًا مستقيمًا: ${x}. رقم واحد لا يصفه، ولا يصف علاقة غير مباشرة تمر به. ويمكن لتحليل «نقطة التحول» أن يوضح أين يتغير.`,
    ],
    end_of_scale: (x) => several("end_of_scale") ? [
      `These interactions may come only from the end of the scale: ${x}. Many people have the highest or the lowest value of the result. Nobody can go beyond it, so a factor seems to matter less for whoever is near it. When only the order of the results counts, each of these interactions is no longer significant. Do not take them as evidence that one changes the effect of the other.`,
      `قد يكون سبب هذه التفاعلات طرف المقياس وحده: ${x}. فكثير من الأشخاص عند أعلى قيمة للنتيجة أو أدناها. ولا يمكن لأحد أن يتجاوزها، فيبدو أثر العامل أضعف عند من هو قريب منها. وعندما يُحسب ترتيب النتائج فقط لا يعود أي من هذه التفاعلات دالًا. فلا تعتبرها دليلًا على أن أحدهما يغيّر أثر الآخر.`,
    ] : [
      `This interaction may come only from the end of the scale: ${x}. Many people have the highest or the lowest value of the result. Nobody can go beyond it, so a factor seems to matter less for whoever is near it. When only the order of the results counts, the interaction is no longer significant. Do not take it as evidence that one changes the effect of the other.`,
      `قد يكون سبب هذا التفاعل طرف المقياس وحده: ${x}. فكثير من الأشخاص عند أعلى قيمة للنتيجة أو أدناها. ولا يمكن لأحد أن يتجاوزها، فيبدو أثر العامل أضعف عند من هو قريب منها. وعندما يُحسب ترتيب النتائج فقط لا يعود التفاعل دالًا. فلا تعتبره دليلًا على أن أحدهما يغيّر أثر الآخر.`,
    ],
    uneven_by_group: (x) => byRanks ? [
      `The groups differ in size, and the answers of a smaller group are spread more widely: ${x}. The test of ranks can then find a difference too often, also where the middle is the same. Compare the averages as well: Welch's test allows for such a spread.`,
      `أحجام المجموعات مختلفة، وإجابات مجموعة أصغر أوسع انتشارًا: ${x}. وعندها قد يُظهر اختبار الرتب فرقًا أكثر من اللازم، حتى لو كان الوسط واحدًا. قارن المتوسطات أيضًا، فاختبار ولش يراعي هذا الانتشار.`,
    ] : [
      `The groups differ in size, and the answers of a smaller group are spread more widely: ${x}. ${welch ? "Welch's test allows for that, and the usual one does not: it finds a difference too often." : "The usual test does not allow for that: it finds a difference too often."} The size of the difference is measured with one spread for everyone, so its interval is too narrow here.`,
      `أحجام المجموعات مختلفة، وإجابات مجموعة أصغر أوسع انتشارًا: ${x}. ${welch ? "واختبار ولش يراعي ذلك، أما الاختبار المعتاد فلا يراعيه ويُظهر فرقًا أكثر من اللازم." : "والاختبار المعتاد لا يراعي ذلك ويُظهر فرقًا أكثر من اللازم."} وحجم الفرق محسوب بانتشار واحد للجميع، ففترة الثقة له أضيق من اللازم هنا.`,
    ],
    leaning_small_group: (x) => [
      `The answers lean far to one side, and one group is much smaller than another: ${x}. So few people rarely include one of the far answers. Without them their average lies too far to the other side and their spread is too small. Then ${welch ? "even Welch's test" : "the test"} finds a difference too often, and its interval is too narrow. Compare the groups by ranks as well, and say so if the two answers differ.`,
      `الإجابات تميل كثيرًا إلى جهة واحدة، وإحدى المجموعات أصغر بكثير من غيرها: ${x}. وهذا العدد القليل نادرًا ما يضم إجابة من الإجابات البعيدة. ومن دونها يميل متوسطه إلى الجهة الأخرى ويصغر انتشاره عن حقيقته. وعندها يُظهر ${welch ? "حتى اختبار ولش" : "الاختبار"} فرقًا أكثر من اللازم، وتكون فترة الثقة أضيق من اللازم. قارن المجموعات بالرتب أيضًا، واذكر ذلك إذا اختلفت الإجابتان.`,
    ],
    uneven_pair: (x) => analysis === "correlation" && method !== "pearson" ? [
      `One of the two columns is spread more widely where the other one is far from its middle: ${x}. By ranks this does less harm, but the test can still find a relationship too often. Take a p-value just below .05 with care.`,
      `أحد العمودين أوسع انتشارًا عندما يكون الآخر بعيدًا عن وسطه: ${x}. وضرر ذلك أقل عند الحساب بالرتب، لكن الاختبار قد يظل يُظهر ارتباطًا أكثر من اللازم. فلا تطمئن إلى قيمة احتمالية أقل من 0.05 بقليل.`,
    ] : [
      `One of the two columns is spread more widely where the other one is far from its middle: ${x}. The interval is then too narrow, and the usual test can find a relationship that is not there. A regression of one on the other with “robust standard errors (HC3)” allows for that.`,
      `أحد العمودين أوسع انتشارًا عندما يكون الآخر بعيدًا عن وسطه: ${x}. وعندها تكون فترة الثقة أضيق من اللازم، وقد يُظهر الاختبار المعتاد ارتباطًا غير موجود. ويراعي ذلك انحدار أحدهما على الآخر مع «أخطاء معيارية متينة (HC3)».`,
    ],
    changes_by_place: (x) => tables.some((t) => t.id === "nested_by_place") ? several("changes_by_place") ? [
      `These factors do not matter alike in every place: ${x}. The errors by place allow for that. Those of the model do not, and are too small. Each number is still only an average of these places. Look at the relationships in each place, and write how much they differ.`,
      `أثر هذه العوامل ليس واحدًا في كل الأماكن: ${x}. والأخطاء المعيارية حسب المكان تراعي ذلك، أما أخطاء النموذج فلا تراعيه وهي أصغر من اللازم. ويبقى كل رقم متوسط هذه الأماكن فقط. انظر إلى العلاقات في كل مكان على حدة، واكتب كم تختلف.`,
    ] : [
      `This factor does not matter alike in every place: ${x}. The errors by place allow for that. Those of the model do not, and are too small. Its number is still only an average of these places. Look at the relationship in each place, and write how much it differs.`,
      `أثر هذا العامل ليس واحدًا في كل الأماكن: ${x}. والأخطاء المعيارية حسب المكان تراعي ذلك، أما أخطاء النموذج فلا تراعيه وهي أصغر من اللازم. ويبقى رقمه متوسط هذه الأماكن فقط. انظر إلى العلاقة في كل مكان على حدة، واكتب كم تختلف.`,
    ] : several("changes_by_place") ? [
      `These factors do not matter alike in every place: ${x}. The model gives all places the same lines, so the errors of these numbers are too small, and they are called clear too often. Each number is only an average of these places. “Take each place as one piece” in the choices of this analysis gives errors that allow for it. Look at the relationships in each place, and write how much they differ.`,
      `أثر هذه العوامل ليس واحدًا في كل الأماكن: ${x}. والنموذج يعطي كل الأماكن الخطوط نفسها، لذلك فالأخطاء المعيارية لأرقامها أصغر من اللازم، وتظهر دالة أكثر من اللازم. وكل رقم منها متوسط هذه الأماكن فقط. ويعطيك اختيار «اعتبار كل مكان قطعة واحدة» في هذا التحليل أخطاء معيارية تراعي ذلك. انظر إلى العلاقات في كل مكان على حدة، واكتب كم تختلف.`,
    ] : [
      `This factor does not matter alike in every place: ${x}. The model gives all places the same line, so the error of its number is too small, and it is called clear too often. Its number is only an average of these places. “Take each place as one piece” in the choices of this analysis gives errors that allow for it. Look at the relationship in each place, and write how much it differs.`,
      `أثر هذا العامل ليس واحدًا في كل الأماكن: ${x}. والنموذج يعطي كل الأماكن خطًا واحدًا، لذلك فالخطأ المعياري لرقمه أصغر من اللازم، ويظهر دالًا أكثر من اللازم. ورقمه متوسط هذه الأماكن فقط. ويعطيك اختيار «اعتبار كل مكان قطعة واحدة» في هذا التحليل أخطاء معيارية تراعي ذلك. انظر إلى العلاقة في كل مكان على حدة، واكتب كم تختلف.`,
    ],
    arrow_from_weights: (x) => {
      const more = several("arrow_from_weights");
      return [
        `${more ? "These arrows" : "This arrow"} may be only chance: ${x}. PLS-SEM chooses how much each item counts so that the axes go together well, so it finds arrows that are not there too often. When every item of an axis counts the same, ${more ? "none of these arrows is significant any more" : "this arrow is no longer significant"}. Do not build a conclusion on ${more ? "them" : "it"} alone. An item with a low loading can be the reason too.${amos ? " Test the same drawing with “Test the axes as in AMOS (CFA and CB-SEM)” and compare." : ""}`,
        `${more ? "قد تكون هذه الأسهم" : "قد يكون هذا السهم"} صدفة فقط: ${x}. تختار طريقة PLS-SEM وزن كل فقرة بحيث ترتبط المحاور ببعضها جيدًا، لذلك تُظهر أسهمًا غير موجودة أكثر من اللازم. وعندما تتساوى أوزان فقرات كل محور ${more ? "لا يعود أي من هذه الأسهم دالًا" : "لا يعود هذا السهم دالًا"}. فلا تبنِ ${more ? "عليها وحدها" : "عليه وحده"} استنتاجًا. وقد يكون السبب أيضًا فقرة تشبعها منخفض.${amos ? " اختبر الرسم نفسه بتحليل «اختبار المحاور مثل AMOS (التوكيدي CFA والبنائي CB-SEM)» وقارن." : ""}`,
      ];
    },
    arrow_size_unsure: (x) => {
      const more = several("arrow_size_unsure");
      return [
        `The size of ${more ? "these arrows" : "this arrow"} is not dependable: ${x}. The answers to the items hold errors, and PLS-SEM carries them into the axes. By how well the items of these axes agree (alpha), the arrow of a single cause comes out about 30% or more too small in a large sample. Where a result has several causes, the arrow of a weaker one often comes out too large instead, and can be significant although nothing is there. With few people an arrow can be off either way. The ${more ? "intervals do" : "interval does"} not allow for that.${amos ? " “Test the axes as in AMOS (CFA and CB-SEM)” does." : " The better the items of an axis agree, the smaller this error is."}`,
        `حجم ${more ? "هذه الأسهم" : "هذا السهم"} لا يُعتمد عليه: ${x}. ففي إجابات الفقرات أخطاء قياس، وطريقة PLS-SEM تنقلها إلى المحاور. وبحسب اتساق فقرات هذه المحاور (ألفا)، يظهر سهم السبب الوحيد في العينة الكبيرة أصغر من حقيقته بنحو 30% أو أكثر. وإذا كان للنتيجة أكثر من سبب، فكثيرًا ما يظهر سهم السبب الأضعف أكبر من حقيقته، وقد يكون دالًا مع أنه غير موجود. ومع عدد قليل من الأشخاص قد يبتعد السهم عن حقيقته في أي من الاتجاهين. ${more ? "وفترات الثقة" : "وفترة الثقة"} لا تراعي ذلك.${amos ? " ويراعيه تحليل «اختبار المحاور مثل AMOS (التوكيدي CFA والبنائي CB-SEM)»." : " وكلما زاد اتساق فقرات المحور قل هذا الخطأ."}`,
      ];
    },
    curve_or_interaction: (x) => several("curve_or_interaction") ? [
      `These interactions may be only curves: ${x}. In each, the two go together, and when each may bend, the interaction is no longer significant. Do not take them as evidence that one changes the effect of the other.`,
      `قد تكون هذه التفاعلات مجرد علاقات منحنية: ${x}. ففي كل منها يرتبط الاثنان ببعضهما، وعند السماح لكل منهما بالانحناء لا يعود التفاعل دالًا. فلا تعتبرها دليلًا على أن أحدهما يغيّر أثر الآخر.`,
    ] : [
      `This interaction may be only a curve: ${x}. The two go together, and when each may bend, the interaction is no longer significant. Do not take it as evidence that one changes the effect of the other.`,
      `قد يكون هذا التفاعل مجرد علاقة منحنية: ${x}. فهما مرتبطان ببعضهما، وعند السماح لكل منهما بالانحناء لا يعود التفاعل دالًا. فلا تعتبره دليلًا على أن أحدهما يغيّر أثر الآخر.`,
    ],
  };
}
