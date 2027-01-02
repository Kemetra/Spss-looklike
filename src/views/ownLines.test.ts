import { describe, expect, it } from "vitest";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { NEW_CHAPTER, decide, linkTo, resolve } from "./chapter";
import { findingsOf, ownLines } from "./findings";
import type { AnalysisItem } from "./outputs";
import { restFor, withPlanned } from "./planRest";
import { NO_CHOICES } from "./analysisChoices";
import { readPlan } from "./planRecord";
import { AFTER, locked, ran, request, work } from "./testData/plans";
import { canDiffer, canLeaveOpen, numbersCanDiffer } from "./engineRules";
import sample from "./testData/sampleResults.json";

const results = sample as unknown as Record<string, DataAnalysisResult>;
const lines = (name: string, text: string, own?: string[]) => ownLines(findingsOf(results[name], "en"), text, own);

describe("the line of a model that answers a hypothesis", () => {
  it("is that of the factor that the hypothesis is known to be about, whatever its words", () => {
    expect(lines("regression", "Quiet rooms help", ["V17"])).toEqual(["factor:V17"]);
    expect(lines("whole_factor", "Programmes matter", ["V4"])).toEqual(["whole:V4"]);
  });
  it("is found where the words name the factor and the outcome", () => {
    expect(lines("regression", "Mean ease: each aspect has a positive effect on mean satisfaction (SAT)")).toEqual(["factor:V17"]);
  });
  it("is the known one also where the words sound like another, and that of the model where they ask for all", () => {
    expect(lines("regression", "Mean ease has an effect on mean satisfaction", ["V18"])).toEqual(["factor:V18"]);
    expect(lines("regression", "The aspects together have an effect")).toEqual(["model"]);
    expect(lines("correlation", "Anything", ["V2"])).toBeNull();
  });
  it("goes with the link that a new result gets", () => {
    const item = { id: "r", kind: "analysis", result: results.regression } as unknown as AnalysisItem;
    expect(linkTo("r", [item], "Mean ease: a positive effect on satisfaction").findings).toEqual(["factor:V17"]);
    expect(linkTo("gone", [item], "x").findings).toBeNull();
  });
  it("goes to each hypothesis of an approved map that shares one model, also when the columns moved", async () => {
    const asked = request("regression", { outcome: "V19", variables: ["V7", "V8", "V9"] });
    const hypotheses = ["First aspect", "Second aspect"].map((text) => ({ text, kind: "research" as const }));
    const plan = readPlan(await locked([asked], { from: "map", hypotheses, analyses: [{ hypotheses: [0, 1], request: asked }] }))!;
    const item = { ...ran(request("regression", { outcome: "V16", variables: ["V17", "V18", "V1"] }), AFTER), result: results.regression } as AnalysisItem;
    const rest = restFor([NO_CHOICES], { inChapter: true, places: [["a"], ["b"]], work: work(), entry: null }, [[["V7"], ["V8"]]]);
    const chapter = { ...NEW_CHAPTER, hypotheses: hypotheses.map((h, i) => ({ id: "ab"[i], ...h, results: [], comment: "" })) };
    expect(withPlanned(chapter, [item], { plan, rest }, 0, item.id).hypotheses.map((h) => h.results[0].findings)).toEqual([["factor:V17"], ["factor:V18"]]);
  });
});

describe("a hypothesis whose factor nobody can tell", () => {
  const item = { id: "r", kind: "analysis", result: results.regression } as unknown as AnalysisItem;
  const judge = (text: string, asks = true) => {
    const link = linkTo("r", [item], text, undefined, asks);
    return decide("research", resolve([link], [item], text, "en", "research"), text);
  };
  it("waits for the person instead of taking the test of all factors", () => {
    expect(judge("H1c applies to this study")).toEqual({ kind: "untested", good: 0, total: 0, open: true });
  });
  it("is no factor because of half a name, a longer name around it, or words about all of something else", () => {
    const named = (a: string, b: string, text: string, own?: string[], asks?: boolean) => {
      const [ease, other] = ["factor:V17", "factor:V18"].map((k) => findingsOf(results.regression, "en").find((f) => f.key === k)!.names[0]);
      const result = JSON.parse(JSON.stringify(results.regression).replaceAll(ease, "@1").replaceAll(other, "@2").replaceAll("@1", a).replaceAll("@2", b).replaceAll(results.regression.outcome!, "Performance")) as DataAnalysisResult;
      return linkTo("r", [{ id: "r", kind: "analysis", result } as unknown as AnalysisItem], text, own, asks).findings;
    };
    for (const text of ["Support from friends affects performance", "Encouragement affects the performance of all teachers", "Encouragement affects overall performance", "تشجيع الأصدقاء يؤثر في أداء جميع المعلمين", "تؤثر المكافأة في جميع أبعاد الأداء"]) expect(named("Organisational support", "Peer care", text), text).toEqual([]);
    expect(named("Leadership", "Leadership style", "Leadership style affects performance")).toEqual(["factor:V18"]);
    expect(named("Leadership", "Leadership style", "Leadership affects performance")).toEqual(["factor:V17"]);
    expect(named("الدعم", "الدعم الاجتماعي", "يؤثر الدعم الاجتماعي في Performance")).toEqual(["factor:V18"]);
    expect(named("Workload 1", "Workload 2", "Workload 2 affects performance")).toEqual(["factor:V18"]);
    expect(named("Organisational support", "Peer care", "Controlling for organisational support, peer care affects performance")).toEqual(["factor:V18"]);
    expect(named("Environmental factors", "Personal factors", "Personal factors affect performance")).toEqual(["factor:V18"]);
    for (const text of ["Social factors affect performance", "Some work aspects affect performance", "Encouragement affects the performance of male teachers"]) expect(named("Work environment", "Pay", text), text).toEqual([]);
    for (const text of ["تؤثر الحوافز بأبعادها في Performance", "تؤثر جميع أبعاد الحوافز في Performance"]) expect(named("القيادة التحويلية", "الحوافز", text), text).toEqual(["factor:V18"]);
    expect(named("القيادة التحويلية", "الحوافز", "يؤثر تشجيع الأصدقاء في Performance بأبعاده")).toEqual([]);
    expect(named("العوامل النفسية", "العوامل الاجتماعية", "تؤثر العوامل الاجتماعية في كل مدرسة في Performance")).toEqual([]);
    for (const text of ["Peer care affects performance when organisational support is held constant", "Peer care affects performance regardless of organisational support", "Peer care, not organisational support, affects performance"]) expect(named("Organisational support", "Peer care", text), text).toEqual(["factor:V18"]);
    expect(named("الدعم التنظيمي", "رعاية الزملاء", "تؤثر رعاية الزملاء في Performance بعد استبعاد أثر الدعم التنظيمي")).toEqual(["factor:V18"]);
    expect(named("Workload 1", "Workload 2", "Workload 2 affects performance in grade 1")).toEqual([]);
    expect(named("عبء 1", "عبء 2", "يؤثر عبء ٢ في Performance")).toEqual(["factor:V18"]);
    // What is known, without what the words hold constant; and an analysis of its own, where half a name makes a factor likely.
    expect(named("Organisational support", "Peer care", "Peer care affects performance, controlling for organisational support", ["V17", "V18"])).toEqual(["factor:V18"]);
    expect(named("Organisational support", "Peer care", "Support from friends affects performance", [], false)).toEqual([]);
    expect(named("Organisational support", "Peer care", "Good schools perform", [], false)).toEqual(["model"]);
    expect(named("الدعم التنظيمي", "رعاية الزملاء", "مع ضبط الدعم التنظيمي، تؤثر رعاية الزملاء في Performance")).toEqual(["factor:V18"]);
  });
  it("is the factor only where the words name it as a whole and say nothing that the app does not know", () => {
    const named = (a: string, b: string, text: string, own?: string[], asks?: boolean) => {
      const [ease, other] = ["factor:V17", "factor:V18"].map((k) => findingsOf(results.regression, "en").find((f) => f.key === k)!.names[0]);
      const result = JSON.parse(JSON.stringify(results.regression).replaceAll(ease, "@1").replaceAll(other, "@2").replaceAll("@1", a).replaceAll("@2", b).replaceAll(results.regression.outcome!, /[a-z]/.test(a) ? "Job performance" : "الأداء الوظيفي")) as DataAnalysisResult;
      return linkTo("r", [{ id: "r", kind: "analysis", result } as unknown as AnalysisItem], text, own, asks).findings;
    };
    const [en, ar] = [["Perceived organisational support", "Peer care"], ["الدعم التنظيمي", "رعاية الزملاء"]] as const;
    const asked = ["Perceived support from colleagues affects job performance", "Perceived organisational support and gender affect job performance", "Perceived organisational support and salary affect job performance", "Encouragement affects all the dimensions of job performance together", "The factors affecting job performance include encouragement", "Perceived organisational support, not only peer care, affects job performance", "Peer care moderates the effect of perceived organisational support on job performance", "Peer care affects job performance more than perceived organisational support", "Perceived organisational support has an effect on job performance and morale", "Perceived organisational support has an effect on job performance through morale", "Encouragement has an effect on peer care and job performance",
      ...["is indirect", "is mediated", "differs", "is weak", "under stress"].map((x) => `The effect of perceived organisational support on job performance ${x}`),
      "Perceived organisational support has an effect on burnout", "Perceived organisational support and level of study affect job performance", "Perceived organisational support and job level affect job performance", "Perceived organisational support affects the relationship between peer care and job performance", "Perceived organisational support affects peer care", "Perceived organisational support affects job performance, but not for women", "Perceived organisational support affects job performance more among women than among men", "Perceived organisational support affects job performance among women", "Perceived organisational support affects job performance among young women",
      ...["is affected by", "is influenced by"].map((x) => `The relationship between perceived organisational support and job performance ${x} peer care`),
      ...["has an effect on the significant relationship between", "enhances the relationship between", "improves the effect of"].map((x) => `Peer care ${x} perceived organisational support and job performance`),
      "Perceived organisational support affects peer care and job performance", "Perceived organisational support affects job performance, not directly but through morale", "Perceived organisational support affects job performance, not directly"];
    for (const text of asked) expect(named(...en, text), text).toEqual([]);
    for (const text of ["يؤثر الدعم الأسري في الأداء الوظيفي", "يؤثر الدعم التنظيمي والنوع في الأداء الوظيفي", "يؤثر التشجيع في أبعاد الأداء الوظيفي مجتمعة", "يؤثر التشجيع في الأبعاد مجتمعة", "توجد علاقة بين التشجيع و جميع أبعاد الأداء", "يرفع التشجيع جميع أبعاد الأداء الوظيفي", "يؤثر الدعم التنظيمي، وليس فقط رعاية الزملاء، في الأداء الوظيفي",
      ...["من خلال الرضا الوظيفي كمتغير وسيط", "بوجود الثقة كمتغير معدل", "حسب النوع", "عبر الرضا", "وضغط العمل", "إذا كان الراتب مرتفعا", "لدى الإناث", "لدى الإناث أكثر من الذكور", "في ظل ضغط العمل"].map((x) => `يؤثر الدعم التنظيمي في الأداء الوظيفي ${x}`),
      ...["يختلف باختلاف سنوات الخبرة", "غير مباشر", "ضعيف", "أكبر لدى الإناث"].map((x) => `أثر الدعم التنظيمي في الأداء الوظيفي ${x}`),
      "يؤثر الدعم التنظيمي والدراسة عن بعد في الأداء الوظيفي", "يؤثر الدعم التنظيمي ومستوى الدراسة في الأداء الوظيفي", "يؤثر الدعم التنظيمي في العلاقة بين رعاية الزملاء والأداء الوظيفي", "لرعاية الزملاء دور في العلاقة بين الدعم التنظيمي والأداء الوظيفي", "يؤثر الدعم التنظيمي في رعاية الزملاء", "تتأثر العلاقة بين الدعم التنظيمي والأداء الوظيفي برعاية الزملاء", "لرعاية الزملاء أثر بالعلاقة بين الدعم التنظيمي والأداء الوظيفي", "يؤثر الدعم التنظيمي في رعاية الزملاء والأداء الوظيفي", "تعزز رعاية الزملاء العلاقة بين الدعم التنظيمي والأداء الوظيفي", "تزيد رعاية الزملاء من أثر الدعم التنظيمي في الأداء الوظيفي", "يؤثر الدعم التنظيمي في الأداء الوظيفي، ليس بشكل مباشر بل من خلال الرضا", "يؤثر الدعم التنظيمي في الأداء الوظيفي، وليس مباشرة", "يؤثر الدعم التنظيمي في الأداء الوظيفي لدى المعلمين الذكور", "ترتبط أبعاد الأداء الوظيفي معا"]) expect(named(...ar, text), text).toEqual([]);
    expect(named("Transformational leadership style", "Transactional leadership style", "Democratic leadership style affects job performance")).toEqual([]);
    // Plain claims, with a control in its usual words.
    for (const text of ["There is a statistically significant positive effect of peer care on job performance", "Peer care does not affect job performance", "Peer care affects job performance among nurses", "Peer care affects job performance with perceived organisational support as a covariate", "Peer care affects job performance beyond perceived organisational support", "We hypothesise that peer care enhances job performance", "Peer care has a significant effect on job performance at the 0.05 level"]) expect(named(...en, text), text).toEqual(["factor:V18"]);
    for (const text of ["يوجد أثر ذو دلالة إحصائية عند مستوى دلالة 0.05 لرعاية الزملاء في الأداء الوظيفي", "توجد علاقة إيجابية بين رعاية الزملاء والأداء الوظيفي لدى المعلمين", "تؤثر رعاية الزملاء في الأداء الوظيفي مع التحكم في الدعم التنظيمي", "تؤثر رعاية الزملاء في الأداء الوظيفي عند ثبات الدعم التنظيمي", "تؤثر رعاية الزملاء في الأداء الوظيفي بثبات الدعم التنظيمي", "يوجد تأثير معنوي لرعاية الزملاء في الأداء الوظيفي عند مستوى دلالة (α ≤ 0.05)", "كلما زادت رعاية الزملاء ارتفع الأداء الوظيفي", "يوجد أثر لبعد رعاية الزملاء في الأداء الوظيفي عند مستوى (0.05)"]) expect(named(...ar, text), text).toEqual(["factor:V18"]);
    expect(named(...en, "Perceived organisational support and peer care affect job performance")).toEqual(["factor:V17", "factor:V18"]);
    expect(named(...en, "Perceived organisational support and peer care together affect job performance")).toEqual(["factor:V17", "factor:V18"]);
    const two = findingsOf(results.regression, "en").filter((f) => !f.key.startsWith("factor:V1="));
    const [first, second] = ["factor:V17", "factor:V18"].map((k) => two.find((f) => f.key === k)!.names[0]);
    expect(ownLines(two, `${first} and ${second} together have an effect on satisfaction`)).toEqual(["model"]);
    expect(named(...ar, "تؤثر الأبعاد مجتمعة في الأداء الوظيفي")).toEqual(["model"]);
    expect(named("الأمان الوظيفي", "رعاية الزملاء", "تؤثر الأمانة الوظيفية في الأداء الوظيفي")).toEqual([]);
    expect(named("الدعم التنظيمي", "المناخ الاجتماعي", "يؤثر الدعم الاجتماعي والمناخ التنظيمي في الأداء الوظيفي")).toEqual([]);
    expect(named(...ar, "يؤثر كل من الدعم التنظيمي ورعاية الزملاء في الأداء الوظيفي")).toEqual(["factor:V17", "factor:V18"]);
    expect(named("Work pressure", "Peer care", "Workload pressure affects job performance")).toEqual([]);
    const waiting = { id: "r", kind: "analysis", result: results.waiting_groups } as unknown as AnalysisItem;
    expect(linkTo("r", [waiting], "Something else matters", [], false).findings).not.toEqual(["model"]);
    // Both are known, and no comma tells where the control ends.
    expect(named(...en, "After controlling for perceived organisational support peer care affects job performance", ["V17", "V18"])).toEqual([]);
    expect(named(...ar, "بعد ضبط الدعم التنظيمي تؤثر رعاية الزملاء في الأداء الوظيفي", ["V17", "V18"])).toEqual([]);
  });
  it("keeps the test of all factors where its words ask for them all, or where it has the model alone", () => {
    expect(judge("The aspects together have an effect").open).toBeUndefined();
    expect(judge("الأبعاد مجتمعة لها أثر").open).toBeUndefined();
    expect(judge("H1c applies to this study", false).open).toBeUndefined();
  });
});

describe("rows that may go together while nobody has said so", () => {
  const made = (engine: number, design?: object): DataAnalysisResult => ({ ...results.regression, engine, preparation: { ...results.regression.preparation, ...(design && { design }) } as DataAnalysisResult["preparation"], notes: [...results.regression.notes, { code: "rows_may_share", detail: { key: "V1", names: ["Family"] } } as unknown as DataAnalysisResult["notes"][number]] });
  const judge = (result: DataAnalysisResult) => {
    const item = { id: "r", kind: "analysis", result } as unknown as AnalysisItem;
    return decide("research", resolve([{ itemId: "r", findings: ["factor:V17"], expected: null, skip: [] }], [item], "x", "en", "research"), "x");
  };
  it("settle nothing in a new result", () => expect(judge(made(16)).kind).toBe("unsettled"));
  it("leave an older result its decision, and say what today's rules would give", () => {
    for (const engine of [14, 15]) expect(judge(made(engine))).toMatchObject({ kind: judge(results.regression).kind, today: { kind: "unsettled" } });
  });
  it("are no matter any more once the person said it", () => expect(judge(made(16, { rows: "places", unit: "Family", units: 9, shared: 3, same: [] })).kind).not.toBe("unsettled"));
  it("can change what an older result says, and none of its numbers", () => {
    expect([canDiffer(made(15)), numbersCanDiffer(made(15)), canLeaveOpen(made(15)), canDiffer({ ...results.correlation, engine: 15 })]).toEqual([true, false, true, false]);
  });
});
