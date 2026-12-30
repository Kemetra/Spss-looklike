import type { ChapterWords } from "../i18n/chapter";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { isLimited, limitsOf } from "./chapterCautions";
import { DECIDED, type Decision, type Linked } from "./chapter";
import { smallness } from "./effectWords";
import type { Finding } from "./findings";
import { all, bothOf, columnsIn, exactly, leavesOpen, ofCurves, sameSet, severalNumbers, type Note } from "./unsettled";

/** Why a decision deserves less weight than its words, said where the decision stands. It changes no decision. The whole sentence about a limit stands beside its result. */

type Locale = "ar" | "en";
type Pair = readonly [en: string, ar: string];
type Reaches = (note: Note, f: Finding, result: DataAnalysisResult) => boolean;

/** An arrow that was looked at in the equation with the mediators only. */
const notTotal: Reaches = (note, f, result) => f.key !== "total_effect" && exactly(note, f, result);
const inTheModel: Reaches = (_, f, result) => !ofCurves(f, result);
/** One column among those of the finding. A far value has its number as a second name. */
const oneOf: Reaches = ({ detail }, f) => f.names.includes(detail.names[0]) || columnsIn(f.key).includes(columnsIn(detail.key)[0]);
/** Where only the order of the values counts, one that is far away weighs no more than the next one. */
const byOrder = ({ detail }: Note, { analysis, method, outcome, tables }: DataAnalysisResult) =>
  analysis === "waiting" ? detail.names[0] === outcome
  : ["correlation", "partial"].includes(analysis) ? method !== "pearson"
  : tables.some((t) => t.id === "group_ranks" || t.id === "repeated_medians");
const farFrom: Reaches = (note, f, result) => !byOrder(note, result) && oneOf(note, f, result);
/** A number of its own for this factor. A test of all factors together does not suffer from their overlap. */
const itsOwn: Reaches = ({ detail }, f, result) => !ofCurves(f, result) && columnsIn(f.key).includes(columnsIn(detail.key)[0]);
const only = (start: string, and: Reaches = all): Reaches => (note, f, result) => f.key.startsWith(start) && and(note, f, result);

const withOutcome: Reaches = ({ detail }, _, { outcome }) => outcome !== null && detail.names.includes(outcome);

type Words = (r: DataAnalysisResult, note: Note, f: Finding) => Pair;
/** The way from the factor to the result stands in a mediation twice, with the mediators and without them. The notes do not say which one they are about. */
const oneOrSeveral =
  (one: Pair, several: Pair, twoWays: Pair): Words =>
  (r, note, f) => {
    if (["direct_effect", "total_effect"].includes(f.key) && r.tables.some((t) => t.rows.some((x) => x.label.key === "total_effect"))) return twoWays;
    if (!severalNumbers(note, r)) return one;
    const [en, ar] = several;
    return f.key === "interaction" || f.key.startsWith("moderation:") ? [en.replace("this factor", "this interaction"), ar.replace("هذا العامل", "هذا التفاعل").replace("لهذا العامل", "لهذا التفاعل")] : several;
  };

const SHARED: Pair = ["the result and one of the factors share answers, and part of the relationship comes from that alone", "النتيجة وأحد العوامل يشتركان في بعض الإجابات، وجزء من العلاقة يأتي من ذلك وحده"];
const SMALL_MODEL: Pair = ["the sample is small for this model", "العينة صغيرة بالنسبة إلى هذا النموذج"];
const UNDER_TEN: Pair = ["a group has fewer than 10 people", "في إحدى المجموعات أقل من 10 أشخاص"];
const FOUND_TOO_OFTEN: Pair = ["the spread is not even, and this test can then find a relationship too often", "التشتت غير متساوٍ، وعندها قد يُظهر هذا الاختبار ارتباطًا أكثر من اللازم"];
const TOO_NARROW: Pair = ["the spread is not even, so the interval is too narrow", "التشتت غير متساوٍ، ففترة الثقة أضيق من اللازم"];
const RARE_ANSWER: Pair = ["one of the answers is rare for this many factors", "إحدى الإجابات قليلة بالنسبة إلى عدد العوامل"];
const HAPPENED_TO_FEW: Pair = ["it happened to few people for this many factors", "حدث ذلك لعدد قليل من الأشخاص بالنسبة إلى عدد العوامل"];
const MAY_BELONG: Pair = ["some rows may belong together, and this test does not allow for that", "قد تكون بعض الصفوف مرتبطة ببعضها، وهذا الاختبار لا يراعي ذلك"];
const ALIKE_IN_PLACES: Pair = ["people of one place can be alike, and this test does not allow for that", "قد يتشابه أفراد المكان الواحد، وهذا الاختبار لا يراعي ذلك"];
const BENT: Pair = ["the relationship is bent and not a straight line", "العلاقة منحنية وليست خطًا مستقيمًا"];
const NOT_ALIKE: Pair = ["the relationship is not the same from low to high values", "العلاقة ليست واحدة من القيم المنخفضة إلى المرتفعة"];
const NOT_SAFE = oneOrSeveral(
  ["the results are not spread alike for everyone, so the p-value is not safe", "تشتت النتائج ليس متساويًا عند الجميع، فلا يُعتمد على القيمة الاحتمالية"],
  ["the results are not spread alike for everyone, so the p-values of this factor are not safe", "تشتت النتائج ليس متساويًا عند الجميع، فلا يُعتمد على القيم الاحتمالية لهذا العامل"],
  ["the results are not spread alike for everyone, so the p-value of the total or the direct relationship is not safe", "تشتت النتائج ليس متساويًا عند الجميع، فلا يُعتمد على القيمة الاحتمالية للعلاقة الكلية أو المباشرة"],
);
const AGAINST_ITS_AXIS: Pair = ["an item of the model does not go along with the rest of its axis", "توجد في النموذج فقرة لا تسير مع باقي محورها"];
const FEW_PLACES: Pair = ["too few places stand behind the errors by place of this factor", "عدد الأماكن التي تقوم عليها الأخطاء المعيارية حسب المكان لهذا العامل قليل جدًا"];

/** The test of all factors together, where the note is about one of several. */
const amongOthers: Reaches = (note, f, result) => only("model", withOutcome)(note, f, result) && !bothOf(note, f, result);

/** The gravest first: what leaves no answer, then what makes the model the wrong one, then what makes it unsure. No words name a person, a value or a group. */
const REASONS: readonly (readonly [code: string, reaches: Reaches, words: Pair | Words])[] = [
  ["part_of_whole", bothOf, ["one of the two is a part of the other, so this relationship describes the scale and not the people", "أحد الاثنين جزء من الآخر، فهذه العلاقة تصف المقياس وليس الأشخاص"]],
  ["nearly_exact", oneOf, ["the factors give the result almost exactly, as when it is calculated from them", "العوامل تعطي النتيجة كلها تقريبًا، كما لو كانت محسوبة منها"]],
  ["same_answers", bothOf, ["some of the same answers stand in both, and part of the relationship comes from that alone", "بعض الإجابات نفسها داخلة في الاثنين، وجزء من العلاقة يأتي من ذلك وحده"]],
  // The test of all factors together, where one of them shares answers with the result.
  ["part_of_whole", amongOthers, SHARED],
  ["same_answers", amongOthers, SHARED],
  // A column that was asked about comes first in the note, and what was held constant after it.
  ["held_shares", ({ detail }, f) => columnsIn(f.key).includes(columnsIn(detail.key)[0]), ["what was held constant shares answers with one of the two, so a part of that one is held constant too", "ما تم تثبيته يشترك في بعض الإجابات مع أحد الاثنين، فقد ثُبت معه جزء من هذا العمود نفسه"]],
  ["one_person_holds", exactly, oneOrSeveral(["one person alone makes this number possible", "وجود هذا الرقم يعتمد على شخص واحد وحده"], ["one person alone makes a number of this factor possible", "وجود أحد أرقام هذا العامل يعتمد على شخص واحد وحده"], ["one person alone makes the total or the direct relationship possible to calculate", "حساب العلاقة الكلية أو المباشرة يعتمد على شخص واحد وحده"])],
  ["one_person_turns", exactly, oneOrSeveral(["one person alone decides this answer", "يحسم هذه الإجابة شخص واحد وحده"], ["one person alone decides one of the answers about this factor", "يحسم إحدى الإجابات عن هذا العامل شخص واحد وحده"], ["one person alone decides the answer about the total or the direct relationship", "يحسم الإجابة عن العلاقة الكلية أو المباشرة شخص واحد وحده"])],
  ["doubt_kept_here", exactly, ["this number has a limit that the app names beside the result", "لهذا الرقم حدّ يذكره البرنامج بجانب النتيجة"]],
  ["curve_or_interaction", exactly, ["this interaction may be only a curve", "قد يكون هذا التفاعل مجرد انحناء"]],
  ["end_of_scale", exactly, ["this interaction may come only from the end of the scale", "قد يكون سبب هذا التفاعل طرف المقياس وحده"]],
  ["arrow_from_weights", exactly, ["this arrow may be only chance: it is not significant when every item counts the same", "قد يكون هذا السهم مجرد صدفة: فهو غير دال عندما يكون لكل الفقرات الوزن نفسه"]],
  ["impossible_table", all, ["the correlations of one study cannot all be true together", "ارتباطات إحدى الدراسات لا يمكن أن تكون كلها صحيحة معًا"]],
  ["scales_look_different", all, ["the two columns do not seem to use the same scale", "يبدو أن العمودين ليسا على مقياس واحد"]],
  ["rows_repeat", all, ["some rows are exact copies of others, so the same people may be counted more than once", "بعض الصفوف نسخة مطابقة من صفوف أخرى، فقد يكون الأشخاص أنفسهم محسوبين أكثر من مرة"]],
  ["matched_rows", all, MAY_BELONG],
  ["one_and_many", all, ALIKE_IN_PLACES],
  ["places_ignored", all, ALIKE_IN_PLACES],
  ["rows_counted", all, ["some people stand in more than one row, and each row is counted as another person", "بعض الأشخاص في أكثر من صف، وكل صف محسوب كأنه شخص آخر"]],
  ["one_person_group", exactly, ["a group of this factor has only one person in it", "إحدى مجموعات هذا العامل ليس فيها إلا شخص واحد"]],
  ["groups_apart", (note, f) => !f.names.includes(note.detail.names[0]), ["two of the groups hardly share any values of what is held constant", "لا تكاد مجموعتان تشتركان في أي قيم مما تم تثبيته"]],
  ["bent_relation", exactly, ({ analysis }) => (["logistic", "counts", "many_answers"].includes(analysis) ? NOT_ALIKE : BENT)],
  ["bent_arrow", notTotal, BENT],
  ["bent_pair", bothOf, BENT],
  ["changes_by_place", exactly, ["the relationship is not the same in every place", "العلاقة ليست واحدة في كل الأماكن"]],
  ["uneven_spread", exactly, NOT_SAFE],
  ["uneven_arrow", exactly, NOT_SAFE],
  // By ranks it does harm only where the test finds something.
  ["uneven_pair", (note, f, r) => bothOf(note, f, r) && (f.clear || r.method === "pearson"), (_, __, f) => (f.clear ? FOUND_TOO_OFTEN : TOO_NARROW)],
  // The tests of each result alone are Welch's and allow for it.
  ["uneven_groups", only("effect:"), ["the groups differ in size, and the results are not equally spread in them", "أحجام المجموعات مختلفة، وانتشار النتائج فيها غير متساوٍ"]],
  ["uneven_by_group", oneOf, ["the groups differ in size, and a smaller one is spread more widely", "أحجام المجموعات مختلفة، ومجموعة أصغر إجاباتها أوسع انتشارًا"]],
  ["leaning_small_group", oneOf, ["one group is much smaller than another, and the answers lean far to one side", "إحدى المجموعات أصغر بكثير من غيرها، والإجابات تميل كثيرًا إلى جهة واحدة"]],
  ["one_person_pulls", exactly, oneOrSeveral(["the size of this number rests heavily on one person", "حجم هذا الرقم يعتمد كثيرًا على شخص واحد"], ["the size of a number of this factor rests heavily on one person", "حجم أحد أرقام هذا العامل يعتمد كثيرًا على شخص واحد"], ["the size of the total or the direct relationship rests heavily on one person", "حجم العلاقة الكلية أو المباشرة يعتمد كثيرًا على شخص واحد"])],
  ["far_value", farFrom, ["one value is very far from all the others and can change the result", "توجد قيمة بعيدة جدًا عن كل القيم الأخرى، ويمكن أن تغيّر النتيجة"]],
  ["far_people", only("effect:"), ["a few people with very unusual answers can change this test", "عدد قليل من الأشخاص إجاباتهم غير معتادة جدًا، ويمكن أن يغيّروا هذا الاختبار"]],
  ["arrow_size_unsure", exactly, ["the size of this arrow is not dependable", "لا يُعتمد على حجم هذا السهم"]],
  ["high_vif", itsOwn, ["the factors overlap strongly, so their separate numbers are not dependable", "العوامل متداخلة بشدة، فلا يُعتمد على رقم كل عامل وحده"]],
  ["no_intervals", all, ["the model is not stable on these data", "النموذج غير مستقر مع هذه البيانات"]],
  ["loading_unknown", all, ["the answers do not say how one item belongs to its axis", "الإجابات لا توضح مدى انتماء إحدى الفقرات إلى محورها"]],
  ["negative_loading", all, AGAINST_ITS_AXIS],
  ["item_against", all, AGAINST_ITS_AXIS],
  ["loading_unclear", all, ["the loading of one item of the model is not clear", "تشبع إحدى فقرات النموذج غير واضح"]],
  ["tiny_groups", all, ["a group has fewer than 5 people", "في إحدى المجموعات أقل من 5 أشخاص"]],
  ["tiny_sample", all, ["fewer than 5 people have all the measurements", "عدد من لديهم كل القياسات أقل من 5"]],
  ["few_people_used", all, ["very few people were used", "عدد الأشخاص المستخدم قليل جدًا"]],
  ["few_places", all, ["there are fewer than 10 places", "عدد الأماكن أقل من 10"]],
  ["few_places_behind", (note, f, r) => !f.key.startsWith("whole:") && exactly(note, f, r), FEW_PLACES],
  ["few_places_whole", only("whole:", exactly), FEW_PLACES],
  ["rows_may_share", all, MAY_BELONG],
  ["small_groups", all, UNDER_TEN],
  ["theory_small_groups", all, UNDER_TEN],
  ["small_sample", all, ["fewer than 10 people have all the measurements", "عدد من لديهم كل القياسات أقل من 10"]],
  ["small_known", oneOf, ["fewer than 30 people answered", "عدد من أجابوا أقل من 30"]],
  ["few_twice", all, ["fewer than 30 people answered both times", "عدد من أجابوا في المرتين أقل من 30"]],
  ["few_missing", all, ["one of the two sides can have fewer than 10 people", "قد يكون في أحد الطرفين أقل من 10 أشخاص"]],
  ["few_studies", all, ["there are few studies", "عدد الدراسات قليل"]],
  ["short_side", all, ["one side of the change has few periods", "أحد جانبي التغير فيه فترات قليلة"]],
  ["few_people_for_model", all, SMALL_MODEL],
  ["few_rows_per_predictor", inTheModel, SMALL_MODEL],
  ["few_people", all, SMALL_MODEL],
  ["few_events", inTheModel, ({ analysis }) => (analysis === "waiting" ? HAPPENED_TO_FEW : RARE_ANSWER)],
  ["few_in_answer", all, RARE_ANSWER],
  // The arrows of everybody together do not suffer from it.
  ["small_model_group", only("group:"), ["a group is small for this model", "إحدى المجموعات صغيرة بالنسبة إلى هذا النموذج"]],
  ["small_fair_group", all, ["a group has fewer than 100 people", "في إحدى المجموعات أقل من 100 شخص"]],
  ["small_for_turn", only("turning_point"), ["fewer than 100 people are few for finding a turning point", "أقل من 100 شخص عدد قليل للبحث عن نقطة تحول"]],
  ["narrow_links", all, ["the intervals can be a little too narrow", "قد تكون فترات الثقة أضيق قليلًا من اللازم"]],
  ["no_brant", all, ["it could not be checked whether the relationship is the same at every limit between the answers", "تعذر فحص هل العلاقة واحدة عند كل حد بين الإجابات"]],
  ["many_left_out", all, ["many people were left out because an answer is missing", "استُبعد عدد كبير من الأشخاص لنقص إجابة عندهم"]],
  ["pair_left_out", bothOf, ["many people were left out because an answer is missing", "استُبعد عدد كبير من الأشخاص لنقص إجابة عندهم"]],
  ["many_filled", oneOf, ["many missing answers of one column were filled with its mean", "أُكمل كثير من الإجابات الناقصة في أحد الأعمدة بمتوسطه"]],
  ["file_weight", all, ["the file has weights that this result does not count", "في الملف أوزان لا تحسبها هذه النتيجة"]],
];

/** Codes with words of their own here. The others leave no decision at all, or reach only what is no evidence already. */
export const NAMED_REASONS: readonly string[] = REASONS.map(([code]) => code);

/** Such a table has a row for each factor, and one for all of them together. With a single factor that is the only one. */
const ofItsFactor = (key: string, f: Finding, result: DataAnalysisResult, rows: number) => !ofCurves(f, result) && (key === "total" ? rows === 1 || f.key === "model" : sameSet(columnsIn(key), columnsIn(f.key)));

/** Tables that test what an analysis takes for granted, for what of the result they speak, and what it means when they speak against it. */
const CHECKS: Record<string, { reaches: (key: string, f: Finding, result: DataAnalysisResult, rows: number) => boolean; words: Pair }> = {
  slopes_check: { reaches: () => true, words: ["the relationship with what is held constant is not the same in all groups", "العلاقة مع ما تم تثبيته ليست واحدة في كل المجموعات"] },
  manova_slopes: { reaches: () => true, words: ["the relationship with what is held constant is not the same in all groups", "العلاقة مع ما تم تثبيته ليست واحدة في كل المجموعات"] },
  same_slopes: { reaches: ofItsFactor, words: ["the relationship is not the same at every limit between the answers", "العلاقة ليست واحدة عند كل حد بين الإجابات"] },
  // The curves of the groups need no ratio that stays the same.
  same_hazards: { reaches: ofItsFactor, words: ["the ratio changes as time passes", "النسبة تتغير مع مرور الوقت"] },
};

/** What a report says of the fit of a model, by how its sentence begins. */
const FIT: readonly (readonly [begins: RegExp, words: Pair])[] = [
  [/^(The model does not fit well enough|النموذج لا يطابق البيانات بقدر كافٍ)/, ["the model does not fit the data well enough", "النموذج لا يطابق البيانات بقدر كافٍ"]],
  [/^(Whether the model fits stays open|لا يمكن الحكم على مطابقة النموذج)/, ["whether the model fits the data stays open", "لا يمكن الحكم على مطابقة النموذج للبيانات"]],
];

/** What one result says against one of its findings, with its place among all the reasons: a low one is grave. */
interface Reason {
  rank: number;
  words: Pair;
}
/** The fit and the checks come after what leaves no answer, and before what makes it unsure. */
const AFTER_THE_GRAVE = REASONS.findIndex(([code]) => code === "groups_apart") - 0.5;

const byNotes = (result: DataAnalysisResult, f: Finding, counts: (note: Note) => boolean = () => true): Reason[] =>
  REASONS.flatMap(([code, reaches, words], rank) =>
    result.notes.filter((n) => n.code === code && counts(n) && reaches(n, f, result)).map((n) => ({ rank, words: typeof words === "function" ? words(result, n, f) : words })),
  );
const leavingOpen = (result: DataAnalysisResult, f: Finding) => byNotes(result, f, (n) => leavesOpen(n, f, result));

function against(result: DataAnalysisResult, f: Finding, limits: string[]): Reason[] {
  const byNote = byNotes(result, f);
  const byCheck = result.tables.flatMap((t) => {
    const check = CHECKS[t.id];
    const at = t.columns.findIndex((c) => c.key === "p");
    return check && t.rows.some((r) => (r.cells[at] ?? 1) < 0.05 && check.reaches(r.label.key, f, result, t.rows.length)) ? [check.words] : [];
  });
  const byFit = FIT.flatMap(([begins, words]) => (limits.some((l) => begins.test(l)) ? [words] : []));
  return [...[...byFit, ...byCheck].map((words) => ({ rank: AFTER_THE_GRAVE, words })), ...byNote];
}

/** More than this makes a decision hard to read. The others stand beside the result. */
const MOST = 2;
export interface Reasons {
  said: string[];
  /** That what was found is small, where there is room. It is no limit of the result, and is never called one. */
  small?: string[];
  /** The result has other limits, which are named beside it. */
  more: boolean;
}
const NONE: Reasons = { said: [], more: false };
/**
 * Why the decision deserves less weight, in a few words each, or why nothing is settled. A reason that holds for some of the results only
 * says for how many. Where there is no decision, there is nothing to take weight from.
 */
export function reasonsOf(decision: Decision, linked: Linked[], locale: Locale, d: ChapterWords): Reasons {
  const isOpen = decision.kind === "unsettled";
  if (!isOpen && !DECIDED.includes(decision.kind)) return NONE;
  const counts = (f: Finding) => (isOpen ? f.withheld === "unsettled" : !f.withheld);
  const found = linked.flatMap(({ item, chosen }) => {
    const counted = chosen.filter(counts);
    // The whole report is written to find them, so once for each result.
    const limits = counted.length > 0 && !isOpen ? limitsOf(item.result, locale) : [];
    // What leaves a question open is named alone, before all that only takes weight.
    return counted.map((f) => ({ reasons: isOpen ? leavingOpen(item.result, f) : limits.length > 0 ? against(item.result, f, limits) : [], small: isOpen ? null : smallness(item.result, f) }));
  });
  const inWords = (of: Pair[][]) => (w: Pair) => {
    const n = of.filter((all) => all.some((x) => x[0] === w[0])).length;
    return `${w[locale === "ar" ? 1 : 0]}${n < found.length ? ` (${d.inSome(n, found.length)})` : ""}`;
  };
  // Two notes can have the same words, and so can two results.
  const words = [...new Map(found.flatMap((f) => f.reasons).sort((x, y) => y.rank - x.rank).map((r) => [r.words[0], r.words])).values()].reverse();
  const said = words.map(inWords(found.map((f) => f.reasons.map((r) => r.words)))).slice(0, MOST);
  const sizes = found.map((f) => (f.small ? [f.small] : []));
  const small = [...new Map(sizes.flat().map((w) => [w[0], w])).values()].map(inWords(sizes)).slice(0, MOST - said.length);
  return { said, more: words.length > MOST || (words.length === 0 && isLimited(linked.filter((l) => l.chosen.some(counts)), locale)), ...(small.length > 0 && { small }) };
}

/** The decision as the chapter writes it, with its reasons. `above`: the limits themselves stand above it. */
export function decisionWithReasons(decision: Decision, reasons: Reasons, d: ChapterWords, above = true): string {
  const text = d.decided(decision);
  const { said, more, small = [] } = reasons;
  const inOne = ["supported", "rejected"].includes(decision.kind) && said.length + small.length > 0;
  const limits = said.length > 0 && (decision.kind === "unsettled" ? d.openBecause(said) : d.limitedBy(said));
  const whole = inOne ? [d.butLong(text, [...said, ...small])] : [text, limits, small.length > 0 && d.besideIt(small)];
  return [...whole, d.beside(decision), more && above && (said.length > 0 ? d.otherLimits : d.limitsAbove)].filter(Boolean).join(" ");
}
/** The same for a table, where a star tells of the limits beside the result. */
export const shortWithReasons = (short: string, { said, small = [] }: Reasons, d: ChapterWords, isOpen = false) =>
  said.length + small.length > 0 ? (isOpen ? d.openShort : d.butShort)(short, [...said, ...small]) : short;
