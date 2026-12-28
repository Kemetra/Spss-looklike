import { describe, expect, it } from "vitest";
import type { DataAnalysisResult, DataColumn, DatasetSummary } from "../types/dataAnalysis";
import { NO_CHOICES, readChoices, type Choices } from "./analysisChoices";
import { buildReport } from "./analysisReport";
import { NEW_CHAPTER } from "./chapter";
import { findingsOf, testKey } from "./findings";
import { nobodyId, shareId } from "./moreChoices";
import { nextSteps } from "./nextSteps";
import type { AnalysisItem } from "./outputs";
import samples from "./testData/sampleResults.json";
import { inThesisVoice } from "./thesisVoice";
import { vivaQuestions } from "./viva";
import { missingGaps, whoMissingWords } from "./whoMissingReport";

const results = samples as unknown as Record<string, DataAnalysisResult>;
const WHO = ["who_left", "who_late", "who_asked", "who_asked_total", "who_population"];
const LOCALES = ["en", "ar"] as const;
const plain = (s: string) => s.replace(/[\u200e\u200f\u2066-\u2069]/g, "").replace(/\u00a0/g, " ");
/** Everything that a reader of the result sees in words. */
const words = (r: DataAnalysisResult, locale: "en" | "ar" = "en") => {
  const { paragraphs, cautions, footnotes } = buildReport(r, locale);
  return plain([...paragraphs, ...(cautions ?? []), ...footnotes].join("\n"));
};
/** The same result with another number in some rows of a column. */
const put = (r: DataAnalysisResult, id: string, row: (key: string) => boolean, column: string, value: number | null): DataAnalysisResult => ({
  ...r,
  tables: r.tables.map((t) => (t.id === id ? { ...t, rows: t.rows.map((x) => (row(x.label.key) ? { ...x, cells: x.cells.map((c, i) => (t.columns[i].key === column ? value : c)) } : x)) } : t)),
});
const noted = (r: DataAnalysisResult, code: string, key = "", names: string[] = []) => ({ ...r, notes: [...r.notes, { code, detail: { key, names } }] });
const cell = (r: DataAnalysisResult, id: string, key: string, column: string) => {
  const t = r.tables.find((x) => x.id === id)!;
  return t.rows.find((x) => x.label.key === key)!.cells[t.columns.findIndex((c) => c.key === column)]!;
};

const column = (key: string, texts: string[], missing = 0): DataColumn => ({
  key, name: key, description: null, kind: texts.length > 0 ? "text" : "numeric", valid: 60 - missing, missing, distinct: texts.length || 40, strayText: [], categorical: texts.length > 0, labelled: false, suspectCodes: [], origin: null,
  answers: texts.map((w, i) => ({ value: i + 1, text: w, count: 20 })),
}) as DataColumn;
const data = {
  token: "t", fileName: "f.csv", rows: 60, sheet: null, sheets: [], encoding: null, sha256: "x", preview: [],
  columns: [column("V1", ["north", "south", "east"]), column("V2", []), column("V3", [], 12), column("V4", [], 14), column("V5", ["a", "b"]), column("V6", ["2026-03-01", "2026-03-07", "2026-03-12"])],
} as unknown as DatasetSummary;
const read = (choices: Partial<Choices>) => readChoices(data, { ...NO_CHOICES, kind: "who_missing", ...choices });
const shares = (north: string, south: string, east: string, nobody = "") => ({ [shareId("V1", "north")]: north, [shareId("V1", "south")]: south, [shareId("V1", "east")]: east, [nobodyId("V1")]: nobody });

describe("choosing who is missing", () => {
  it("asks what they left empty, and offers only columns with something missing", () => {
    const start = read({ chosen: ["V2"] });
    expect(start.request).toBeNull();
    expect(start.more?.otherOptions.map((c) => c.key)).toEqual(["V3", "V4"]);
    expect(read({ chosen: ["V2", "V1"], others: ["V3", "V4"] }).request).toMatchObject({ analysis: "who_missing", variables: ["V2", "V1"], more: { task: "left" }, further: { others: ["V3", "V4"] } });
  });

  it("does not compare people on what they left empty themselves", () => {
    const form = read({ chosen: ["V2", "V3"], others: ["V3"] });
    expect(form.more?.listed.map((c) => c.key)).toEqual(["V1", "V2", "V4", "V5", "V6"]);
    expect(form.request?.variables).toEqual(["V2"]);
  });

  it("needs no time of answering, because the order of the rows can stand for it", () => {
    expect(read({ task: "late", chosen: ["V2"] }).request).toMatchObject({ group: null, more: { task: "late", number: null } });
    expect(read({ task: "late", chosen: ["V1"], group: "V2", known: "9" }).request).toMatchObject({ group: "V2", more: { number: 9 } });
    expect(read({ task: "late", chosen: ["V1"], group: "V2", known: "x" }).request).toBeNull();
  });

  it("begins late at a number only where a column says when people answered", () => {
    // What was typed before the column was taken away again is not shown any more, so it must not count.
    for (const known of ["9", "x"]) expect(read({ task: "late", chosen: ["V2"], known }).request?.more, known).toMatchObject({ task: "late", number: null });
  });

  it("takes a day for a column of written dates", () => {
    const day = (known: string) => read({ task: "late", chosen: ["V2"], group: "V6", known });
    expect([day("").more?.byDay, day("").request?.more?.day]).toEqual([true, undefined]);
    expect(day("2026-03-07").request?.more).toMatchObject({ number: null, day: "2026-03-07" });
    for (const wrong of ["7", "2026-02-31", "2026-3-7"]) expect(day(wrong).request, wrong).toBeNull();
    expect(read({ task: "late", chosen: ["V1"], group: "V2" }).more?.byDay).toBe(false);
  });

  it("takes the number of people asked alone, or for each group", () => {
    expect(read({ task: "asked" }).request).toBeNull();
    expect(read({ task: "asked", known: "300" }).request).toMatchObject({ more: { task: "asked", number: 300 } });
    for (const wrong of ["0", "12.5", "-3"]) expect(read({ task: "asked", known: wrong }).request, wrong).toBeNull();
    expect(read({ task: "asked", others: ["V1"], shares: shares("30", "40", "50") }).request?.more?.shares).toEqual([
      { column: "V1", value: 1, percent: 30 }, { column: "V1", value: 2, percent: 40 }, { column: "V1", value: 3, percent: 50 },
    ]);
  });

  it("names the group from which more people answered than were asked", () => {
    const form = read({ task: "asked", others: ["V1"], shares: shares("30", "19", "50") });
    expect([form.request, form.more?.raked[0].few]).toEqual([null, ["south"]]);
  });

  it("asks for the groups that nobody came from, and wants 100% of a population with them", () => {
    const population = (nobody: string) => read({ task: "population", others: ["V1"], shares: shares("30", "30", "30", nobody) });
    expect(population("").request).toBeNull();
    expect(population("10").request?.more?.shares?.at(-1)).toEqual({ column: "V1", value: 0, percent: 10, nobody: true });
    // Correcting the sample cannot give a share to groups that are not there.
    expect(readChoices(data, { ...NO_CHOICES, kind: "weighted", task: "shares", chosen: ["V2"], others: ["V1"], shares: shares("30", "30", "30", "10") }).request).toBeNull();
  });
});

describe("what the page says about them", () => {
  it("always says what cannot be judged, and never gives a mark or calls a bias gone", () => {
    for (const name of WHO) {
      expect(words(results[name]), name).toContain("cannot be judged");
      expect(words(results[name], "ar"), name).toContain("لا يمكن الحكم");
      for (const locale of LOCALES) {
        expect(words(results[name], locale), name).not.toMatch(/(no|without|free of|removes?|removed|corrects? the|eliminates?) (non-?response )?bias|representative|unbiased|score of|\bgrade\b|out of (10|100)|good enough|acceptable|لا يوجد تحيز|خالية من التحيز|يزيل التحيز|عينة ممثلة|درجة الدراسة|مقبولة/i);
      }
    }
  });

  it("compares those who left with those who stayed, with the numbers of the tables", () => {
    const r = results.who_left;
    const [gone, here] = ["gone", "here"].map((k) => cell(r, "gone_people", k, "n"));
    expect(words(r)).toContain(`Of ${gone + here} people, ${gone} (`);
    const [them, others] = ["mean_gone", "mean_here"].map((k) => cell(r, "gone_means", "V1", k).toFixed(3));
    expect(words(r)).toContain(`“Trust”: the missing people average ${them}, and those who answered ${others}. The difference is ${cell(r, "gone_gaps", "V1", "diff").toFixed(3)} (`);
    // An age that shows nothing is no proof that they are alike.
    expect(words(r)).toMatch(/no sufficient evidence[^.]*“Age”/);
    expect(words(r)).toContain("does not prove");
    expect(words(r)).toContain("What the missing people would have answered in “After 1”, “After 2” cannot be judged");
  });

  it("decides by the corrected p-value", () => {
    const r = results.who_left;
    const clear = (x: DataAnalysisResult) => missingGaps(x).filter((g) => g.clear).map((g) => g.name);
    expect(clear(r)).toContain("Trust");
    expect(clear(put(put(r, "gone_gaps", (k) => k === "V1", "p", 0.01), "gone_gaps", (k) => k === "V1", "p_holm", 0.06))).not.toContain("Trust");
  });

  it("tells who is counted and compared with nobody", () => {
    expect(words(noted(results.who_left, "nothing_known", "7"))).toContain("People with nothing in any of the columns compared here: 7.");
    expect(words(noted(results.who_left, "nothing_known", "7"), "ar")).toContain("عدد من ليس لديهم أي إجابة في الأعمدة التي نقارن بها: 7.");
    expect(words(noted(results.who_left, "unknown_of_gone", "V9", ["Mood"]))).toMatch(/left this empty, so whether they differ in it cannot be judged: “Mood”/);
  });

  it("takes late answers for a hint only", () => {
    expect(words(results.who_late)).toContain("Late answers are only a hint about the people who never answered.");
    expect(whoMissingWords(results.who_late, "en")).toMatchObject({ here: "Early", gone: "Late" });
  });

  it("says in words where late begins", () => {
    const late = (group: string | null, number: number | null, day?: string) => ({ ...results.who_late, group, more: { ...results.who_late.more!, number, day } });
    expect(words(late("Day", null))).toContain("Late means after the moment in “Day” by which at least half of them had answered.");
    expect(words(late("Day", 12))).toContain("Late means from 12 on in “Day”.");
    expect(words(late("Sent", null, "2026-03-07"))).toContain("Late means from 2026-03-07 on in “Sent”.");
    // An older request can still hold a number that belongs to no column.
    expect(words(late(null, 12))).toContain("Late means the later half of the rows.");
    for (const locale of LOCALES) expect(words(late(null, 12), locale)).not.toMatch(/null|undefined|NaN/);
  });

  it("says why there is no test of all the columns together", () => {
    expect(words(noted(results.who_left, "together_unsettled"))).toContain("There is no test of all the columns together");
    expect(words(noted(results.who_left, "together_unsettled"), "ar")).toContain("لا يوجد هنا اختبار لكل الأعمدة معًا");
  });

  it("tells the small groups together, beside the larger ones", () => {
    const clear = put(put(results.who_left, "gone_tests", () => true, "p_holm", 0.0004), "gone_tests", () => true, "p", 0.0002);
    /** How many are missing of how many, in each group. */
    const groups = (...of: [name: string, gone: number, all: number][]): DataAnalysisResult => ({
      ...clear,
      tables: clear.tables.map((t) => (t.id !== "gone_shares" ? t : { ...t, rows: of.map(([name, gone, all], i) => ({ label: { key: `V3|V3=${i}`, names: ["Way", name] }, cells: t.columns.map((c) => ({ n_here: all - gone, n_gone: gone, lost_percent: (100 * gone) / all })[c.key] ?? 0) })) })),
    });
    expect(words(groups(["home", 12, 20], ["bus", 12, 30], ["campus", 8, 40]))).toContain("“Way” (p < .001). Missing: 60.0% of “home” (12 of 20), 20.0% of “campus” (8 of 40).");
    // The two cities are alike. What is clear comes from the few people in the small ones, so those are told too.
    const cities = groups(["Cairo", 30, 150], ["Giza", 31, 150], ["a", 4, 4], ["b", 4, 4], ["c", 3, 4], ["d", 3, 3]);
    expect(words(cities)).toContain("“Way” (p < .001). Missing: 20.7% of “Giza” (31 of 150), 20.0% of “Cairo” (30 of 150), 93.3% of the groups of fewer than 5 people, taken together (14 of 15).");
    expect(words(cities, "ar")).toContain("93.3% من المجموعات التي فيها أقل من 5 أشخاص معًا (14 من 15)");
    // One small group has its own name, and does not lead.
    expect(words(groups(["home", 12, 20], ["alone", 1, 1], ["campus", 8, 40]))).toContain("Missing: 60.0% of “home” (12 of 20), 20.0% of “campus” (8 of 40), 100.0% of “alone” (1 of 1).");
    // With small groups alone, they are all there is to say.
    expect(words(groups(["a", 1, 1], ["b", 1, 3]))).toContain("Missing: 100.0% of “a” (1 of 1), 33.3% of “b” (1 of 3).");
  });

  it("gives the response rate, and says that the total alone does not show who is missing", () => {
    expect(words(results.who_asked_total)).toMatch(/Of the 600 people who were asked, 200 answered\. The response rate is 33\.3\d?%/);
    expect(words(results.who_asked_total)).toContain("the number alone does not say who they are");
    expect(words(results.who_asked)).toContain("A response rate alone says nothing about bias");
  });

  it("does not take groups with nobody in the file for a group that answered least", () => {
    expect(words(results.who_asked)).toContain("From some groups of “Branch” nobody answered. Together they are 30 of the people who were asked (5.0%), and nothing about them can be judged.");
    expect(words(results.who_asked)).not.toMatch(/0(\.0+)?% of “groups with nobody/);
  });

  it("names the total that differs from the one it used", () => {
    expect(words(noted(noted(results.who_asked, "totals_differ", "450"), "totals_differ", "580"))).toContain("The response rate above uses 600, and other numbers here add up to 450, 580.");
    expect(words(noted(results.who_asked, "totals_differ", "450"), "ar")).toContain("محسوبة على 600، ومجموع أعداد أخرى هنا 450.");
  });

  it("says nothing about people who did not answer where everybody did", () => {
    const all = put(put(results.who_asked_total, "asked_people", () => true, "asked", 200), "asked_people", () => true, "rate_percent", 100);
    expect(words(all)).toContain("All of the 200 people who were asked answered, so nobody is missing among them.");
    expect(words(all)).not.toMatch(/did not answer|alone does not say who/);
    expect(words(all)).toContain("cannot be judged");
    expect(words(all, "ar")).not.toContain("من لم يجيبوا");
    // Where another list gives another total, nobody knows that everybody answered.
    expect(words(noted(all, "totals_differ", "450"))).not.toContain("nobody is missing among them");
    // No test was made, so none is described.
    const groups = { ...results.who_asked, tables: results.who_asked.tables.filter((t) => t.id !== "asked_tests") };
    expect(words(groups)).not.toContain("Chi-square");
    expect(words(results.who_asked)).toContain("Chi-square on who answered");
  });

  it("counts groups with nobody in the file among the gaps, and does not offer to correct them", () => {
    const r = results.who_population;
    const nobody = { ...r, tables: r.tables.map((t) => (t.id === "asked_groups" ? { ...t, rows: [...t.rows, { label: { key: "V7|nobody", names: ["Branch"] }, cells: t.columns.map((c) => ({ known_percent: 40, gap_points: -40 })[c.key] ?? 0) }] } : t)) } as DataAnalysisResult;
    expect(words(nobody)).toMatch(/in “Branch” \(.*\)\. The widest gap is that some groups have nobody here at all\. Together they are 40\.0% of the population\./);
    expect(words(nobody)).toContain("“Correct the sample” can do nothing for groups that have nobody here.");
    expect(words(r)).toContain("The widest gap: “East” is 10.0% of the sample and 30.0% of the population.");
    expect(words(r)).toContain("“Correct the sample” can give each group its real share");
    expect([r, nobody].map((x) => nextSteps(x, { inChapter: false, done: new Set(), tabs: new Set() }).some((step) => step.id === "realShares"))).toEqual([true, false]);
  });

  it("is not named as the next step inside itself", () => {
    expect(words(noted(results.who_late, "many_left_out", "30"))).not.toContain("“Who is missing?”");
    const other = noted(results.missing_what_if, "many_left_out", "30");
    expect(words(other)).toContain("“Who is missing?” can compare them with the others.");
    // A thesis speaks of the study and not of the app.
    for (const locale of LOCALES) {
      const { paragraphs, cautions } = buildReport(other, locale);
      const said = [...paragraphs, ...(cautions ?? [])].filter((x) => /30%/.test(plain(x))).map((x) => plain(inThesisVoice(x, locale)));
      expect(said.length, locale).toBeGreaterThan(0);
      for (const x of said) expect(x).toMatch(/(does not describe everyone|لا تصف الجميع)\.$/);
    }
  });

  it("without a list of those asked, says so beside the comparison with the population", () => {
    expect(words(results.who_population)).toContain("How many people were asked and did not answer is not known here");
    expect(words(results.who_population, "ar")).toContain("لا نعرف هنا عدد من وصلهم الاستبيان ولم يجيبوا");
  });

  it("is no evidence for a hypothesis, and the committee can still ask about it", () => {
    for (const name of WHO) {
      expect(findingsOf(results[name], "en"), name).toEqual([]);
      expect(testKey(results[name]), name).toBe(`who_${results[name].more?.task}`);
      const item = { id: name, kind: "analysis", title: null, addedAt: "x", aiDraft: null, made: null, result: noted(results[name], "rows_not_apart", "V9", ["School"]) } as unknown as AnalysisItem;
      for (const locale of LOCALES) {
        const asked = vivaQuestions([item], NEW_CHAPTER, locale).filter((q) => q.topic === "method");
        expect(asked.map((q) => q.id), name).toEqual(expect.arrayContaining(["method:who_missing", "method:rows_together"]));
        for (const q of asked) expect(q.evidence.length, `${name}, ${q.id}`).toBeGreaterThan(0);
      }
    }
  });
});

describe("what if the missing results were others", () => {
  const r = results.missing_what_if;
  const tip = (x: DataAnalysisResult, key: string, column: string, value: number | null) => put(x, "missing_tips", (k) => k === key, column, value);
  /** No factor turns, whatever the file says. */
  const steady = ["turn_low", "turn_high"].reduce((x, c) => put(put(x, "missing_tips", () => true, c, null), "missing_tips", () => true, `${c}_sd`, null), r);

  it("says from where a conclusion would change, by the nearest of the ways", () => {
    const turning = tip(tip(tip(tip(steady, "V1", "turn_low", -1.2), "V1", "turn_low_sd", -0.9), "V1", "turn_high", 0.4), "V1", "turn_high_sd", 0.3);
    expect(words(turning)).toMatch(/“Trust”: the conclusion is “(clear|not clear)” now, and would change if the missing results were higher than the filled ones by about 0\.40\d? \(0\.30 SD\)/);
    expect(words(turning, "ar")).toMatch(/«Trust»: الاستنتاج الآن «(واضح|غير واضح)»، ويتغير لو كانت النتائج الناقصة أعلى/);
  });

  it("asks the same about each side of a comparison of groups alone", () => {
    const group = r.tables.find((t) => t.id === "missing_tips")!.rows.find((x) => x.label.key.includes("="))!.label.key;
    const by = (side: string) => words(tip(tip(steady, `${group}|${side}`, "turn_low", -0.7), `${group}|${side}`, "turn_low_sd", -0.5));
    expect(by("own")).toContain("would change if the missing results of this group alone were lower than the filled ones by about");
    expect(by("ref")).toContain("would change if the missing results of the group that it is compared with alone were lower than the filled ones by about");
    expect(words(steady)).toContain("For a group, the missing results of this group alone, and of the group that it is compared with alone, were moved too.");
  });

  it("does not take a conclusion that stays for a proof", () => {
    // Nothing turned, so there is no amount to speak of.
    expect(words(steady)).not.toContain("really differ that much");
    expect(words(steady)).toContain("Within these limits the conclusion stays the same for:");
    expect(words(steady)).toContain("cannot be judged from the file");
    for (const locale of LOCALES) expect(words(steady, locale)).not.toMatch(/bias|robust|safe\b|تحيز/i);
  });

  it("is not asked where everybody gave the result", () => {
    const complete = { ...r, tables: r.tables.filter((t) => !["missing_shift", "missing_if", "missing_tips"].includes(t.id)), notes: [...r.notes, { code: "result_complete", detail: { key: "", names: [] } }] };
    expect(words(complete)).toContain("Nobody left the result empty");
    expect(words(complete)).not.toContain("What if they had answered differently?");
  });
});
