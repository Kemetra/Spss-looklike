import { describe, expect, it } from "vitest";
import { reasonOf } from "../i18n/thesisWording";
import type { Look } from "../look";
import type { ChanceRecord, DataAnalysisResult, PlanLine } from "../types/dataAnalysis";
import type { Made } from "./analysisChoices";
import { NEW_CHAPTER, type Chapter } from "./chapter";
import { buildChapter } from "./chapterReport";
import type { AnalysisItem, OutputItem } from "./outputs";
import sample from "./testData/sampleResults.json";
import { checkWording, type Remark, type Wording } from "./thesisWording";

/** Real results of the app on invented answers about a made-up library site, under the names of each language. */
const NAMES = {
  ar: { "Mean ease": "سهولة الاستخدام", "Mean satisfaction": "الرضا عن الموقع", Gender: "النوع", Female: "أنثى", Male: "ذكر", "Study year": "السنة الدراسية" },
  en: { "Mean ease": "Ease of use", "Mean satisfaction": "Satisfaction with the site" },
};
type Locale = keyof typeof NAMES;
const resultOf = (id: string, locale: Locale) =>
  JSON.parse(Object.entries(NAMES[locale]).reduce((text, [from, to]) => text.split(JSON.stringify(from)).join(JSON.stringify(to)), JSON.stringify((sample as Record<string, unknown>)[id]))) as DataAnalysisResult;

/** The same result before eleven people were left out. */
function before(result: DataAnalysisResult, table: string, cells: Record<string, number>): DataAnalysisResult {
  const old = structuredClone({ ...result, rowsUsed: 131, rowsTotal: 131 });
  const t = old.tables.find((x) => x.id === table)!;
  for (const [key, value] of Object.entries(cells)) t.rows[0].cells[t.columns.findIndex((c) => c.key === key)] = value;
  return old;
}
const item = (id: string, result: DataAnalysisResult, earlier?: DataAnalysisResult) =>
  ({ id, kind: "analysis", title: null, addedAt: "", aiDraft: null, made: null, result, ...(earlier && { earlier: [{ result: earlier, made: null, aiDraft: null, replacedAt: "" }] }) }) as AnalysisItem;

const TEXTS = {
  ar: ["توجد علاقة موجبة بين سهولة الاستخدام والرضا عن الموقع", "توجد فروق في الرضا عن الموقع بين الذكور والإناث", "توجد فروق في الرضا عن الموقع تبعًا للسنة الدراسية", "يتأثر الرضا عن الموقع بعدد الزيارات في الأسبوع"],
  en: ["There is a positive relationship between ease of use and satisfaction with the site", "Satisfaction with the site differs between women and men", "Satisfaction with the site differs by study year", "Satisfaction with the site depends on the number of visits in a week"],
};
function study(locale: Locale): { chapter: Chapter; items: OutputItem[] } {
  const [r, t, f] = ["correlation", "welch", "anova"].map((id) => resultOf(id, locale));
  const items = [
    item("r", r, before(r, "correlation_pairs", { r: 0.4712, ci_low: 0.32, ci_high: 0.59, n: 131 })),
    item("t", t, before(t, "t_test", { t: 2.4631, p: 0.0152, df: 128.4 })),
    item("f", f),
  ];
  const links = [["r"], ["t"], ["f"], []];
  const hypotheses = TEXTS[locale].map((text, i) => ({ id: `h${i}`, text, kind: "research" as const, comment: "", results: links[i].map((itemId) => ({ itemId, findings: null, expected: i === 0 ? (1 as const) : null, skip: [] })) }));
  return { chapter: { ...NEW_CHAPTER, feminine: true, hypotheses }, items };
}

/** "# " starts a chapter and "## " a smaller heading; every other line is a paragraph. */
const linesOf = (text: string): PlanLine[] =>
  text.split("\n").flatMap((raw) => {
    const [, marks, said] = /^(#*)\s*(.*)$/.exec(raw.trim())!;
    return said ? [{ text: said, level: marks.length || null, bold: false, table: false }] : [];
  });

const CLEAN = {
  ar: `
# ملخص الدراسة
هدفت الدراسة إلى التعرف على أثر سهولة الاستخدام في الرضا عن الموقع. تكونت عينة الدراسة من (120) طالبًا وطالبة. وتوصلت الدراسة إلى قبول الفرضيتين الأولى والثالثة، ورفض الفرضية الثانية.
# الفصل الأول: مدخل الدراسة
## فرضيات الدراسة
الفرضية الأولى: ${TEXTS.ar[0]}.
الفرضية الثانية: ${TEXTS.ar[1]}.
الفرضية الثالثة: ${TEXTS.ar[2]}.
الفرضية الرابعة: ${TEXTS.ar[3]}.
# الفصل الثاني: الإطار النظري والدراسات السابقة
أظهرت دراسة سابقة أن سهولة الاستخدام تؤدي إلى الرضا عن الموقع لدى عينة من (340) طالبًا، وبلغ معامل الارتباط 0.47.
# الفصل الثالث: منهج الدراسة وإجراءاتها
## عينة الدراسة
تكون مجتمع الدراسة من (2400) طالب. وطُبقت الأداة على عينة استطلاعية من (30) طالبًا.
وُزعت الاستبانة على عينة عشوائية من (131) طالبًا.
استُبعدت 11 استمارة غير مكتملة، فأصبح عدد أفراد العينة (120).
## الأساليب الإحصائية
استُخدم معامل ارتباط بيرسون، واختبار ت لعينتين مستقلتين، وتحليل التباين الأحادي.
# الفصل الرابع: نتائج الدراسة
## نتائج الفرضية الأولى
لاختبار صحة الفرضية الأولى حُسب معامل ارتباط بيرسون. وتبين وجود علاقة موجبة بين سهولة الاستخدام والرضا عن الموقع، ر(118) = 0.505. وبذلك تُقبل الفرضية.
## نتائج الفرضية الثانية
لم تظهر فروق دالة بين الذكور والإناث في الرضا عن الموقع، ت(111.71) = 0.21، فلم تتحقق الفرضية الثانية.
## نتائج الفرضية الثالثة
اختلف الرضا عن الموقع تبعًا للسنة الدراسية، ف(2, 76.77) = 6.96، وعليه نرفض الفرضية الصفرية ونقبل الفرضية البديلة.
# الفصل الخامس: مناقشة النتائج والتوصيات
## مناقشة النتائج
تتفق العلاقة بين سهولة الاستخدام والرضا عن الموقع مع دراسة سابقة ترى أن سهولة الاستخدام تؤدي إلى الرضا عن الموقع (سالم، 2019). ولا تعني هذه العلاقة أن سهولة الاستخدام تؤدي إلى الرضا عن الموقع.
قد تؤثر سهولة الاستخدام في الرضا عن الموقع، ويحتاج ذلك إلى تجربة.
`,
  en: `
# Abstract
This study aimed to examine the effect of ease of use on satisfaction with the site. The sample consisted of 120 students. H1 and H3 were supported, whereas H2 was not.
# Chapter 1: Introduction
## Hypotheses
H1: ${TEXTS.en[0]}.
H2: ${TEXTS.en[1]}.
H3: ${TEXTS.en[2]}.
H4: ${TEXTS.en[3]}.
# Chapter 2: Literature review
In an earlier sample of 340 students, ease of use led to satisfaction with the site, r = .47.
# Chapter 3: Method
## Sample
The population was 2,400 students. A pilot sample of 30 students tried the questionnaire first.
It was then sent to a random sample of 131 students.
Eleven answers were incomplete and were left out, so 120 students remained.
## Statistical analysis
We used the Pearson correlation, the independent samples t test and one-way ANOVA.
# Chapter 4: Results
## Hypothesis 1
To test whether H1 is supported, we calculated a correlation. Ease of use was related to satisfaction with the site, r(118) = .505. The first hypothesis was accepted.
## Hypothesis 2
Women and men did not differ in satisfaction with the site, t(111.71) = -0.21, so we failed to reject the null hypothesis.
## Hypothesis 3
Satisfaction with the site differed by study year, F(2, 76.77) = 6.96. We therefore reject the null hypothesis and accept the alternative hypothesis.
# Chapter 5: Discussion
Others found that ease of use causes satisfaction with the site (Salem, 2019). This does not show that ease of use causes satisfaction with the site. Ease of use may influence satisfaction with the site, and an experiment would tell.
`,
};

const run = (locale: Locale, text: string, patch: { chapter?: Chapter | null; items?: OutputItem[] } = {}, stale: string[] = []): Wording => {
  const { chapter, items } = { ...study(locale), ...patch };
  return checkWording(linesOf(text), chapter, items, new Set(stale), locale);
};
const told = (w: Wording) => w.remarks.map((r: Remark) => `${r.state} ${r.about.kind}: ${r.text}`);
/** The clean thesis with one sentence written in another way. */
const planted = (locale: Locale, from: string, to: string) => {
  expect(CLEAN[locale]).toContain(from);
  return run(locale, CLEAN[locale].replace(from, to)).remarks;
};

describe("the text of a thesis beside its results", () => {
  it.each(["ar", "en"] as const)("says nothing about a thesis that is right, and counts what fits (%s)", (locale) => {
    const w = run(locale, CLEAN[locale]);
    expect(told(w)).toEqual([]);
    expect(w.fits).toBeGreaterThanOrEqual(11);
    expect(w.parts).toEqual(["abstract", "method", "results", "discussion"]);
  });

  it("agrees with the chapter that the app writes itself, and finds a decision that was changed in it", () => {
    for (const locale of ["ar", "en"] as const) {
      const { chapter, items } = study(locale);
      const { blocks = [] } = buildChapter(chapter, items, {} as Look, locale);
      const text = [locale === "ar" ? "# الفصل الرابع: نتائج الدراسة" : "# Chapter 4: Results", ...blocks.flatMap((b) => (b.type === "heading" ? [`${"#".repeat(b.level)} ${b.text}`] : b.type === "text" ? [b.text] : []))].join("\n");
      const w = run(locale, text);
      expect(told(w)).toEqual([]);
      expect(w.fits).toBeGreaterThanOrEqual(9);
      const [from, to] = locale === "ar" ? ["لا توجد أدلة كافية تدعم الفرضية", "تدعم النتائج الفرضية"] : ["There is no sufficient evidence for the hypothesis", "The results support the hypothesis"];
      expect(text).toContain(from);
      expect(run(locale, text.replace(from, to)).remarks).toMatchObject([{ state: "old", itemId: "t", about: { kind: "decision", said: "yes" } }]);
    }
  });

  /** Sentences that are right or are not about these results: [how many statements fit, the sentence]. */
  const RIGHT: [Locale, number, string][] = [
    ["ar", 0, "تم التحقق من صحة الفرضية الأولى باستخدام معامل ارتباط بيرسون."],
    ["ar", 1, "وهذا يعني عدم قبول الفرضية الثانية."],
    ["ar", 1, "قُبلت الفرضية الأولى، والفرضية الثالثة."],
    ["ar", 3, "وبذلك تم قبول الفرضية الأولى ورفض الثانية وقبول الثالثة."],
    ["ar", 2, "تحققت الفرضيتان الأولى والثالثة، ولم تتحقق الفرضية الثانية، ولم تُختبر الفرضية الرابعة."],
    ["ar", 1, "نقبل الفرضية الصفرية للفرضية الثانية."],
    ["ar", 2, "أكدت النتائج صحة الفرضيتين الأولى والثالثة، أما الفرضية الثانية فلم تتأكد."],
    ["ar", 1, "وهذا يثبت عدم صحة الفرضية الثانية."],
    ["ar", 0, "رفضت بعض الجامعات توزيع الاستبانة، وتكونت عينة الدراسة من طلاب 5 جامعات."],
    ["ar", 0, "بلغت عينة الذكور 50 طالبًا، وبلغ حجم العينة 12% من المجتمع."],
    ["ar", 1, "عينة قوامها ١٢٠ طالبًا."],
    ["ar", 1, "بلغ معامل الارتباط بين سهولة الاستخدام والرضا عن الموقع (0.51)."],
    ["ar", 0, "أثر السنة الدراسية في الرضا عن الموقع متوسط."],
    ["ar", 0, "إذا كانت القيمة أقل من 0.05 تُرفض الفرضية الأولى."],
    ["en", 2, "The results support H1 but not H2."],
    ["en", 1, "Support was found for the first and third hypotheses."],
    ["en", 1, "We failed to find support for the second hypothesis."],
    ["en", 1, "The second hypothesis, that satisfaction with the site differs between women and men, was not supported."],
    ["en", 2, "Hypotheses 1 and 3 were confirmed; hypothesis 2 was rejected."],
    ["en", 0, "All hypotheses are listed in Table 2, and the sample was drawn from 12 schools."],
    ["en", 0, "Our sample of 66 women rated the site as easy."],
    ["en", 0, "Contrary to H2, women and men did not differ."],
    ["en", 0, "Results in the group with more ease of use and satisfaction with the site were stable."],
  ];
  it.each(RIGHT)("(%s) has %i that fit: %s", (locale, fits, sentence) => {
    const place = locale === "ar" ? "قد تؤثر سهولة الاستخدام في الرضا عن الموقع" : "Ease of use may influence satisfaction with the site";
    const w = run(locale, CLEAN[locale].replace(place, `${sentence}\n${place}`));
    expect(told(w)).toEqual([]);
    expect(w.fits - run(locale, CLEAN[locale]).fits).toBe(fits);
  });

  it("says that it cannot check what can be read in two ways", () => {
    const why = (locale: Locale, sentence: string) => {
      const place = locale === "ar" ? "قد تؤثر سهولة الاستخدام في الرضا عن الموقع" : "Ease of use may influence satisfaction with the site";
      return planted(locale, place, `${sentence}\n${place}`).map((r) => [r.state, r.about.kind === "unread" ? r.about.why : r.about.kind]);
    };
    expect(why("ar", "لم تُرفض الفرضية الأولى.")).toEqual([["unknown", "words"]]);
    expect(why("ar", "الفرضية الفرعية الأولى مدعومة.")).toEqual([["unknown", "part"]]);
    expect(why("en", "H1a was supported.")).toEqual([["unknown", "part"]]);
    expect(why("en", "Two of the four hypotheses were supported.")).toEqual([["unknown", "number"]]);
    expect(why("en", "A correlation of .30 is medium.")).toEqual([["unknown", "number"]]);
    // Without the texts of the hypotheses in the file, nobody knows which one is the second.
    const bare = CLEAN.en.replace(/^H\d: .*$/gm, "").replace("whereas H2 was not", "and H2 was supported");
    expect(run("en", bare).remarks.map((r) => [r.state, r.about.kind])).toEqual(Array(4).fill(["unknown", "unread"]));
  });

  it("waits for the results where there are none, and takes the numbers of changed data as old", () => {
    const { chapter, items } = study("en");
    expect(run("en", CLEAN.en, { chapter: null, items: [] })).toMatchObject({ remarks: [], fits: 0 });
    // Without hypotheses the rest is still checked.
    expect(run("en", CLEAN.en, { chapter: null }).fits).toBeGreaterThan(4);
    const stale = run("en", CLEAN.en, {}, ["r"]).remarks;
    expect(stale).toMatchObject([{ state: "old", itemId: "r", about: { kind: "number", said: "r(118) = .505", now: null } }]);
    // A regression with the same two columns speaks of an effect, so the word is no fault.
    const robust = item("m", resultOf("mediation", "en"));
    const cause = CLEAN.en.replace("Ease of use may influence", "Ease of use influences");
    expect(run("en", cause).remarks).toHaveLength(1);
    expect(run("en", cause, { chapter, items: [...items, robust] }).remarks).toEqual([]);
    // "Causes" is one beside a regression too: a model holds other things constant, and does not find out what comes first.
    const plainly = CLEAN.en.replace("Ease of use may influence", "Ease of use causes");
    expect(run("en", plainly, { chapter, items: [...items, robust] }).remarks).toMatchObject([{ state: "wide", itemId: "m", about: { kind: "cause", link: "model" } }]);
  });

  it("lets an experiment with groups by lot speak of causes, and asks where the method does not say how the groups were made", () => {
    const { items } = study("en");
    const made: OutputItem[] = items.map((i) => (i.kind === "analysis" ? { ...i, made: { request: { analysis: i.result.analysis }, work: {}, followUp: null } as unknown as Made } : i));
    const speaks = (method: string, sentence = "The study year leads to a difference in satisfaction with the site.", items = made) =>
      run("en", CLEAN.en.replace("## Statistical analysis", `${method}\n## Statistical analysis`).replace("Ease of use may influence satisfaction with the site, and an experiment would tell.", sentence), { items });
    const found = (method: string) => speaks(method).remarks.map((r) => [r.state, r.about.kind, r.itemId]);
    expect(found("The students were randomly assigned to two groups.")).toEqual([]);
    expect(found("There was a control group.")).toEqual([["unknown", "cause", "f"]]);
    expect(found("")).toEqual([["wide", "cause", "f"]]);
    // What the person said of chance counts before the method.
    const answered = (chance: ChanceRecord, method: string) => {
      const those = items.map((i) => (i.kind === "analysis" ? { ...i, result: { ...i.result, preparation: { ...i.result.preparation, chance } } } : i));
      const text = CLEAN.en.replace("## Statistical analysis", `${method}\n## Statistical analysis`).replace("Ease of use may influence satisfaction with the site, and an experiment would tell.", "The study year leads to a difference in satisfaction with the site.");
      return run("en", text, { items: those }).remarks.map((r) => [r.state, reasonOf(r.state, r.about, true, "en"), reasonOf(r.state, r.about, true, "ar")]);
    };
    expect(answered({ decided: true, groups: ["Study year"], here: ["Study year"] }, "")).toEqual([]);
    const [[state, no, noAr]] = answered({ decided: false, groups: null, here: [] }, "The students were randomly assigned to two groups.");
    expect(state).toBe("wide");
    expect(no).toContain("You said in “Prepare the questionnaire” that chance did not decide who came into which group");
    expect(noAr).toContain("وذكرت في «جهّز الاستبيان» أن التوزيع على المجموعات لم يكن عشوائيًا");
    const [[, other, otherAr]] = answered({ decided: true, groups: ["Method", "Lesson"], here: [] }, "");
    expect(other).toContain("that chance formed only the groups of “Method” and “Lesson”, so the result does not show what causes this difference.");
    expect(otherAr).toContain("أن التوزيع العشوائي كان على مجموعات «Method» و«Lesson» فقط");
    // Where nobody said it, the reason tells where to say it.
    const [unsaid] = speaks("").remarks;
    for (const [shown, place] of [["en", "say so at the top of “Prepare the questionnaire”"], ["ar", "فاذكر ذلك في أول «جهّز الاستبيان»"]] as const) expect(reasonOf(unsaid.state, unsaid.about, true, shown)).toContain(place);
    const [asked] = speaks("There was a control group.").remarks;
    // An answer does not reach a result that kept nothing of how it was made, so that remark sends nobody there.
    for (const method of ["", "There was a control group."]) {
      const [{ state: how, about }] = speaks(method, undefined, items).remarks;
      expect(reasonOf(how, about, true, "en")).not.toContain("Prepare the questionnaire");
    }
    for (const [shown, place] of [["en", "Say which it was at the top of “Prepare the questionnaire”"], ["ar", "حدد أيهما كان في أول «جهّز الاستبيان»"]] as const) expect(reasonOf(asked.state, asked.about, true, shown)).toContain(place);
    for (const shown of ["ar", "en"] as const) expect(reasonOf(asked.state, asked.about, true, shown)).toMatch(/chance decided|عشوائيًا/);
    // Where the test found no difference, there is none to explain, however the groups were made.
    const [none] = speaks("There was a control group.", "Gender leads to a difference in satisfaction with the site.").remarks;
    expect(none).toMatchObject({ state: "wide", itemId: "t", about: { clear: false } });
    for (const shown of ["ar", "en"] as const) expect(reasonOf(none.state, none.about, true, shown)).toMatch(/not give enough evidence of a difference|لا تعطي النتيجة أدلة كافية على فرق/);
  });

  it("does not call two columns related when the result has no test of them alone", () => {
    const about = { kind: "cause" as const, names: ["A", "B"], link: "model" as const, clear: null, reached: true };
    expect(reasonOf("wide", about, true, "en")).toMatch(/^The result looks at several columns together and has no test of “A” and “B” alone\. (?!.*is related to)/);
    expect(reasonOf("wide", about, true, "ar")).toMatch(/^تنظر النتيجة إلى عدة أعمدة معًا(?!.*يرتبط)/);
    expect(reasonOf("wide", { ...about, clear: true }, true, "en")).toContain("is related to");
  });

  /** Every fault that the rules claim to find: the sentence of the clean thesis, the same with the fault, and what is said. */
  const FAULTS: [name: string, locale: Locale, from: string, to: string, expected: object][] = [
    ["a hypothesis that the result does not support", "ar", "قبول الفرضيتين الأولى والثالثة، ورفض الفرضية الثانية", "قبول الفرضيات الأولى والثانية والثالثة",
      // The first results did show it.
      { state: "old", heading: "ملخص الدراسة", itemId: "t", about: { kind: "decision", names: ["الفرضية الثانية"], said: "yes", now: [{ kind: "unsupported" }] } }],
    ["a hypothesis that the result does not support", "en", "H1 and H3 were supported, whereas H2 was not.", "H1 and H2 were not supported, whereas H3 was supported.",
      { state: "differs", heading: "Abstract", itemId: "r", about: { kind: "decision", names: ["Hypothesis 1"], said: "no" } }],
    ["the hypothesis of the heading", "ar", "وبذلك تُقبل الفرضية.", "وبذلك تُرفض هذه الفرضية.", { state: "differs", heading: "نتائج الفرضية الأولى", itemId: "r", about: { kind: "decision", names: ["الفرضية الأولى"], said: "no" } }],
    ["the hypothesis of the heading", "en", "We therefore reject the null hypothesis and accept the alternative hypothesis.", "We therefore retain the null hypothesis.", { state: "differs", itemId: "f", about: { kind: "decision", names: ["Hypothesis 3"], said: "no" } }],
    ["all of them", "ar", "قبول الفرضيتين الأولى والثالثة، ورفض الفرضية الثانية", "قبول جميع الفرضيات", { state: "old", about: { kind: "decision", all: true, names: ["الفرضية الثانية"] } }],
    ["all of them", "en", "H1 and H3 were supported, whereas H2 was not.", "All hypotheses were supported.", { state: "old", about: { kind: "decision", all: true, names: ["Hypothesis 2"] } }],
    ["a hypothesis without a result", "ar", "فلم تتحقق الفرضية الثانية.", "فلم تتحقق الفرضية الثانية. ورُفضت الفرضية الرابعة أيضًا.", { state: "missing", itemId: null, about: { kind: "decision", names: ["الفرضية الرابعة"], now: [{ kind: "untested" }] } }],
    ["a hypothesis without a result", "en", "The first hypothesis was accepted.", "The first and fourth hypotheses were accepted.", { state: "missing", about: { kind: "decision", names: ["Hypothesis 4"] } }],
    ["the sample before people were left out", "ar", "تكونت عينة الدراسة من (120) طالبًا وطالبة", "تكونت عينة الدراسة من (131) طالبًا وطالبة", { state: "old", heading: "ملخص الدراسة", about: { kind: "people", said: 131, now: [120] } }],
    ["another sample", "ar", "تكونت عينة الدراسة من (120) طالبًا وطالبة", "بلغ حجم العينة ١٤٢ طالبًا وطالبة", { state: "differs", about: { kind: "people", said: 142, now: [120] } }],
    ["another sample", "en", "The sample consisted of 120 students.", "A total of students answered (N = 210).", { state: "differs", heading: "Abstract", about: { kind: "people", said: 210, now: [120] } }],
    ["another test", "ar", "استُخدم معامل ارتباط بيرسون، واختبار ت", "استُخدم معامل ارتباط سبيرمان، واختبار ت", { state: "differs", heading: "الأساليب الإحصائية", itemId: "r", about: { kind: "test", method: "spearman", instead: ["pearson"] } }],
    ["another test", "en", "one-way ANOVA", "the Kruskal-Wallis test", { state: "differs", heading: "Statistical analysis", itemId: "f", about: { kind: "test", method: "kruskal", instead: ["welch_anova"] } }],
    ["a test without a result", "en", "one-way ANOVA", "one-way ANOVA and logistic regression", { state: "missing", itemId: null, about: { kind: "test", method: "logistic" } }],
    ["a cause", "ar", "قد تؤثر سهولة الاستخدام في الرضا عن الموقع", "تؤدي سهولة الاستخدام إلى زيادة الرضا عن الموقع", { state: "wide", heading: "مناقشة النتائج", itemId: "r", about: { kind: "cause", link: "relation", names: ["سهولة الاستخدام", "الرضا عن الموقع"] } }],
    ["a cause", "en", "Ease of use may influence satisfaction with the site", "Ease of use leads to more satisfaction with the site", { state: "wide", itemId: "r", about: { kind: "cause", link: "relation", names: ["Ease of use", "Satisfaction with the site"] } }],
    ["a result for everybody", "ar", "قد تؤثر سهولة الاستخدام في الرضا عن الموقع، ويحتاج ذلك إلى تجربة.", "تنطبق هذه النتائج على كل طالب في الدولة.", { state: "wide", heading: "مناقشة النتائج", about: { kind: "everyone", people: 120 } }],
    ["a result for everybody", "en", "Ease of use may influence satisfaction with the site, and an experiment would tell.", "These results apply to every student in the country.", { state: "wide", heading: "Chapter 5: Discussion", about: { kind: "everyone", people: 120 } }],
    ["a difference for everybody", "ar", "وبذلك تُقبل الفرضية.", "وبذلك تُقبل الفرضية، وتنطبق النتيجة على جميع الطلاب في كل مكان.", { state: "wide", itemId: "r", about: { kind: "everyone" } }],
    ["a number of the earlier data", "ar", "ر(118) = 0.505", "ر = 0.47", { state: "old", heading: "نتائج الفرضية الأولى", itemId: "r", about: { kind: "number", said: "ر = 0.47", now: expect.stringContaining("0.505") } }],
    ["a number of the earlier data", "en", "t(111.71) = -0.21", "t(128.4) = 2.46", { state: "old", itemId: "t", about: { kind: "number", said: "t(128.4) = 2.46" } }],
    ["another number of the same test", "ar", "ر(118) = 0.505", "ر(118) = 0.550", { state: "differs", itemId: "r", about: { kind: "number", said: "ر(118) = 0.550", now: expect.stringContaining("0.505") } }],
    ["another number of the same test", "en", "F(2, 76.77) = 6.96", "F(2, 76.77) = 9.69", { state: "differs", itemId: "f", about: { kind: "number" } }],
  ];
  it.each(FAULTS)("finds %s (%s)", (_, locale, from, to, expected) => {
    const found = planted(locale, from, to);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject(expected);
    for (const shown of ["ar", "en"] as const) expect(reasonOf(found[0].state, found[0].about, true, shown)).toMatch(/^(?!.*(undefined|\[object)).{20,}$/);
  });

  it("finds every fault of a thesis that has all of them, and each at its place", () => {
    for (const locale of ["ar", "en"] as const) {
      const own = FAULTS.filter((f) => f[1] === locale);
      const text = own.reduce((t, [, , from, to]) => (t.includes(from) ? t.replace(from, to) : t), CLEAN[locale]);
      const used = own.filter(([, , , to]) => text.includes(to)).length;
      expect(used).toBeGreaterThanOrEqual(6);
      expect(run(locale, text).remarks).toHaveLength(used);
    }
  });
});
