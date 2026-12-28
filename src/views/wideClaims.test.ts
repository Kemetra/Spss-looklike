import { describe, expect, it } from "vitest";
import type { ChanceRecord, DataAnalysisResult, PlanLine } from "../types/dataAnalysis";
import type { Look } from "../look";
import { NEW_CHAPTER, newLink, type Chapter } from "./chapter";
import { buildChapter } from "./chapterReport";
import { findingsOf } from "./findings";
import type { AnalysisItem } from "./outputs";
import sample from "./testData/sampleResults.json";
import { itemsIn, NO_WORDS } from "./thesisWords";
import { readSentences } from "./thesisSentences";
import { effectsIn, trialIn, wideClaimsIn, type WideClaim } from "./wideClaims";

/** Real results of the app on made-up answers. An Arabic file has Arabic names for its columns. */
const NAMES = { "Mean ease": "سهولة الاستخدام", "Mean interaction": "التفاعل", "Mean satisfaction": "الرضا عن الموقع", Gender: "النوع", "Study year": "السنة الدراسية", Teaching: "طريقة التدريس", After: "التحصيل البعدي", Before: "التحصيل القبلي", New: "جديدة", Usual: "معتادة" };
type Locale = "ar" | "en";
const localeOf = (text: string): Locale => (/[\u0600-\u06ff]/.test(text) ? "ar" : "en");
const item = (id: string, locale: Locale): AnalysisItem => {
  const text = JSON.stringify((sample as Record<string, unknown>)[id]);
  const named = locale === "en" ? text : Object.entries(NAMES).reduce((t, [from, to]) => t.split(JSON.stringify(from)).join(JSON.stringify(to)), text);
  return { id, kind: "analysis", title: null, addedAt: "", aiDraft: null, made: null, result: JSON.parse(named) as DataAnalysisResult };
};
const paragraph = (text: string): PlanLine => ({ text, level: null, bold: false, table: false });
const heading = (text: string): PlanLine => ({ ...paragraph(text), level: 1 });
const HEADINGS = { en: ["Method", "Discussion"], ar: ["منهج الدراسة", "مناقشة النتائج"] };

/** What is said about a sentence of the discussion beside these results, when the method has this sentence. */
function claims(sentence: string, ids: string[], method = "", chapter: Chapter | null = null): WideClaim[] {
  const locale = localeOf(sentence);
  const [first, second] = HEADINGS[locale];
  return wideClaimsIn([heading(first), paragraph(method), heading(second), paragraph(sentence)], chapter, ids.map((id) => item(id, locale)));
}
const kinds = (found: WideClaim[]) => found.map((c) => (c.kind === "everyone" ? "everyone" : c.unclear ? `${c.link}, unclear` : c.link));

describe("a cause", () => {
  it.each([
    ["model", "regression", "Mean ease causes higher Mean satisfaction."],
    ["model", "regression", "Higher ease led to more satisfaction."],
    ["model", "regression", "Satisfaction is caused by ease."],
    ["model", "regression", "Greater ease results in higher satisfaction."],
    ["model", "regression", "As expected, ease leads to more satisfaction, so the site should be simple."],
    ["model", "regression", "Ease of use is a cause of satisfaction."],
    ["model", "mediation", "Ease leads to interaction, and interaction leads to satisfaction."],
    ["model", "pls", "Ease brings about more interaction."],
    ["groups", "welch", "Gender causes differences in satisfaction."],
    ["groups", "before_after_groups", "The new teaching led to higher scores after the course."],
    ["relation", "correlation", "Mean ease causes higher Mean satisfaction."],
    ["relation", "correlation", "Ease affects satisfaction."],
    ["relation", "cfa", "Ease causes satisfaction."],
    ["model", "regression", "تسبب سهولة الاستخدام ارتفاع الرضا عن الموقع."],
    ["model", "regression", "تؤدي سهولة الاستخدام إلى زيادة الرضا عن الموقع."],
    ["model", "regression", "أدت سهولة الاستخدام إلى ارتفاع مستوى الرضا عن الموقع، ولذلك ينبغي تبسيط الموقع."],
    ["model", "regression", "سهولة الاستخدام سبب رئيسي في الرضا عن الموقع."],
    ["model", "regression", "وبالإضافة إلى ذلك تسببت سهولة الاستخدام في رفع الرضا عن الموقع."],
    ["groups", "before_after_groups", "أدت طريقة التدريس إلى ارتفاع التحصيل البعدي."],
    ["relation", "correlation", "تؤثر سهولة الاستخدام في الرضا عن الموقع."],
    // Doubt about something else does not touch the claim. The version before found these too.
    ["relation", "correlation", "Several things, including ease, affect satisfaction."],
    ["relation", "correlation", "Ease is what causes high satisfaction."],
    ["relation", "correlation", "It is fair to say that ease affects satisfaction."],
    ["relation", "correlation", "Ease causes high satisfaction, and this was never shown before at this university."],
    ["relation", "correlation", "Ease affects satisfaction, so removing needless steps is worthwhile."],
    ["relation", "correlation", "ونخلص إلى القول بأن سهولة الاستخدام تؤثر في الرضا عن الموقع."],
    ["relation", "correlation", "تؤثر سهولة الاستخدام في الرضا عن الموقع حتى لو كان المحتوى قليلًا."],
    // More words for a cause, some with the cause behind them.
    ["model", "regression", "Satisfaction is high because of the ease of the site."],
    ["model", "regression", "The high satisfaction is due to ease of use."],
    ["model", "regression", "Satisfaction rose thanks to ease of use."],
    ["model", "regression", "Satisfaction grew as a result of more ease."],
    ["model", "regression", "Ease is responsible for the satisfaction of the students."],
    ["model", "regression", "Ease is the reason for the high satisfaction."],
    ["model", "regression", "The main cause of satisfaction is ease of use."],
    ["model", "regression", "ارتفع الرضا عن الموقع بسبب سهولة الاستخدام."],
    ["model", "regression", "ارتفع الرضا عن الموقع بفضل سهولة الاستخدام."],
    ["model", "regression", "الرضا عن الموقع نتيجة مباشرة لسهولة الاستخدام."],
    ["model", "regression", "الرضا عن الموقع ناتج عن سهولة الاستخدام."],
    ["model", "regression", "ينتج عن سهولة الاستخدام رضا عن الموقع."],
    ["model", "regression", "يعود الرضا عن الموقع إلى سهولة الاستخدام."],
    ["model", "regression", "يرجع الرضا عن الموقع إلى سهولة الاستخدام."],
    ["model", "regression", "تقود سهولة الاستخدام إلى الرضا عن الموقع."],
    ["model", "regression", "السبب الرئيسي في الرضا عن الموقع هو سهولة الاستخدام."],
    // "قد" before a verb of the past is no doubt.
    ["model", "regression", "وقد أدت سهولة الاستخدام إلى زيادة الرضا عن الموقع."],
    // The first word of a name, and an answer of the column of the groups with half of its name.
    ["model", "regression", "تؤدي سهولة الاستخدام إلى زيادة الرضا."],
    ["groups", "before_after_groups", "The new way of teaching led to better scores after the course than the usual way of teaching."],
    ["groups", "before_after_groups", "أدت الطريقة الجديدة إلى ارتفاع التحصيل البعدي."],
  ])("beside a %s of %s: %s", (link, id, sentence) => {
    expect(kinds(claims(sentence, [id]))).toEqual([link]);
  });

  it.each([
    // The usual words for the numbers of a model.
    ["regression", "Ease affects satisfaction, and the effect of ease on satisfaction was significant."],
    ["regression", "Mean ease predicts Mean satisfaction."],
    ["regression", "يوجد أثر دال لسهولة الاستخدام في الرضا عن الموقع."],
    // Denied, doubted, asked, or said by somebody else.
    ["regression", "Ease does not cause satisfaction."],
    ["regression", "Neither ease nor interaction causes satisfaction."],
    ["regression", "It would be wrong to say that ease causes satisfaction."],
    ["correlation", "Any claim that ease causes satisfaction would need an experiment."],
    ["regression", "Does ease lead to satisfaction?"],
    ["regression", "According to the theory, ease leads to satisfaction."],
    ["regression", "Smith (2019) found that ease causes satisfaction."],
    ["regression", "من الخطأ القول إن سهولة الاستخدام تؤدي إلى الرضا عن الموقع."],
    ["regression", "قد تؤدي سهولة الاستخدام إلى الرضا عن الموقع."],
    // About other things than the two columns.
    ["regression", "Ease was related to satisfaction, which leads to loyalty."],
    ["regression", "The link of ease with satisfaction led to the conclusion that ease matters."],
    ["regression", "Adding ease to the model led to a better prediction of satisfaction."],
    ["regression", "Mean ease doesn't cause higher Mean satisfaction."],
    ["regression", "Ease never causes satisfaction by itself."],
    ["regression", "One explanation is that ease leads to more satisfaction."],
    ["regression", "The students told us that ease led to their satisfaction."],
    ["regression", "ومن التفسيرات الممكنة أن سهولة الاستخدام تؤدي إلى ارتفاع الرضا عن الموقع."],
    ["regression", "وأكد العتيبي في دراسته أن سهولة الاستخدام تؤدي إلى ارتفاع الرضا عن الموقع."],
    ["regression", "ارتفع الرضا عن الموقع لدى طلاب السنة الأولى، ويعود ذلك إلى أن سهولة الاستخدام أعلى لديهم."],
    ["regression", "The answers on ease led to the conclusion that satisfaction is high."],
    ["regression", "أدت إجابات سهولة الاستخدام إلى استنتاج أن الرضا عن الموقع مرتفع."],
    ["regression", "What causes satisfaction is still open, and ease is one candidate."],
    ["regression", "أدت إضافة سهولة الاستخدام إلى النموذج إلى تحسن التنبؤ بالرضا عن الموقع."],
    // About how the work was done.
    ["regression", "Ease was included because of its relation with satisfaction."],
    ["regression", "Satisfaction was the reason for asking about ease of use."],
    ["regression", "Ease was rated highly because of the short menus that people with much satisfaction use as well."],
    ["regression", "The missing answers on ease are due to a fault that also hit satisfaction."],
    ["regression", "The cause of the lower ease score is an item that is also part of satisfaction."],
    ["regression", "تم اختيار سهولة الاستخدام بسبب علاقتها بالرضا عن الموقع."],
    ["regression", "كان الرضا عن الموقع سببًا في اختيار سهولة الاستخدام متغيرًا مستقلًا."],
    ["regression", "السبب في انخفاض الرضا عن الموقع هو غير معروف، وسهولة الاستخدام أحد الاحتمالات."],
    ["regression", "The Mann-Whitney test was used for ease of use because of the skewed answers on satisfaction."],
    ["before_after_groups", "Three students missed the test after the course because of the new teaching times."],
    ["regression", "أدت إضافة أسئلة عن سهولة الاستخدام إلى زيادة تباين الرضا عن الموقع."],
    // The usual name of a difference between groups, and of an explained share.
    ["welch", "Differences in satisfaction due to gender were found."],
    ["welch", "Satisfaction differed significantly due to gender."],
    ["welch", "Only 2% of the variance in satisfaction was due to gender."],
    ["welch", "توجد فروق دالة في الرضا عن الموقع تعود إلى النوع."],
    ["welch", "تعود الفروق في الرضا عن الموقع إلى متغير النوع."],
    // Said by somebody without a year in brackets, or a hypothesis told again.
    ["regression", "This agrees with Smith and Jones, who found that ease leads to higher satisfaction."],
    ["regression", "Some managers argue that ease leads to higher satisfaction."],
    ["regression", "H1 (ease leads to satisfaction) was supported."],
    ["regression", "وتتفق هذه النتيجة مع دراسة العتيبي التي وجدت أن سهولة الاستخدام تؤدي إلى زيادة الرضا عن الموقع."],
    ["regression", "ويرى بعض المديرين أن سهولة الاستخدام تؤدي إلى الرضا عن الموقع."],
    // Each clause speaks of its own column. In Arabic they are joined by a comma and "و".
    ["regression", "حصلت سهولة الاستخدام على المرتبة الأولى، ويعود ذلك إلى بساطة القوائم، وحصل الرضا عن الموقع على المرتبة الأخيرة."],
    ["regression", "جاءت سهولة الاستخدام بدرجة متوسطة، ويعود ذلك إلى قلة التدريب، وجاء الرضا عن الموقع بدرجة مرتفعة."],
    ["correlation", "ارتفعت سهولة الاستخدام لدى الطلاب بسبب قصر القوائم، وارتبطت بالرضا عن الموقع ارتباطًا موجبًا."],
    // A third thing is the cause of both.
    ["regression", "تسبب التحديث الأخير في ارتفاع سهولة الاستخدام وزيادة الرضا عن الموقع معًا."],
    // A map of causes is drawn by the person, and the app counts under it.
    ["cause_map", "Mean ease causes higher Mean satisfaction."],
    ["correlation,cause_map", "Mean ease causes higher Mean satisfaction."],
    // No relationship was tested between two columns that the same people filled in at two times.
    ["paired", "Ease leads to interaction."],
  ])("is not found beside %s: %s", (ids, sentence) => {
    expect(claims(sentence, ids.split(","))).toEqual([]);
  });

  // Every kind of analysis that joins two columns, and what it can say about them.
  it.each([
    ["relation", "partial", "Ease causes satisfaction."],
    ["relation", "association", "Gender leads to a higher study year."],
    ["relation", "answer_map", "The programme (prog) leads to a higher ses."],
    ["relation", "outcomes_relation", "More hours lead to better writing."],
    ["groups", "outcomes_two", "The new way led to better writing."],
    ["model", "steps", "Ease leads to satisfaction."],
    ["model", "route_changed", "Ease leads to more interaction."],
    ["model", "moderation", "Ease leads to satisfaction."],
    ["model", "sem", "Ease leads to satisfaction."],
    ["model", "nested", "Age leads to a longer distance."],
    ["model", "missing_answers", "Stress leads to less satisfaction."],
    ["model", "importance", "Ease leads to satisfaction."],
    ["model", "agreement", "Ease leads to satisfaction."],
    ["model", "turning", "Ease leads to satisfaction."],
    ["model", "logistic", "Ease leads to a gender."],
    ["model", "ordered", "Motivation leads to a higher satisfaction level."],
    ["model", "counts_poisson", "Motivation leads to more questions asked."],
    ["model", "waiting_groups", "Motivation leads to more weeks."],
    ["model", "ask", "Ease leads to satisfaction."],
    ["model", "joint_model", "Support leads to trust."],
    ["groups", "anova", "The study year leads to more satisfaction."],
    ["groups", "two_way", "The study year leads to more satisfaction."],
    ["model", "ancova", "Ease leads to satisfaction."],
    ["groups", "manova", "The study year leads to more satisfaction."],
    ["groups", "three_times_groups", "The teaching led to better scores after the course."],
    ["groups", "choices_ticks", "The new teaching led to more uses of a laptop."],
  ])("is a %s beside %s", (link, id, sentence) => {
    expect(kinds(claims(sentence, [id]))).toEqual([link]);
  });

  it.each([
    // The method itself speaks of what leads to a result.
    ["recipes", "Support leads to success."],
    ["must_have", "Training leads to performance."],
    // One test of all the results together joins none of them to another.
    ["manova", "Ease leads to satisfaction."],
    ["three_times_groups", "The scores before the course led to the scores after the course."],
    // Age changes the route, and is no step of it.
    ["route_changed", "Age leads to satisfaction."],
    // Two factors, one beside the other.
    ["regression", "Ease leads to interaction."],
  ])("joins no two columns beside %s: %s", (id, sentence) => {
    expect(claims(sentence, [id])).toEqual([]);
  });

  it("rests on the finding about the two columns, and not on their correlation", () => {
    const [claim] = claims("Mean ease causes higher Mean satisfaction.", ["correlation", "regression"]);
    expect(claim).toMatchObject({ kind: "cause", item: { id: "regression" }, key: "factor:V17", names: ["Mean ease", "Mean satisfaction"] });
  });

  const EN = "The new teaching led to higher scores after the course.";
  const AR = "أدت طريقة التدريس إلى ارتفاع التحصيل البعدي.";
  it.each([
    [[], EN, "Students were randomly assigned to two groups."],
    [[], EN, "Students were randomly assigned to two groups and did not know which one they were in."],
    [[], EN, "Students were randomly assigned to two groups, and no student changed the group later."],
    [[], EN, "Random assignment was used to form the two groups, so that they would be alike at the start."],
    [[], EN, "Students were randomly assigned to two groups (Creswell, 2014)."],
    [[], EN, "The students were randomly distributed into two groups."],
    [[], EN, "The groups were formed at random."],
    [[], EN, "A coin decided which group each student joined."],
    [[], EN, "Each student drew a card that placed them in one of the two groups."],
    [[], EN, "We assigned 40 students by lot to a control group and a teaching group."],
    [[], EN, "This was a randomized controlled trial."],
    [[], AR, "وُزع الطلاب عشوائيًا على مجموعتين: تجريبية وضابطة."],
    [[], AR, "وُزع الطلاب على المجموعتين بالقرعة."],
    [[], AR, "وُزع الطلاب عشوائيًا على مجموعتين متكافئتين دون علمهم بذلك."],
    [[], AR, "تم تقسيم المشاركين إلى مجموعتين بطريقة عشوائية."],
    [[], AR, "استُخدم التوزيع العشوائي لضمان تكافؤ المجموعات."],
    [["groups, unclear"], EN, "The study used an experimental design with a control group."],
    [["groups, unclear"], AR, "استخدمت الدراسة المنهج التجريبي."],
    [["groups"], EN, "Students were not randomly assigned to the groups."],
    [["groups"], EN, "Random assignment was not possible, because the classes already existed."],
    [["groups"], EN, "The study used a quasi-experimental design with a control group."],
    [["groups"], EN, "The questionnaire was sent to a random sample of 90 students."],
    [["groups"], EN, "A random sample of 90 students was divided into two groups by their class."],
    [["groups"], EN, "The questionnaires were given at random to both groups."],
    [["groups"], EN, "The questionnaires were distributed at random to both groups."],
    [["groups"], EN, "A later study should use an experimental design."],
    [["groups"], EN, "Future studies should assign students to the groups at random."],
    [["groups"], AR, "استخدمت الدراسة المنهج شبه التجريبي."],
    [["groups"], AR, "لم يكن التوزيع العشوائي ممكنًا."],
    [["groups"], AR, "وُزعت الاستبانة على مجموعة عشوائية من الطلاب."],
    [["groups"], AR, "طُبقت الاستبانة في تجربة استطلاعية على 30 طالبًا."],
  ])("gives %j for a comparison of groups: %s With the method: %s", (expected, sentence, method) => {
    expect(kinds(claims(sentence, ["before_after_groups"], method))).toEqual(expected);
  });

  it("tells names apart that share a word", () => {
    const named = (from: AnalysisItem, names: Record<string, string>) => ({ ...from, result: JSON.parse(Object.entries(names).reduce((t, [a, b]) => t.split(JSON.stringify(a)).join(JSON.stringify(b)), JSON.stringify(from.result))) as DataAnalysisResult });
    const beside = (sentence: string, one: AnalysisItem) => wideClaimsIn([heading("Discussion"), paragraph(sentence)], null, [one]);
    const reading = named(item("regression", "en"), { "Mean satisfaction": "Reading score", "Mean ease": "Reading at home", "Mean interaction": "Teacher support" });
    expect(kinds(beside("Reading at home leads to a higher reading score.", reading))).toEqual(["model"]);
    expect(beside("Reading leads to a higher score.", reading)).toEqual([]);
    const sleep = named(item("correlation", "en"), { "Mean ease": "Job stress", "Mean satisfaction": "Sleep quality" });
    expect(kinds(beside("High job stress causes poor sleep.", sleep))).toEqual(["relation"]);
    // "Score" alone names nothing, because every test has one.
    expect(kinds(beside("The new way led to more trust.", named(item("weighted_groups", "en"), { Score: "Trust" })))).toEqual(["groups"]);
  });

  it("reads the random assignment in the sentence itself too", () => {
    expect(claims("Because the students were randomly assigned to the groups, the new teaching led to higher scores after the course.", ["before_after_groups"])).toEqual([]);
  });

  it("asks how the groups were made only where the result compares groups", () => {
    expect(kinds(claims("Mean ease causes higher Mean satisfaction.", ["regression"], "The study used an experimental design."))).toEqual(["model"]);
  });

  it("tells whether the test found anything", () => {
    const clear = (sentence: string, id: string) => claims(sentence, [id]).map((c) => c.kind === "cause" && c.clear);
    expect(clear("Gender causes differences in satisfaction.", "welch")).toEqual([false]);
    expect(clear("Mean ease causes higher Mean satisfaction.", "regression")).toEqual([true]);
    // A whole route that is not clear says nothing about each of its steps: their own p stands in the tables.
    const route = findingsOf((sample as unknown as Record<string, DataAnalysisResult>).mediation, "en").find((f) => f.key === "indirect:V17|V18|V19");
    expect(route?.clear).toBe(false);
    expect(clear("Ease leads to more interaction.", "mediation")).toEqual([true]);
    expect(clear("Interaction leads to satisfaction.", "mediation")).toEqual([false]);
    expect(clear("Interaction leads to satisfaction.", "pls")).toEqual([false]);
    // The shares of several factors come without a test of each.
    expect(clear("Interaction leads to satisfaction.", "importance")).toEqual([null]);
    // A clear correlation says more than a model in which the same factor counts for little.
    expect(claims("Mean interaction causes higher Mean satisfaction.", ["regression", "kendall"]).map((c) => [c.item.id, c.kind === "cause" && c.clear])).toEqual([["kendall", true]]);
    expect(claims("Mean interaction causes higher Mean satisfaction.", ["correlations", "kendall"]).map((c) => [c.item.id, c.kind === "cause" && c.clear])).toEqual([["kendall", true]]);
  });

  it("does not call a column by a word that stands in every thesis", () => {
    const distance = { ...item("regression", "ar") };
    distance.result = JSON.parse(JSON.stringify(distance.result).split(JSON.stringify("سهولة الاستخدام")).join(JSON.stringify("الدراسة عن بعد"))) as DataAnalysisResult;
    const beside = (sentence: string) => wideClaimsIn([heading("مناقشة النتائج"), paragraph(sentence)], null, [distance]);
    expect(beside("أدت نتائج الدراسة إلى تصور أوضح عن الرضا عن الموقع.")).toEqual([]);
    expect(kinds(beside("أدت الدراسة عن بعد إلى زيادة الرضا عن الموقع."))).toEqual(["model"]);
  });

  it("stays a relationship beside a correlation, whatever the method says about groups", () => {
    expect(kinds(claims("Mean ease causes higher Mean satisfaction.", ["correlation"], "Students were randomly assigned to two groups."))).toEqual(["relation"]);
  });
});

describe("chance and the groups", () => {
  const trial = (text: string, part: "method" | "discussion") => {
    const [method, discussion] = HEADINGS[localeOf(text)];
    return trialIn(readSentences([heading(part === "method" ? method : discussion), paragraph(text)]));
  };
  it.each([
    "60 students were selected and randomly assigned to two groups.",
    "The sample was randomly assigned to two groups.",
    "Participants were selected from two schools and randomly assigned to one of two conditions.",
    "Forty students were chosen from the first year and then randomly divided into two groups.",
    "قُسم أفراد العينة بالطريقة العشوائية إلى مجموعتين.",
    "وُزعت العينة بصورة عشوائية على مجموعتين.",
    "The sample was randomly divided into an experimental and a control group.",
    "تم تقسيم العينة بطريقة عشوائية إلى مجموعتين تجريبية وضابطة.",
    "تم توزيع أفراد العينة بالطريقة العشوائية البسيطة إلى مجموعتين تجريبية وضابطة.",
    "تم اختيار 60 طالبًا وتوزيعهم عشوائيًا على مجموعتين.",
    "اختيرت شعبتان وعُينت إحداهما عشوائيًا مجموعة تجريبية.",
    "Participants were randomly allocated to an intervention group and a control group.",
    "We randomly assigned the 80 nurses to training or to a waiting list.",
    "The researcher randomly divided the students into two groups of 30.",
    "Half of the students were randomly assigned to the new method, and the other half to the usual method.",
    "Students who completed the pretest were randomly assigned to one of the two groups.",
    "Students who completed the questionnaire were randomly assigned to two groups.",
    "After the pretest, the children were assigned to the groups by drawing lots.",
    "The two classes were assigned to the conditions by tossing a coin.",
    "The two classes were randomly assigned to the experimental and the control condition.",
    "One class was randomly chosen as the experimental group and the other as the control group.",
    "Classes were randomly assigned to the new or the usual teaching.",
    "Patients were randomized to one of two treatments.",
    "Patients were randomised into two arms using a computer-generated list.",
    "The participants were divided into two equal groups using random numbers.",
    "The participants were split at random into two groups.",
    "Allocation to the groups was random.",
    "Assignment to the groups was random.",
    "The assignment of students to groups was done randomly.",
    "The design was a pretest-posttest design with random assignment to groups.",
    "A pretest-posttest control group design with random assignment was used.",
    "This study used a true experimental design with random assignment of students to two groups.",
    "The study was a randomised controlled trial with two arms.",
    "A randomized experiment was conducted with 60 students.",
    "The students were placed randomly into the two groups.",
    "Each participant was assigned by chance to one of the two methods.",
    "Lots were drawn to decide which class was the control group.",
    "A computer assigned each participant to one of the two conditions at random.",
    "Following Campbell (1963), students were randomly assigned to two groups.",
    "Students were matched on the pretest and then randomly assigned to the groups.",
    "Of the 70 students who agreed to take part, 35 were randomly assigned to each group.",
    "The groups were randomly formed.",
    "Participants were not told that they had been randomly assigned to groups.",
    "Because the classes could not be split, whole classes were randomly assigned to the two methods.",
    "No differences existed at the start, as the students had been randomly assigned to the groups.",
    "Random allocation was used to place students in the two groups.",
    "Randomization was carried out by a colleague who did not know the students.",
    "تم توزيع الطلاب عشوائيًا على المجموعتين التجريبية والضابطة.",
    "قام الباحث بتوزيع أفراد العينة عشوائيًا إلى مجموعتين متساويتين.",
    "قامت الباحثة بتقسيم الطالبات إلى مجموعتين بشكل عشوائي.",
    "وقد وُزع المشاركون بطريقة عشوائية على مجموعتي الدراسة.",
    "جرى توزيع المرضى على المجموعتين باستخدام القرعة.",
    "عُينت إحدى الشعبتين بالقرعة مجموعة تجريبية والأخرى مجموعة ضابطة.",
    "تم تعيين الشعبة الأولى عشوائيًا كمجموعة تجريبية والثانية كمجموعة ضابطة.",
    "تم التعيين العشوائي للطلاب على المجموعتين.",
    "اعتمدت الدراسة على التوزيع العشوائي للطلاب على مجموعتين.",
    "استُخدم التصميم التجريبي ذو المجموعتين مع التوزيع العشوائي.",
    "تكونت العينة من 60 طالبًا وزعوا عشوائيًا على مجموعتين.",
    "تكونت عينة الدراسة من 60 طالبًا تم تقسيمهم عشوائيًا إلى مجموعتين.",
    "اختيرت العينة قصديًا ثم وُزعت عشوائيًا على مجموعتين تجريبية وضابطة.",
    "اختيرت مدرستان، ووُزعت الفصول فيهما عشوائيًا على طريقتي التدريس.",
    "وبطريقة عشوائية تم تقسيم الطلاب إلى مجموعتين.",
    "أُجريت القرعة لتحديد المجموعة التجريبية والمجموعة الضابطة.",
    "وتم اختيار إحدى الشعبتين عشوائيًا لتكون المجموعة التجريبية والأخرى المجموعة الضابطة.",
    "خُصص كل طالب عشوائيًا لإحدى المجموعتين.",
    "هذه تجربة عشوائية محكمة شارك فيها 80 مريضًا.",
    "ونظرًا للتوزيع العشوائي للطلاب على المجموعتين كانت المجموعتان متكافئتين.",
    "وزع الباحث الطلبة على المجموعتين عشوائيا وفقا لكامبل (1963).",
    "تعذر تقسيم الفصول، فوُزعت الفصول كاملة عشوائيًا على الطريقتين.",
    "Students were randomly assigned.",
    "Pairs of students were formed by their pretest, and one of each pair was randomly assigned to the new method.",
    "Teachers were randomly assigned to use the site or not.",
    "Using a random number table, the students were assigned to either the control or the experimental group.",
    "The experimental and control groups were determined by drawing lots.",
    "Group membership was decided by the toss of a coin.",
    "Students were randomly placed in a class that used the site or in a class that did not.",
    "This was a true experiment with random assignment to conditions.",
    "حُددت المجموعة التجريبية والمجموعة الضابطة بالقرعة.",
    "استخدم الباحث طريقة القرعة في توزيع الطلاب على المجموعتين.",
    "تم توزيع الطلاب الذين اختيروا من المدرسة على مجموعتين عشوائيًا.",
    "تم تحديد المجموعة التجريبية والمجموعة الضابطة عشوائيًا.",
    "تم تحديد المجموعة التجريبية والمجموعة الضابطة بطريقة القرعة.",
    "The students were assigned to the two groups using a table of random numbers.",
    "Patients were randomised 1:1 to the intervention or the control group.",
    "Participants were assigned to the groups through simple random assignment.",
    "Students were divided into two groups by simple random sampling.",
    "وزع الباحث الطلاب عشوائيًا على مجموعتين.",
    "وزعت الباحثة أفراد العينة على مجموعتين بطريقة عشوائية.",
    "وزع الباحث أفراد العينة على البرنامجين عشوائيًا.",
    "قسم الباحث الطلاب إلى مجموعتين بالطريقة العشوائية البسيطة.",
    "تكونت عينة الدراسة من مجموعتين تجريبية وضابطة. وتم توزيع الطلاب عليهما عشوائيًا.",
    "قُسم الطلاب عشوائيًا إلى المجموعة الأولى والمجموعة الثانية.",
    "تم توزيع الصفوف عشوائيًا على طرق التدريس الثلاث.",
    "وُزع الطلاب عشوائيًا إلى مجموعة تدرس بالطريقة الجديدة وأخرى تدرس بالطريقة المعتادة.",
    "وُزع الطلاب عشوائيًا على الطريقة الجديدة والطريقة المعتادة.",
    "وُزع المرضى عشوائيًا على البرنامج التدريبي أو قائمة الانتظار.",
    "تم توزيع المرضى عشوائيًا لتلقي العلاج الجديد أو العلاج المعتاد.",
    "وُزع الطلاب عشوائيًا.",
    "وزع الباحث الطلاب عشوائيًا على الطريقة الجديدة والطريقة المعتادة.",
    "تم توزيع 60 معلمًا عشوائيًا على البرنامج التدريبي أو قائمة الانتظار.",
    "تم توزيع الطلاب المختارين عشوائيًا على مجموعتين.",
    "تم تعيين الطلاب المختارين عشوائيًا للمجموعة التجريبية والمجموعة الضابطة.",
    "تم تعيين الطلاب المختارين عشوائيًا لمجموعتين تجريبية وضابطة.",
    "تم توزيع الطلاب المختارين بطريقة عشوائية بسيطة على مجموعتين تجريبية وضابطة.",
    "تم توزيع الطلاب المختارين عشوائيًا حسب العمر على مجموعتين تجريبية وضابطة.",
    "اختيرت الشعب من مدرسة واحدة، ثم وُزعت عشوائيًا على الطريقة الجديدة أو المعتادة.",
  ])("decided who came into which group: %s", (sentence) => {
    expect(trial(sentence, "method")).toBe("random");
  });

  // One such sentence would otherwise silence every remark about a cause.
  it.each([
    "Students were divided into two groups by age, and the items were shown at random.",
    "وزع الباحث الاستبانة على الطلاب بشكل عشوائي.",
    "وزع الباحث الاستبانة عشوائيًا على الطلاب.",
    "يوضح الجدول توزيع أفراد العينة المختارة عشوائيًا حسب الجنس.",
    "يبين الجدول توزيع الطلاب المختارين بطريقة عشوائية حسب الكلية.",
    "وزعت الباحثة 150 استبانة على الطلاب بطريقة عشوائية.",
    "ثم وزع الباحث استبانة الدراسة على أفراد العينة بطريقة عشوائية.",
    "حُددت عينة الدراسة بالطريقة العشوائية البسيطة.",
    "وحدد الباحث عينة الدراسة بطريقة عشوائية من طلاب الجامعة.",
    "In experiments, participants are randomly assigned to groups, which was not the case here.",
    "An experimental design with random assignment gives stronger evidence of a cause.",
    "Causality is usually established through random assignment to groups.",
    "يعد التوزيع العشوائي للأفراد على المجموعات أساس البحث التجريبي.",
    "ومن مزايا التجارب توزيع المشاركين عشوائيًا على المجموعات.",
    "قام فريق البحث بتوزيع الاستبانات على الموظفين عشوائيًا.",
    "وزع الباحث الاستبانة عشوائيًا على طلاب المجموعتين.",
    "وزعت الباحثة رابط الاستبانة على المعلمين بطريقة عشوائية.",
    "تم تحديد حجم العينة ثم اختيرت عشوائيًا من المدارس.",
    "تم توزيع الاستبيان على عينة عشوائية من الموظفين.",
    "وقد تم تحديد أفراد العينة عشوائيًا من سجلات الكلية.",
    "The researcher distributed the questionnaires randomly to the students of the two classes.",
    "Links to the survey were sent at random to 300 customers.",
    "The schools were divided into three groups by size, and ten were chosen at random from each group.",
    "وُزعت الاستبانات على الكليات توزيعًا عشوائيًا.",
    "جرى توزيع أدوات الدراسة على أفراد العينة بصورة عشوائية.",
    "اختار الباحث أفراد الدراسة عشوائيًا ووزع عليهم الاستبانة.",
    "وُزع أفراد العينة حسب التخصص كما يبين الجدول.",
    "Experiments with random assignment are needed to show a cause.",
    "In an earlier experiment, students were randomly assigned to two groups (Smith, 2019).",
    "The residuals were randomly distributed around zero, so the method was suitable.",
    "وتحتاج دراسة السبب إلى تجربة بتوزيع عشوائي.",
    "يدل التوزيع العشوائي للبواقي على تحقق شرط الخطية.",
    "The lack of random assignment is a limitation.",
    "A causal claim requires random assignment to groups.",
    "The data were randomly split into a training set and a test set.",
    "قام سميث (2019) بتوزيع الطلاب عشوائيًا على مجموعتين.",
    "وُزعت أداة الدراسة عشوائيًا على طلاب من أربع شعب.",
    "A random sample of 120 students was drawn from the university.",
    "Students were randomly selected from three schools.",
    "120 students were chosen at random and divided into two groups by their gender.",
    "The sample was randomly selected and then divided into groups by age.",
    "The questionnaires were randomly distributed to the students of both groups.",
    "We randomly distributed 150 questionnaires among the employees.",
    "The items were presented in random order to each participant.",
    "The items of the scale were randomly assigned to two forms.",
    "Students were divided into three groups by their study year.",
    "The missing values were randomly distributed over the groups.",
    "Data were missing completely at random in both groups.",
    "The sample was randomly split into two halves for exploratory and confirmatory factor analysis.",
    "Students were not randomly assigned to the groups.",
    "It was not possible to assign students to the groups at random.",
    "The participants could not be randomly assigned to the groups.",
    "Without random assignment, the groups may differ in other ways.",
    "Because random assignment was not possible, the groups were compared at the start.",
    "Random assignment would allow a stronger claim.",
    "Only a study with random assignment can show a cause.",
    "Only when people are randomly assigned to groups can a cause be shown.",
    "If the students had been randomly assigned to groups, the result would say more.",
    "Future studies should randomly assign students to the two methods.",
    "In a true experiment, participants are randomly assigned to groups.",
    "Previous studies in which students were randomly assigned to groups found larger effects.",
    "Smith (2019) randomly assigned 60 students to two groups.",
    "Randomised controlled trials are the best way to show a cause.",
    "A randomised controlled trial is needed.",
    "Studies with random assignment find similar effects.",
    "A random intercept for each class was included in the model.",
    "The groups were formed by the school, and the sample was random.",
    "The random effects of the groups were estimated.",
    "The students were assigned to classes by the school, and we drew a random sample of each class.",
    "Teachers were not assigned at random to the schools.",
    "The study used a quasi-experimental design without random assignment.",
    "As nobody was assigned to groups by chance, the result shows no cause.",
    "The seats in the lecture hall were assigned at random during the exam.",
    "اختيرت عينة عشوائية من 120 طالبًا.",
    "تم اختيار أفراد العينة بالطريقة العشوائية البسيطة من ثلاث كليات.",
    "تم اختيار العينة عشوائيًا وتقسيمها إلى مجموعتين حسب النوع.",
    "وُزعت الاستبانات عشوائيًا على أفراد العينة.",
    "تم توزيع الاستبانة بطريقة عشوائية على الموظفين في المجموعتين.",
    "وتم توزيع 150 استبانة عشوائيًا على العاملين.",
    "اختير من كل قسم 20 طالبًا عشوائيًا.",
    "قُسمت العينة العشوائية إلى مجموعتين حسب العمر.",
    "لم يتم توزيع الطلاب عشوائيًا على المجموعتين.",
    "تعذر توزيع الطلاب عشوائيًا على المجموعات لأن الفصول كانت قائمة.",
    "ولا يمكن إثبات السبب دون توزيع عشوائي للأفراد على المجموعات.",
    "إن غياب التوزيع العشوائي من حدود الدراسة.",
    "وتوصي الدراسة بإجراء تجربة يوزع فيها الطلاب عشوائيًا على مجموعتين.",
    "وينبغي في الدراسات القادمة توزيع الطلاب عشوائيًا على مجموعتين.",
    "يتطلب إثبات السبب توزيع الأفراد عشوائيًا على مجموعتين.",
    "لو وُزع الطلاب عشوائيًا على المجموعتين لكانت النتيجة أقوى.",
    "في دراسة سابقة وُزع الطلاب عشوائيًا على مجموعتين.",
    "توزعت البواقي عشوائيًا حول الصفر.",
    "القيم المفقودة موزعة عشوائيًا بين المجموعات.",
    "قُسمت العينة عشوائيًا إلى نصفين لإجراء التحليل العاملي الاستكشافي والتوكيدي.",
    "استخدمت الدراسة المنهج شبه التجريبي لتعذر التوزيع العشوائي.",
    "التجربة العشوائية هي أفضل طريقة لإثبات السبب.",
    "وُزع الطلاب على المجموعات حسب درجاتهم، واختيرت من كل مجموعة عينة عشوائية.",
    "عُرضت الأسئلة بترتيب عشوائي على المجموعتين.",
    "Students were divided by gender, and the questionnaires were randomly distributed among them.",
    "The students were divided into two groups by age, and a coin was used in the lesson.",
    "تعذر تقسيم الفصول إلى مجموعات، ووُزعت الاستبانات عشوائيًا.",
    "The teachers were made to choose a random page of the book for both groups.",
    "وتوزع أفراد العينة على الكليات كما في الجدول، وسُحبت العينة عشوائيًا من المجموعات.",
    "This study did not involve random assignment to groups, so a cause cannot be shown.",
    "Two studies randomly assigned students to groups (Lee, 2020; Park, 2021).",
    "The order of the two tests was randomized for each group.",
    "The cases were randomly divided into two parts, and the model was fitted in each.",
    "والتوزيع العشوائي شرط أساسي للحكم على السبب.",
    "استخدم العتيبي (2020) التوزيع العشوائي للطلاب على مجموعتين.",
    "أُعدت الاستبانة ثم وُزعت عشوائيًا على الطلاب.",
    "بعد تحكيم أداة الدراسة وُزعت عشوائيًا على المعلمين.",
    "وُزعت 200 استبانة ورقية عشوائيًا على الطلاب.",
  ])("did not decide who of this study came into which group: %s", (sentence) => {
    expect(trial(sentence, "method")).not.toBe("random");
  });

  it("is not asked about when the method already denies it", () => {
    expect(trial("The study used an experimental design with a control group.", "method")).toBe("unclear");
    expect(trial("The study used an experimental design with a control group. The students were not assigned to the groups at random.", "method")).toBe(null);
  });

  it("is read where the study says what it did, and in the claim itself", () => {
    const assigned = "Students were randomly assigned to two groups (Smith, 2019).";
    expect(trial(assigned, "method")).toBe("random");
    expect(trial(assigned, "discussion")).toBe(null);
    // General words beside a claim silence nothing.
    const general = [heading("Discussion"), paragraph("Mean ease causes higher Mean satisfaction. Random assignment was used in the experiments of others to form the groups.")];
    expect(kinds(wideClaimsIn(general, null, [item("regression", "en")]))).toEqual(["model"]);
  });

  it("does not take a change of everybody for a difference between the groups", () => {
    const alike = item("before_after_groups", "en");
    const result = JSON.parse(JSON.stringify(alike.result)) as DataAnalysisResult;
    for (const t of result.tables) {
      const p = t.columns.findIndex((c) => c.key === "p");
      for (const row of t.rows) if (["groups", "times_groups"].includes(row.label.key)) row.cells[p] = 0.41;
    }
    const [claim] = wideClaimsIn([heading("Discussion"), paragraph("The new teaching led to higher scores after the course.")], null, [{ ...alike, result }]);
    expect(claim).toMatchObject({ kind: "cause", link: "groups", clear: false });
    expect(claim.key).not.toBe("effect:times");
  });
});

describe("what the person said of chance and the groups", () => {
  const LOTS: Record<Locale, string> = { en: "Students were randomly assigned to one of the two groups.", ar: "وُزع الطلاب عشوائيًا على المجموعتين." };
  /** What is said about the sentence when the person gave this answer for the data of all these results. */
  const found = (sentence: string, ids: string[], chance: ChanceRecord, method = "") => {
    const locale = localeOf(sentence);
    const items = ids.map((id) => item(id, locale)).map((i) => ({ ...i, result: { ...i.result, preparation: { ...i.result.preparation, chance } } }));
    return kinds(wideClaimsIn([heading(HEADINGS[locale][0]), paragraph(method), heading(HEADINGS[locale][1]), paragraph(sentence)], null, items));
  };
  const by = (...groups: string[]): ChanceRecord => ({ decided: true, groups, here: groups });
  const NOT: ChanceRecord = { decided: false, groups: null, here: [] };
  const NOWHERE: ChanceRecord = { decided: true, groups: null, here: [] };
  const TAUGHT = { en: "The new teaching led to higher scores after the course.", ar: "أدت طريقة التدريس إلى ارتفاع التحصيل البعدي." };

  it.each(["en", "ar"] as const)("lets the groups that chance formed speak of an effect, also where the method is silent, in %s", (locale) => {
    const teaching = locale === "ar" ? NAMES.Teaching : "Teaching";
    expect(found(TAUGHT[locale], ["before_after_groups"], by(teaching))).toEqual([]);
    expect(found(TAUGHT[locale], ["before_after_groups"], NOWHERE)).toEqual([]);
    expect(claims(TAUGHT[locale], ["before_after_groups"])).toHaveLength(1);
  });

  it.each(["en", "ar"] as const)("counts before the method: after a no the words of the method do not help, in %s", (locale) => {
    expect(kinds(claims(TAUGHT[locale], ["before_after_groups"], LOTS[locale]))).toEqual([]);
    expect(found(TAUGHT[locale], ["before_after_groups"], NOT, LOTS[locale])).toEqual(["groups"]);
    // An experiment without a word on the groups is no open question any more.
    expect(kinds(claims(TAUGHT[locale], ["before_after_groups"], locale === "ar" ? "استخدمت الدراسة المنهج التجريبي." : "There was a control group."))).toEqual(["groups, unclear"]);
    expect(found(TAUGHT[locale], ["before_after_groups"], NOT, locale === "ar" ? "استخدمت الدراسة المنهج التجريبي." : "There was a control group.")).toEqual(["groups"]);
  });

  it("speaks only for its own column, where words in the method speak for all of them", () => {
    const sentences: [string, string, string][] = [["Gender causes differences in satisfaction.", "welch", "groups"], ["Mean ease causes higher Mean satisfaction.", "regression", "model"]];
    for (const [sentence, id, link] of sentences) {
      expect(kinds(claims(sentence, [id], LOTS.en)), sentence).toEqual([]);
      expect(found(sentence, [id], { ...by("Teaching"), here: [] }, LOTS.en), sentence).toEqual([link]);
    }
    expect(found("Study year causes differences in satisfaction.", ["two_way"], by("Study year"))).toEqual([]);
    expect(found("Study year causes differences in satisfaction.", ["two_way"], by("Gender"))).toEqual(["groups"]);
  });

  it("holds for a correlation with such a column too, but not for the others", () => {
    expect(found("Mean ease causes higher Mean satisfaction.", ["correlation"], by("Mean ease"))).toEqual([]);
    expect(found("Ease affects satisfaction.", ["correlation"], by("Mean ease"))).toEqual([]);
    expect(found("Ease affects satisfaction.", ["correlation"], by("Mean interaction"))).toEqual(["relation"]);
    expect(found("Ease affects satisfaction.", ["correlation"], NOWHERE)).toEqual(["relation"]);
  });

  it("does not turn a test that found nothing into an effect", () => {
    const sentence = "More interaction led to higher satisfaction.";
    const [weak] = claims(sentence, ["regression"]);
    expect(weak).toMatchObject({ link: "model", clear: false });
    expect(found(sentence, ["regression"], by("Mean interaction"))).toEqual(["model"]);
    // Another result finds it, so there is an effect to speak of.
    const chance = by("Mean interaction");
    const other = JSON.parse(JSON.stringify(item("correlation", "en")).split("Mean ease").join("Mean interaction")) as AnalysisItem;
    const both = [item("regression", "en"), other].map((i) => ({ ...i, result: { ...i.result, preparation: { ...i.result.preparation, chance } } }));
    expect(wideClaimsIn([heading("Discussion"), paragraph(sentence)], null, both)).toEqual([]);
    // To name the effect that was looked for is no claim.
    expect(found("The effect of interaction on satisfaction was small.", ["regression"], by("Mean interaction"))).toEqual([]);
  });

  it.each([
    ["After controlling for ease, the study year led to higher satisfaction.", "ancova", "Study year"],
    ["At the same level of ease, the study year led to higher satisfaction.", "ancova", "Study year"],
    ["The study year, with ease held constant, led to higher satisfaction.", "ancova", "Study year"],
    ["بعد ضبط سهولة الاستخدام، أدت السنة الدراسية إلى رضا أعلى عن الموقع.", "ancova", "السنة الدراسية"],
    ["Regardless of gender, the study year led to higher satisfaction.", "two_way", "Study year"],
    ["When interaction was high, ease led to higher satisfaction.", "moderation", "Mean ease"],
  ])("does not take another column of the sentence for the cause: %s", (sentence, id, formed) => {
    expect(found(sentence, [id], by(formed))).toEqual([]);
    // Without the answer it is a claim, and so is the same about the other column alone.
    expect(claims(sentence, [id])).toHaveLength(1);
    expect(found("Mean ease led to higher satisfaction.", ["ancova"], by("Study year"))).toEqual(["model"]);
  });

  it("goes on to the next word of cause, and past the words for a mere effect", () => {
    expect(found("The study year led to higher satisfaction, and ease led to higher satisfaction.", ["ancova"], by("Study year"))).toEqual(["model"]);
    const beside = ["two_way", "correlation"];
    expect(found("Ease affects satisfaction.", beside, by("Study year"))).toEqual(["relation"]);
    expect(found("Whatever the ease, the study year affects satisfaction.", beside, by("Study year"))).toEqual([]);
    expect(found("Whatever the ease, the study year affects satisfaction.", beside, by("Gender"))).toEqual(["relation"]);
    // The same where no column holds the groups.
    expect(found("Whatever the ease, the study year affects satisfaction.", beside, NOWHERE)).toEqual([]);
    expect(found("Ease affects satisfaction.", beside, NOWHERE)).toEqual(["relation"]);
    // Two columns that have nothing to do with those of the experiment are a claim of their own.
    const chance = by("Study year");
    const apart = JSON.parse(JSON.stringify(item("correlation", "en")).split("Mean satisfaction").join("Reading score")) as AnalysisItem;
    const both = [item("two_way", "en"), apart].map((i) => ({ ...i, result: { ...i.result, preparation: { ...i.result.preparation, chance } } }));
    expect(kinds(wideClaimsIn([heading("Discussion"), paragraph("Ease affects the reading score, and the study year affects satisfaction.")], null, both))).toEqual(["relation"]);
  });

  it("names the columns that chance formed only where a result finds something", () => {
    const effects = (id: string, chance?: ChanceRecord) => {
      const one = item(id, "en");
      return effectsIn({ ...one, result: { ...one.result, preparation: { ...one.result.preparation, ...(chance && { chance }) } } });
    };
    expect(effects("ancova", by("Study year"))).toEqual(["Study year"]);
    expect(effects("welch", by("Gender"))).toEqual([]);
    expect(effects("regression", by("Mean ease", "Mean interaction"))).toEqual(["Mean ease"]);
    // Growth has no two columns that a sentence could join, and its finding on the group counts all the same.
    expect(effects("growth", by("girl"))).toEqual(["girl"]);
    // No test of two columns alone is no test that found nothing.
    expect(effects("importance", by("Mean ease"))).toEqual(["Mean ease"]);
    expect(effects("regression", NOT)).toEqual([]);
    expect(effects("regression")).toEqual([]);
  });

  it("knows a column that the result names only by an answer", () => {
    const asked = (id: string, columns: string[], chance: ChanceRecord) => {
      const one = item(id, "en");
      return { ...one, made: { work: { columns }, request: {}, followUp: null } as unknown as AnalysisItem["made"], result: { ...one.result, preparation: { ...one.result.preparation, chance } } };
    };
    const said = (sentence: string, one: AnalysisItem) => wideClaimsIn([heading("Discussion"), paragraph(sentence)], null, [one]);
    // "girl" is all that this result says of the second column of its file.
    const nested = asked("nested", ["child", "sex", "age", "distance"], by("sex"));
    expect(effectsIn(nested)).toEqual(["sex"]);
    expect(said("After controlling for age, sex led to a larger distance.", nested)).toEqual([]);
    expect(said("Age led to a larger distance.", nested)).toHaveLength(1);
    // Another column of this kind stays unknown, as without an answer.
    expect(said("Sex led to a larger distance.", asked("nested", ["child", "sex", "age", "distance"], by("age")))).toEqual([]);
    expect(effectsIn(asked("growth", ["sex", "age8"], by("sex")))).toEqual(["sex"]);
    // Where the test found nothing, there is no effect to speak of.
    const weak = asked("regression", ["Gender"], by("Gender"));
    expect(effectsIn(weak)).toEqual([]);
    expect(said("Gender led to higher satisfaction.", weak)).toMatchObject([{ names: expect.arrayContaining(["Gender", "Mean satisfaction"]), clear: false }]);
  });

  it("goes with the claim, so that the reason can say it", () => {
    const [no] = wideClaimsIn([heading("Discussion"), paragraph(TAUGHT.en)], null, [item("before_after_groups", "en")].map((i) => ({ ...i, result: { ...i.result, preparation: { ...i.result.preparation, chance: NOT } } })));
    expect(no).toMatchObject({ chance: { decided: false, groups: null }, unclear: false });
    expect(claims(TAUGHT.en, ["before_after_groups"])[0]).not.toHaveProperty("chance");
  });
});

describe("a cause beside a correlation alone", () => {
  const workload = (locale: Locale) => {
    const names = locale === "en" ? { "Mean ease": "Workload", "Mean satisfaction": "Job satisfaction", "Mean interaction": "Age" } : { "سهولة الاستخدام": "عبء العمل", "الرضا عن الموقع": "الرضا الوظيفي", التفاعل: "العمر" };
    const one = item("correlation", locale);
    return { ...one, result: JSON.parse(Object.entries(names).reduce((t, [a, b]) => t.split(JSON.stringify(a)).join(JSON.stringify(b)), JSON.stringify(one.result))) as DataAnalysisResult };
  };
  const beside = (sentence: string) => {
    const locale = localeOf(sentence);
    return kinds(wideClaimsIn([heading(HEADINGS[locale][1]), paragraph(sentence)], null, [workload(locale)]));
  };
  it.each([
    "The influence of workload on job satisfaction goes beyond that of age.",
    "Workload leads to a lower share of satisfied nurses, so job satisfaction falls.",
    "Workload affects job satisfaction, and neither age nor experience changes this.",
    "It would be a mistake to ignore that workload affects job satisfaction.",
    "Several factors including workload affected job satisfaction in our analysis.",
    "This study shows what affects job satisfaction: workload.",
    "يؤثر عبء العمل في الرضا الوظيفي، ويتجاوز أثره أثر العمر.",
    "ومن الخطأ إهمال ذلك، فعبء العمل يؤثر في الرضا الوظيفي.",
    "نجحت الدراسة في إثبات أن عبء العمل يؤثر في الرضا الوظيفي.",
    "Workload is what causes low job satisfaction.",
    "It is fair to say that workload affects job satisfaction.",
    "It is never too far to say it plainly: workload causes low job satisfaction.",
    "Dropping staff leads to more workload in the model wards, and workload lowers job satisfaction.",
    "The analysis including all wards shows that workload affects job satisfaction.",
    "وتوصلت الدراسة إلى إثبات أن عبء العمل يؤدي إلى انخفاض الرضا الوظيفي، وهذا يتطلب خطة جديدة.",
    "ويؤثر عبء العمل في الرضا الوظيفي حتى لو كان العمر متقاربًا.",
    "ومن الخطأ القول إن العمر مهم، فعبء العمل هو ما يؤثر في الرضا الوظيفي.",
    "Neither age nor experience matters, but workload affects job satisfaction.",
    "It would be wrong to say that age matters; workload affects job satisfaction.",
    "To say it in one line: workload causes low job satisfaction, and this goes beyond what we expected.",
    "The claim that workload affects job satisfaction is supported by our data, and this requires a new plan.",
    "To conclude that workload affects job satisfaction is right, and the hospital will need more staff.",
    "It is wrong to assume that pay matters most when workload affects job satisfaction so strongly.",
    "إن القول بأن عبء العمل يؤثر في الرضا الوظيفي صحيح، وهذا يتطلب خطة جديدة.",
    "ومن الخطأ أن نتجاهل أن عبء العمل يؤثر في الرضا الوظيفي.",
  ])("is still found: %s", (sentence) => {
    expect(beside(sentence)).toEqual(["relation"]);
  });
  it.each([
    "It would be wrong to say that workload causes low job satisfaction.",
    "It is premature to conclude that workload affects job satisfaction.",
    "To claim that workload causes low job satisfaction goes beyond these data.",
    "Any claim that workload affects job satisfaction would need an experiment.",
    "Neither workload nor age affects job satisfaction.",
    "من الخطأ القول إن عبء العمل يؤثر في الرضا الوظيفي.",
    "من غير الصحيح أن عبء العمل يؤثر في الرضا الوظيفي.",
    "والقول بأن عبء العمل يؤثر في الرضا الوظيفي يتجاوز حدود هذه البيانات.",
    "إثبات أن عبء العمل يؤثر في الرضا الوظيفي يحتاج إلى تجربة.",
  ])("is taken back: %s", (sentence) => {
    expect(beside(sentence)).toEqual([]);
  });
});

describe("everybody", () => {
  it.each([
    "These results apply to every student in the country.",
    "The findings can be generalised to all students.",
    "These findings hold for everyone.",
    "This can be generalized to all schools.",
    "These results represent the whole country.",
    "The results apply not only to our sample but to all students in the country.",
    "The sample was not large, but the results apply to all teachers.",
    "Ease of use raises satisfaction for every student in the country.",
    "Higher ease goes with higher satisfaction for all users everywhere.",
    "تنطبق هذه النتائج على كل طالب في الدولة.",
    "يمكن تعميم هذه النتائج على جميع الطلاب.",
    "وتسري هذه النتائج على الجميع.",
    "نتائج هذه الدراسة قابلة للتعميم على كافة المعلمين.",
    "وهذه النتائج لا تقتصر على العينة بل تنطبق على جميع الطلاب في المملكة.",
    "يمكن تعميم النتائج على المجتمع السعودي بأكمله.",
    "ترفع سهولة الاستخدام الرضا عن الموقع لدى كل طالب في الدولة.",
    "Although the sample was small, the results apply to all students in the country.",
    "The results apply to all students of the country without exception.",
    "The relationship between ease and satisfaction applies to people all over the world.",
    "The model applies to users in every culture and to all societies.",
    "على الرغم من صغر العينة، تنطبق النتائج على جميع الطلاب في الدولة.",
    "Although the sample was not large, the results apply to all students in the country.",
    "The results apply to all students because our sample is large.",
    "توصلت الدراسة إلى نتائج مهمة، وتنطبق على جميع الطلاب في الدولة.",
    "تعبر هذه النتائج عن جميع مستخدمي المواقع.",
    "تنطبق هذه العلاقة على البشر كافة.",
  ])("is spoken of in: %s", (sentence) => {
    expect(kinds(claims(sentence, ["regression"]))).toEqual(["everyone"]);
  });

  it.each([
    // Denied, doubted or advised.
    "The results cannot be generalised to all students.",
    "The findings may not apply to every student in the country.",
    "The results apply to all students only if the sample was drawn at random.",
    "Future studies should test the results with all kinds of users.",
    "يصعب تعميم هذه النتائج على كل الطلاب.",
    "لا نعرف إن كانت النتائج تصلح لجميع الجامعات.",
    // The people of the study, or one place.
    "The results apply to all participants.",
    "The findings reflect the views of all students in the two groups.",
    "These results apply to all students of this university.",
    "تنطبق النتائج على جميع أفراد عينة الدراسة.",
    "يمكن تعميم النتائج على جميع أفراد مجتمع الدراسة.",
    "تنطبق النتائج على جميع طلاب جامعة النيل.",
    // Not about whom the results hold for.
    "The results hold for all three models.",
    "The results held in all schools.",
    "The results are useful for all teachers.",
    "The questionnaire was sent to all students in the country.",
    "Every student in the country has a phone, so ease and satisfaction matter.",
    "تم تعميم الاستبانة على جميع المدارس.",
    "توصي الدراسة بتعميم التجربة على جميع المدارس في الدولة.",
    "تتفق هذه النتائج مع دراسات من جميع أنحاء العالم.",
    // Results that are useful to all, and people who took part.
    "These findings represent a useful step for all teachers who work with such sites.",
    "The results apply to all students who completed the survey.",
    "The results represent all teachers of the three schools.",
    "Ease and satisfaction were higher than the average of all students in the country.",
    "تمثل هذه النتائج إضافة مهمة لجميع المعلمين.",
    "تنطبق هذه النتائج على جميع طلاب جامعتنا.",
    "تنطبق النتائج على جميع معلمي المدارس الثلاث.",
    "Ease can raise satisfaction for every student in the country.",
    "The results apply to all students if they use the same site.",
    "The results apply to all students in the country, if they use the same site.",
    "Do these results apply to every student in the country?",
    // One relationship can hold in all groups of a table, and in all countries of a study that was made in several.
    "The relationship between ease and satisfaction applies to all students.",
    "The relationship between ease and satisfaction holds in all countries.",
    "Ease was related to satisfaction in all countries.",
    "ينطبق النموذج على جميع الطلاب.",
  ])("is not spoken of in: %s", (sentence) => {
    expect(claims(sentence, ["regression", "correlation"])).toEqual([]);
  });

  const COUNTRY = "These results apply to every student in the country.";
  it.each([
    [0, COUNTRY, "The population was all students in the country, and a random sample was drawn from it."],
    [1, COUNTRY, "The population was all students in the country."],
    [1, COUNTRY, "The population was 2,400 students. A random sample of 131 students was drawn."],
    [0, "The findings can be generalised to all students.", "The population was 2,400 students. A random sample of 131 students was drawn."],
    [1, "The findings can be generalised to all teachers.", "The population was 2,400 students. A random sample of 131 students was drawn."],
    [0, COUNTRY, "The population was all students of the public universities, and a random sample was drawn from it."],
    [0, "The findings can be generalised to all teachers.", "The study covered the entire population of 240 teachers."],
    [0, "Because the sample was drawn at random, the results apply to every student in the country.", ""],
    [1, "Because the sample was drawn at random, the results apply to every student in the country.", "A random sample was drawn from the students of this university."],
    [0, COUNTRY, "A random sample of 131 students was drawn from all students in the country."],
    [0, COUNTRY, "The students were chosen with a table of random numbers from the register of all students in the country."],
    [0, COUNTRY, "A random sample was drawn from all students in the country, and no student refused."],
    [0, "Because the sample was drawn at random, the results apply to every student in the country.", "A random sample was drawn from all students in the country by the department of statistics."],
    [1, COUNTRY, "A random sample of all students in the country was not possible."],
    [1, COUNTRY, "The sample was not drawn at random from all students in the country."],
    [1, COUNTRY, "Smith (2019) drew a random sample from all students in the country."],
    [1, COUNTRY, "The population was all students of the schools in this city, and a random sample was drawn from it."],
    [1, COUNTRY, "A random sample of 131 students was drawn from all students of the school."],
    [0, "تنطبق هذه النتائج على كل طالب في الدولة.", "اختيرت عينة عشوائية من جميع الطلاب في الدولة."],
    [0, "تنطبق هذه النتائج على كل طالب في الدولة.", "اختير الطلاب بالقرعة من جميع طلاب الدولة."],
    [0, "تنطبق هذه النتائج على كل طالب في الدولة.", "تكون مجتمع الدراسة من جميع طلاب الجامعات في الدولة، واختيرت منهم عينة عشوائية."],
    [1, "تنطبق هذه النتائج على كل طالب في الدولة.", "تكون مجتمع الدراسة من (2400) طالب، واختيرت منهم عينة عشوائية."],
  ])("gives %i when the method says who was drawn by chance: %s With the method: %s", (count, sentence, method) => {
    expect(claims(sentence, ["regression"], method)).toHaveLength(count);
  });
});

describe("where a claim stands", () => {
  const sentence = "These results apply to every student in the country.";
  const under = (title: string, chapter: Chapter | null = null) => wideClaimsIn([heading(title), paragraph(sentence)], chapter, [item("regression", "en"), item("welch", "en")]);
  it("counts in the parts that speak of the results of this study", () => {
    for (const title of ["Abstract", "Results", "Discussion", "Conclusion", "Recommendations"]) expect(under(title), title).toHaveLength(1);
    for (const title of ["Method", "Introduction", "Previous studies", "Hypotheses"]) expect(under(title), title).toEqual([]);
  });

  const chapter: Chapter = {
    ...NEW_CHAPTER,
    hypotheses: [
      { id: "a", text: "Ease goes with satisfaction", kind: "research", comment: "", results: [newLink("regression")] },
      { id: "b", text: "Ease leads to satisfaction for women and men", kind: "research", comment: "A first line.\nThe findings hold for everyone.", results: [newLink("welch")] },
    ],
  };
  it("names the result of its hypothesis, also for what the person wrote in the chapter", () => {
    const lines = [heading("Hypotheses"), paragraph("H1: Ease goes with satisfaction."), paragraph("H2: Ease leads to satisfaction for women and men."), heading("Results of hypothesis 2"), paragraph(sentence)];
    const found = wideClaimsIn(lines, chapter, [item("regression", "en"), item("welch", "en")]);
    expect(found.map((c) => [c.item.id, c.said.text])).toEqual([["welch", sentence], ["welch", "The findings hold for everyone."]]);
    // Without the file, only the chapter speaks.
    expect(wideClaimsIn(null, chapter, [item("welch", "en")])).toHaveLength(1);
    expect(wideClaimsIn(null, null, [item("welch", "en")])).toEqual([]);
  });
  it("is not a hypothesis that is told again", () => {
    expect(claims("The hypothesis was: Ease leads to satisfaction for women and men.", ["regression"], "", chapter).filter((c) => c.kind === "cause")).toEqual([]);
    expect(claims("Ease leads to satisfaction for women and men.", ["regression"], "", chapter).filter((c) => c.kind === "cause")).toEqual([]);
    expect(claims("Ease leads to satisfaction.", ["regression"], "", chapter).filter((c) => c.kind === "cause")).toHaveLength(1);
  });
  it("tells how many people only where the rows of the result are people", () => {
    const people = (id: string) => claims(sentence, [id]).map((c) => c.kind === "everyone" && c.people);
    expect(people("regression")).toEqual([(sample as unknown as Record<string, DataAnalysisResult>).regression.rowsUsed]);
    // 27 children who were measured four times.
    expect(people("nested")).toEqual([null]);
    const again = item("regression", "en");
    again.result.preparation = { ...again.result.preparation, design: { rows: "times", unit: "Name", units: 60, shared: 120 } };
    expect(wideClaimsIn([heading("Discussion"), paragraph(sentence)], null, [again])).toMatchObject([{ people: null }]);
    // Results of people come first. Months, and studies of others, say nothing about whom a sample stands for.
    expect(claims(sentence, ["nested", "before_after_groups"]).map((c) => c.item.id)).toEqual(["before_after_groups"]);
    for (const id of ["trend_change", "studies_events"]) {
      expect(people(id)).toEqual([]);
      const about = { ...chapter, hypotheses: [{ ...chapter.hypotheses[0], comment: sentence, results: [newLink(id)] }] };
      expect(wideClaimsIn(null, about, [item(id, "en")])).toEqual([]);
    }
  });
  it("speaks of the result with the most people, and of one sentence only once", () => {
    const counts = (sample as unknown as Record<string, DataAnalysisResult>);
    expect(counts.regression.rowsUsed).toBeGreaterThan(counts.before_after_groups.rowsUsed);
    for (const ids of [["regression", "before_after_groups"], ["before_after_groups", "regression"]]) expect(claims(sentence, ids).map((c) => c.item.id)).toEqual(["regression"]);
    const written = { ...chapter, hypotheses: [{ ...chapter.hypotheses[0], comment: sentence }] };
    expect(under("Discussion", written)).toHaveLength(1);
  });
  it("leaves a text alone that goes on for pages without a full stop", () => {
    expect(claims(`${"and so on ".repeat(20)}${sentence}`, ["regression"])).toHaveLength(1);
    expect(claims(`${"and so on ".repeat(400)}${sentence}`, ["regression"])).toEqual([]);
  });
  it("needs a result", () => {
    expect(claims(sentence, [])).toEqual([]);
  });
});

describe("the chapter that the app writes", () => {
  it.each(["en", "ar"] as const)("claims nothing too wide about any result, in %s", (locale) => {
    const title = { en: "Discussion", ar: "مناقشة النتائج" }[locale];
    let sentences = 0;
    for (const [id, result] of Object.entries(sample)) {
      const items = [{ ...item("regression", "en"), id, result: result as unknown as DataAnalysisResult }];
      const { blocks = [] } = buildChapter({ ...NEW_CHAPTER, before: [newLink(id)] }, itemsIn(items, NO_WORDS, locale), {} as Look, locale);
      const lines = blocks.flatMap((b) => (b.type === "text" ? b.text.split("\n").map(paragraph) : []));
      sentences += lines.length;
      expect(wideClaimsIn([heading(title), ...lines], null, items).map((c) => c.said.text), id).toEqual([]);
    }
    expect(sentences).toBeGreaterThan(500);
  });
});
