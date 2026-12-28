import { describe, expect, it } from "vitest";
import type { DataAnalysisResult, PlanLine } from "../types/dataAnalysis";
import type { Look } from "../look";
import { NEW_CHAPTER, newLink, type Chapter } from "./chapter";
import { buildChapter } from "./chapterReport";
import type { AnalysisItem } from "./outputs";
import sample from "./testData/sampleResults.json";
import { itemsIn, NO_WORDS } from "./thesisWords";
import { wideClaimsIn, type WideClaim } from "./wideClaims";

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
    ["correlation", "What causes satisfaction is still open, and ease is one candidate."],
    ["regression", "أدت إضافة سهولة الاستخدام إلى النموذج إلى تحسن التنبؤ بالرضا عن الموقع."],
    // About how the work was done.
    ["regression", "Ease was included because of its relation with satisfaction."],
    ["regression", "Satisfaction was the reason for asking about ease of use."],
    ["regression", "The missing answers on ease are due to a fault that also hit satisfaction."],
    ["regression", "The cause of the lower ease score is an item that is also part of satisfaction."],
    ["regression", "تم اختيار سهولة الاستخدام بسبب علاقتها بالرضا عن الموقع."],
    ["regression", "كان الرضا عن الموقع سببًا في اختيار سهولة الاستخدام متغيرًا مستقلًا."],
    ["regression", "السبب في انخفاض الرضا عن الموقع هو غير معروف، وسهولة الاستخدام أحد الاحتمالات."],
    // The usual name of a difference between groups.
    ["welch", "Differences in satisfaction due to gender were found."],
    ["welch", "توجد فروق دالة في الرضا عن الموقع تعود إلى النوع."],
    // A map of causes is drawn by the person, and the app counts under it.
    ["cause_map", "Mean ease causes higher Mean satisfaction."],
    ["correlation,cause_map", "Mean ease causes higher Mean satisfaction."],
    // No relationship was tested between two columns that the same people filled in at two times.
    ["paired", "Ease leads to interaction."],
  ])("is not found beside %s: %s", (ids, sentence) => {
    expect(claims(sentence, ids.split(","))).toEqual([]);
  });

  it("rests on the finding about the two columns, and not on their correlation", () => {
    const [claim] = claims("Mean ease causes higher Mean satisfaction.", ["correlation", "regression"]);
    expect(claim).toMatchObject({ kind: "cause", item: { id: "regression" }, key: "factor:V17", names: ["Mean ease", "Mean satisfaction"] });
  });

  const EN = "The new teaching led to higher scores after the course.";
  const AR = "أدت طريقة التدريس إلى ارتفاع التحصيل البعدي.";
  it.each([
    [[], EN, "Students were randomly assigned to two groups."],
    [[], EN, "We assigned 40 students by lot to a control group and a teaching group."],
    [[], EN, "This was a randomized controlled trial."],
    [[], AR, "وُزع الطلاب عشوائيًا على مجموعتين: تجريبية وضابطة."],
    [[], AR, "تم تقسيم المشاركين إلى مجموعتين بطريقة عشوائية."],
    [["groups, unclear"], EN, "The study used an experimental design with a control group."],
    [["groups, unclear"], AR, "استخدمت الدراسة المنهج التجريبي."],
    [["groups"], EN, "Students were not randomly assigned to the groups."],
    [["groups"], EN, "The study used a quasi-experimental design with a control group."],
    [["groups"], EN, "The questionnaire was sent to a random sample of 90 students."],
    [["groups"], EN, "Future studies should assign students to the groups at random."],
    [["groups"], AR, "استخدمت الدراسة المنهج شبه التجريبي."],
    [["groups"], AR, "وُزعت الاستبانة على مجموعة عشوائية من الطلاب."],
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
  });

  it("stays a relationship beside a correlation, whatever the method says about groups", () => {
    expect(kinds(claims("Mean ease causes higher Mean satisfaction.", ["correlation"], "Students were randomly assigned to two groups."))).toEqual(["relation"]);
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
