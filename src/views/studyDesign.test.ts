import { describe, expect, it } from "vitest";
import { analysisName } from "../i18n/dataAnalysis";
import { documentText } from "../i18n/chapter";
import { DEFAULT_LOOK } from "../look";
import type { AnalysisKind, Chance, DataAnalysisResult, DatasetSummary, Design, DesignRecord, Preparation } from "../types/dataAnalysis";
import { NO_CHOICES, NO_PREPARATION, preparationBy, readChoices, readPreparation } from "./analysisChoices";
import { buildReport } from "./analysisReport";
import { analysesForAi } from "./assistantPlan";
import { dataAnalysisText } from "../i18n/dataAnalysis";
import { NEW_CHAPTER, decide, resolve, type Chapter, type Hypothesis } from "./chapter";
import { entriesOf } from "./chapterEntries";
import { yoursIn } from "./chapterNeeds";
import { buildChapter } from "./chapterReport";
import { limitsOf } from "./chapterCautions";
import { claimInterval } from "./claim";
import { numbersFor, typedCards } from "./comments";
import { withMendsOf } from "./decisions";
import { findingsOf, saidWithNumbers } from "./findings";
import { nextSteps } from "./nextSteps";
import { buildMethod } from "./methodReport";
import type { AnalysisItem } from "./outputs";
import { NO_PAPERS } from "./papers";
import { buildPlain, explain } from "./plainReport";
import { groundOf } from "./planGround";
import { buildPrior, clearText } from "./priorReport";
import { newEntry, newQuestion, sizeOf, sizeRequest, type PriorBoard } from "./priorStudies";
import { buildDeck } from "./slides";
import { NEEDS, ROW_NOTES, designOfJoined, fitOf, isWithheld, rowNotes, sayChance, sharedRows, withChanceOf, withheldFrom } from "./studyDesign";
import sample from "./testData/sampleResults.json";
import { TO_THE_PERSON, inThesisVoice } from "./thesisVoice";
import { readSentences } from "./thesisSentences";
import { vivaQuestions } from "./viva";
import { NO_WORDS } from "./thesisWords";
import { NO_BOARD } from "./priorStudies";
import { NO_PLANS } from "./plansNow";
import { reportPoints } from "./toReport";
import { trialIn } from "./wideClaims";

/** Real results of the app's own sample questionnaire, which holds invented answers. */
const results = sample as unknown as Record<string, DataAnalysisResult>;
const KINDS = Object.keys(NEEDS) as AnalysisKind[];
const PAIRS: DesignRecord = { rows: "pairs", unit: "Branch", units: 60, shared: 120 };
const PLACES: DesignRecord = { rows: "places", unit: "School", units: 12, shared: 120 };
const told = (name: string, design: DesignRecord | undefined, ...notes: [code: string, ...names: string[]][]): DataAnalysisResult => ({
  ...results[name],
  preparation: { ...results[name].preparation, ...(design && { design }) },
  notes: [...notes.map(([code, ...names]) => ({ code, detail: { key: null, names } })), ...results[name].notes] as DataAnalysisResult["notes"],
});
const item = (id: string, result: DataAnalysisResult): AnalysisItem => ({ id, kind: "analysis", title: null, addedAt: "x", aiDraft: null, made: null, result });
const hypothesis = (text: string, ...ids: string[]): Hypothesis => ({ id: text, text, kind: "research", comment: "", results: ids.map((itemId) => ({ itemId, findings: null, expected: null, skip: [] })) });
const chapterOf = (...hypotheses: Hypothesis[]): Chapter => ({ ...NEW_CHAPTER, hypotheses });
const plain = (texts: string[]) => texts.join("\n").replace(/[\u200e\u200f]/g, "").replace(/\u00a0/g, " ");
const file = (patch: Partial<DatasetSummary> = {}) => ({ rows: 120, columns: [], joined: null, excluded: null, ...patch }) as unknown as DatasetSummary;

const DIFFER = "Men and women differ in satisfaction";
const pairs = told("welch", PAIRS, ["rows_not_apart", "Branch"]);

describe("the register of what each analysis needs", () => {
  it("points only to analyses that suit the rows it sends there", () => {
    for (const kind of KINDS) {
      const { rows, paired, nested } = NEEDS[kind];
      expect(["apart", "shared", "counted", "own"], kind).toContain(rows);
      if (paired) expect(NEEDS[paired], kind).toBeDefined();
      if (paired || nested) expect(rows, kind).toBe("apart");
    }
    expect(NEEDS.nested.rows).toBe("shared");
  });

  it("knows before a run whether the rows suit it", () => {
    const apart = file({ design: { rows: "apart", unit: null, units: 0, shared: 0 } });
    const inPairs = file({ design: PAIRS });
    const unit: Design = { rows: "pairs", unit: "V1" };
    for (const kind of KINDS) {
      const { rows } = NEEDS[kind];
      expect(fitOf(file(), undefined, { kind }), kind).toBe(rows === "own" ? null : "unsaid");
      expect(fitOf(apart, { rows: "apart", unit: null }, { kind }), kind).toBe(rows === "own" ? null : "fits");
      expect(fitOf(inPairs, unit, { kind }), kind).toBe(rows === "own" ? null : rows === "apart" ? "unfit" : "fits");
    }
    // A group compares them, so counting is no longer enough.
    expect(fitOf(inPairs, unit, { kind: "many_choices" })).toBe("fits");
    expect(fitOf(inPairs, unit, { kind: "many_choices", group: "V2" })).toBe("unfit");
    expect(fitOf(file({ design: PLACES }), { rows: "places", unit: "V1" }, { kind: "correlation" })).toBe("places");
    expect(fitOf(file({ design: PLACES }), { rows: "places", unit: "V1" }, { kind: "nested", group: "V1" })).toBe("fits");
    expect(fitOf(file({ design: PLACES }), { rows: "places", unit: "V1" }, { kind: "nested", group: "V2" })).toBe("places");
    // Descriptions of people from places stay true, and their intervals come out too narrow.
    expect(fitOf(file({ design: PLACES }), { rows: "places", unit: "V1" }, { kind: "descriptives" })).toBe("fits");
    expect(fitOf(file({ design: PLACES }), { rows: "places", unit: "V1" }, { kind: "reliability" })).toBe("places");
    // Four of 120 rows do not turn a result, and two people in one row are no two rows.
    expect(fitOf(file({ design: { ...PAIRS, shared: 4 } }), unit, { kind: "correlation" })).toBe("fits");
    const joined = { joined: { unit: "Branch" } } as unknown as Partial<DatasetSummary>;
    expect(fitOf(file({ design: PAIRS, ...joined }), unit, { kind: "correlation" })).toBe("fits");
    expect(sharedRows(file({ design: PLACES, ...joined }))).toEqual(PLACES);
  });
});

describe("a result whose rows go together", () => {
  it("says it first, in both languages, in every analysis and with every answer", () => {
    for (const kind of KINDS)
      for (const design of [undefined, PAIRS, { ...PAIRS, unit: null }, { ...PAIRS, rows: "times" as const }, { ...PAIRS, shared: 4 }, PLACES])
        for (const code of ROW_NOTES) {
          // Without an answer there is only the guess, and only a column can hold the same for a whole place.
          if (design ? code === "same_for_place" && design.unit === null : code !== "rows_may_share") continue;
          const r = { ...told("correlation", design, [code, "Branch"]), analysis: kind };
          for (const text of rowNotes(r, analysisName)[code]()) expect(text, `${kind}, ${code}`).not.toMatch(/undefined|null\b|“”|«»| {2}/);
        }
    expect(plain(buildReport(pairs, "en").paragraphs)).toMatch(/^This result is no evidence for or against a hypothesis, because rows that go together were taken for people who have nothing to do with each other\.\nThe rows of this file are pairs: people of one “Branch”/);
    expect(plain(buildReport(pairs, "ar").paragraphs)).toMatch(/^هذه النتيجة ليست دليلًا مع أي فرضية أو ضدها، .*\nصفوف هذا الملف أزواج/);
  });

  it("speaks of the study, and not to the person, in a thesis", () => {
    for (const design of [undefined, PAIRS, { ...PAIRS, unit: null }, { ...PAIRS, rows: "times" as const }, { ...PAIRS, shared: 4 }, PLACES])
      for (const name of ["welch", "correlation", "regression", "pls", "association"])
        for (const code of ROW_NOTES) {
          if (design ? code === "same_for_place" && design.unit === null : code !== "rows_may_share") continue;
          for (const locale of ["en", "ar"] as const) for (const text of buildReport(told(name, design, [code, "Branch"]), locale).paragraphs) expect(inThesisVoice(text, locale), `${name} ${code}`).not.toMatch(TO_THE_PERSON);
        }
  });

  it("decides nothing about a hypothesis, on any page", () => {
    const items = [item("t", pairs)];
    const h = hypothesis(DIFFER, "t");
    const [{ decision }] = entriesOf(chapterOf(h), items, "en");
    expect(decision).toMatchObject({ kind: "withheld", good: 0, total: 1 });
    for (const locale of ["en", "ar"] as const) {
      expect(documentText(locale, false).short(decision)).not.toBe("");
      const pages = [
        plain(buildChapter(chapterOf(h), items, DEFAULT_LOOK, locale).blocks!.flatMap((b) => (b.type === "text" ? [b.text] : []))),
        plain(buildPlain(items, "", locale).blocks!.flatMap((b) => (b.type === "text" ? [b.text] : []))),
      ];
      // No page may call the hypothesis supported or rejected.
      for (const page of pages) {
        expect(page).not.toMatch(/supports? the hypothesis|hypothesis is supported|not statistically significant|statistically significant/);
        expect(page).not.toMatch(/تدعم الفرض|النتيجة تؤيد|دال إحصائيًا/);
      }
    }
    expect(claimInterval(results.welch, buildReport(results.welch, "en"))).not.toBeNull();
    expect(claimInterval(pairs, buildReport(pairs, "en"))).toBeNull();
    expect(yoursIn(chapterOf(h), items, "en").unfit).toEqual([h]);
    const deck = JSON.stringify(buildDeck(items, NO_PAPERS, "en", { chapter: chapterOf(h), items }));
    expect(deck).toMatch(/[Nn]o evidence/);
    expect(vivaQuestions(items, chapterOf(h), "en").some((q) => q.id.endsWith(":rows") || q.id.includes("rows_together"))).toBe(true);
  });

  it("decides nothing from a model that came to an impossible solution, and says why", () => {
    const TEXT = "Ease raises satisfaction";
    for (const code of ["negative_variance", "constructs_not_apart", "axes_impossible_together"]) for (const name of ["sem", "sem_ordered"]) {
      const sound = results[name];
      const failed = { ...sound, notes: [...sound.notes, { code, detail: { key: "", names: ["Ease", "Satisfaction"] } }] };
      const items = [item("t", failed)];
      const h: Hypothesis = { ...hypothesis(TEXT, "t"), results: [{ itemId: "t", findings: null, expected: 1, skip: [] }] };
      expect(entriesOf(chapterOf(h), [item("t", sound)], "en")[0].decision.kind, name).not.toBe("withheld");
      const [{ decision }] = entriesOf(chapterOf(h), items, "en");
      expect(decision, name).toMatchObject({ kind: "withheld", good: 0, why: "impossible" });
      for (const [locale, short, why, supported] of [["en", "Cannot be judged from this result", "came to an impossible solution", /is supported|statistically significant/], ["ar", "لا يمكن الحكم من هذه النتيجة", "انتهى النموذج إلى حل مستحيل", /مدعوم|دالة إحصائيًا/]] as const) {
        expect(documentText(locale, false).short(decision)).toBe(short);
        const page = plain(buildChapter(chapterOf(h), items, DEFAULT_LOOK, locale).blocks!.flatMap((b) => (b.type === "text" ? [b.text] : [])));
        expect(page).toContain(why);
        expect(page).not.toMatch(supported);
      }
      const yours = yoursIn(chapterOf(h), items, "en");
      expect([yours.unfit, yours.impossible]).toEqual([[], [h]]);
      const asked = vivaQuestions(items, chapterOf(h), "en").map((q) => q.id);
      expect(asked.some((id) => id.endsWith(":impossible"))).toBe(true);
      expect(asked.some((id) => id.endsWith(":rows"))).toBe(false);
      // No step promises a decision, or a fit that means something.
      expect(nextSteps(failed, { inChapter: false, done: new Set(), tabs: null }).map((s) => s.id)).toEqual(["doubt"]);
      expect(nextSteps(sound, { inChapter: false, done: new Set(), tabs: null }).map((s) => s.id)).toContain("chapter");
      for (const [locale, why] of [["en", "the model came to an impossible solution"], ["ar", "النموذج انتهى إلى حل مستحيل"]] as const) {
        const found = findingsOf(failed, locale)[0];
        expect(saidWithNumbers(found, locale)).toContain(why);
        expect(clearText(found, locale)).toContain(why);
        expect(JSON.stringify(reportPoints({ items, words: NO_WORDS, chapter: chapterOf(h), prior: NO_BOARD, data: null, plans: NO_PLANS }, {}, locale).flatMap((x) => x.lacks))).toMatch(locale === "en" ? /impossible solution/ : /حل مستحيل/);
      }
    }
  });

  it("gives both reasons where a model has both, and where two results have one each", () => {
    const TEXT = "Ease raises satisfaction";
    const failed = { ...results.sem, notes: [...results.sem.notes, { code: "negative_variance", detail: { key: "", names: ["Ease"] } }] };
    const rows = told("sem", PAIRS, ["rows_not_apart", "Branch"]);
    const both = { ...rows, notes: [...rows.notes, ...failed.notes] };
    expect(new Set(findingsOf(both, "en").map((f) => f.withheld))).toEqual(new Set(["both"]));
    for (const locale of ["en", "ar"] as const) expect(explain(both, locale).say).toEqual(explain(rows, locale).say);
    const linked: Hypothesis = { ...hypothesis(TEXT, "a", "b"), results: ["a", "b"].map((itemId) => ({ itemId, findings: null, expected: 1, skip: [] })) };
    const why = (...of: DataAnalysisResult[]) => entriesOf(chapterOf(linked), of.map((r, i) => item("ab"[i], r)), "en")[0].decision;
    expect(why(both, both)).toMatchObject({ kind: "withheld", why: "both" });
    expect(documentText("en", false).decision(why(both, both))).toMatch(/rows that go together.*impossible solution\. For both reasons, these results are no evidence/);
    expect(documentText("ar", false).decision(why(both, both))).toMatch(/الصفوف المرتبطة.*حل مستحيل\. ولهذين السببين/);
    expect(why(both, results.sem)).toEqual(why(rows, results.sem));
    expect(why(failed, rows)).toMatchObject({ kind: "withheld", why: "mixed" });
    expect(documentText("en", false).short(why(failed, rows))).toBe("Cannot be judged from these results");
    expect(documentText("ar", false).short(why(failed, rows))).toBe("لا يمكن الحكم من هذه النتائج");
    expect(documentText("en", false).decision(why(failed, rows))).toMatch(/rows that go together.*impossible solution/);
    expect(documentText("ar", false).decision(why(failed, rows))).toMatch(/الصفوف المرتبطة.*حل مستحيل/);
    // One sound result decides alone.
    expect(why(failed, results.sem).kind).toBe(why(results.sem, results.sem).kind);
    const items = [item("a", failed), item("b", rows)];
    const yours = yoursIn(chapterOf(linked), items, "en");
    expect([yours.unfit, yours.impossible]).toEqual([[linked], [linked]]);
    const asked = vivaQuestions(items, chapterOf(linked), "en").map((q) => q.id);
    expect(["impossible", "rows"].every((end) => asked.some((id) => id.endsWith(`:${end}`)))).toBe(true);
  });

  it("leaves the decision to a result that suits the rows", () => {
    const sound = item("sound", told("anova", undefined));
    const linked = (items: AnalysisItem[]) => resolve(hypothesis(DIFFER, ...items.map((i) => i.id)).results, items, DIFFER, "en", "research");
    const alone = decide("research", linked([sound]), DIFFER);
    expect(alone.kind).not.toBe("withheld");
    expect(decide("research", linked([item("t", pairs), sound]), DIFFER)).toEqual(alone);
  });

  it("is no evidence only about the columns that a whole place shares", () => {
    const names = [...new Set(findingsOf(results.regression, "en").flatMap((f) => f.names ?? []))];
    expect(names.length).toBeGreaterThan(1);
    const [first] = results.regression.factors!.map((f) => f.name);
    const r = told("regression", PLACES, ["same_for_place", first], ["places_ignored", "School"]);
    expect(isWithheld(r)).toBe(false);
    const about = withheldFrom(r);
    expect(about({ key: "x", names: [first] })).toBe(true);
    expect(about({ key: "x", names: [results.regression.factors![1].name] })).toBe(false);
    const found = findingsOf(r, "en");
    expect(found.some((f) => f.withheld)).toBe(true);
    expect(found.some((f) => !f.withheld)).toBe(true);
  });

  it("knows such a column by its answers too, in every model that has groups as a factor", () => {
    // The result names the group ("Male") and not the column, as with private and public schools.
    const cases: [name: string, key: string, column: string, answers: string[]][] = [
      ["regression", "V1", "Gender", ["Male"]], ["whole_factor", "V4", "prog", ["general", "vocational"]], ["steps", "V1", "Gender", ["Male"]], ["steps_category", "V4", "prog", ["general", "vocational"]],
      ["ordered", "V4", "Way", ["Usual"]], ["unordered", "V4", "Way", ["Usual"]], ["counts_wide", "V4", "Way", ["Usual"]], ["waiting_groups", "V4", "Way", ["Usual", "New"]],
      ["growth", "V1", "sex", ["girl"]], ["before_after_groups", "V1", "Teaching", ["New", "Usual"]], ["fair_released", "V1", "school", ["North", "South"]], ["logistic", "V17", "Mean ease", ["Mean ease"]],
    ];
    for (const [name, key, column, answers] of cases) {
      const r: DataAnalysisResult = { ...told(name, PLACES), notes: [{ code: "same_for_place", detail: { key, names: [column] } }, ...results[name].notes] as DataAnalysisResult["notes"] };
      const found = findingsOf(r, "en");
      const about = found.filter((f) => f.key === "model" || answers.some((a) => f.label.includes(`“${a}”`) || f.label.includes(` ${a}`)));
      expect(found.some((f) => f.withheld), name).toBe(true);
      expect(about.filter((f) => !f.withheld).map((f) => f.label), name).toEqual([]);
    }
    // What the other factor says still counts, and so does a step without the column.
    const left = (name: string, key: string, column: string) => findingsOf({ ...told(name, PLACES), notes: [{ code: "same_for_place", detail: { key, names: [column] } }] as DataAnalysisResult["notes"] }, "en").filter((f) => !f.withheld).map((f) => f.key);
    expect(left("regression", "V1", "Gender").length).toBeGreaterThan(0);
    expect(left("steps_category", "V4", "prog")).toContain("step:1");
    expect(left("steps_category", "V4", "prog")).not.toContain("step:2");
  });

  it("still counts what changed in the same people, when whole classes were taught in another way", () => {
    const r = { ...told("before_after_groups", PLACES), notes: [{ code: "same_for_place", detail: { key: "V1", names: ["Teaching"] } }] as DataAnalysisResult["notes"] };
    const left = findingsOf(r, "en").filter((f) => !f.withheld).map((f) => f.key.split(":").slice(0, 2).join(":"));
    expect(left.filter((k) => k.startsWith("effect:"))).toEqual(["effect:times"]);
    expect(left.filter((k) => k.startsWith("change:")).length).toBe(2);
    // The budget of a school before and after is the same for all of its people, and so is its change.
    const measures = results.before_after_groups.tables.find((t) => t.id === "mixed_levene")!.rows.flatMap((row) => row.label.names);
    const budget = { ...r, notes: [{ code: "same_for_place", detail: { key: "V1|V2|V3", names: ["Teaching", ...measures] } }] as DataAnalysisResult["notes"] };
    expect(findingsOf(budget, "en").filter((f) => !f.withheld).map((f) => f.key)).toEqual([]);
  });

  it("says so wherever its numbers go", () => {
    const summary = (r: DataAnalysisResult) => plain(buildPlain([item("t", r)], "", "en").blocks!.flatMap((b) => (b.type === "text" ? [b.text] : [])));
    for (const name of ["welch", "regression", "correlation"]) expect(summary(told(name, PAIRS, ["rows_not_apart", "Branch"])), name).toContain("This result cannot answer the question.");
    // The chapter puts what limits an answer beside the decision.
    for (const code of ROW_NOTES) for (const locale of ["en", "ar"] as const) expect(limitsOf(told("welch", code === "rows_may_share" ? undefined : PLACES, [code, "School"]), locale), code).not.toEqual([]);
    const [reply] = numbersFor(typedCards("Do men and women differ in satisfaction?", "")[0], item("t", pairs), "en");
    expect(reply).toMatch(/p = .*\(no evidence, because the test does not suit/);
    expect(numbersFor(typedCards("Do men and women differ in satisfaction?", "")[0], item("t", results.welch), "en")[0]).not.toContain("evidence");
  });

  it("does not compare its size with an earlier study, and still says what that study found", () => {
    const study = { id: "s", name: "Salem", year: "2020", people: "70", sample: "", tool: "" };
    const entry = { ...newEntry("s"), found: "down" as const, size: "-0.4", people: ["30", "40"] as [string, string] };
    const asked = sizeRequest(sizeOf(item("t", results.welch), findingsOf(results.welch, "en")[0])!, entry, study);
    if (!asked || !("key" in asked)) throw new Error("The sizes of this test cannot be compared.");
    const board = (r: DataAnalysisResult): PriorBoard => {
      const q = newQuestion(item("t", r), findingsOf(r, "en")[0], "q");
      const compared = { key: asked.key, mine: [-0.039, -0.4, 0.3] as [number, number, number], theirs: [-0.4, -0.7, -0.1] as [number, number, number], q: 4, p: 0.04 };
      return { studies: [study], questions: [{ ...q, entries: [{ ...entry, compared }] }] };
    };
    const cells = (r: DataAnalysisResult) => JSON.stringify(buildPrior(board(r), [item("t", r)], "en").blocks);
    expect(cells(results.welch)).toContain("Q(1)");
    expect(cells(pairs)).toContain("no evidence, because the test does not suit");
    expect(cells(pairs)).not.toMatch(/Q\(1\)|[Uu]ndecided/);
  });

  it("changes nothing where only the file looks so", () => {
    const guess = told("welch", undefined, ["matched_rows", "Branch"]);
    expect(isWithheld(guess)).toBe(false);
    expect(findingsOf(guess, "en").map((f) => f.withheld)).toEqual(findingsOf(results.welch, "en").map(() => undefined));
  });
});

describe("the saved answer", () => {
  it("follows from putting two people in one row, and stays when they come from places", () => {
    expect(designOfJoined(undefined, "V1")).toEqual({ rows: "pairs", unit: "V1" });
    expect(designOfJoined({ rows: "times", unit: "V2" }, "V1")).toEqual({ rows: "times", unit: "V1" });
    expect(designOfJoined({ rows: "places", unit: "V2" }, "V1")).toEqual({ rows: "places", unit: "V2" });
  });

  const columns = [
    { key: "V1", name: "Branch", kind: "text", valid: 120, distinct: 60, answers: [] },
    { key: "V2", name: "Role", kind: "text", valid: 120, distinct: 2, answers: [{ value: 1, text: "manager", count: 60 }, { value: 2, text: "deputy", count: 60 }] },
    { key: "V3", name: "Trust", kind: "numeric", valid: 120, distinct: 30, answers: [], suspectCodes: [] },
  ].map((c) => ({ missing: 0, suspectCodes: [], ...c }));
  const data = file({ columns } as unknown as Partial<DatasetSummary>);
  const saved = (design: unknown) => readPreparation({ ...NO_PREPARATION, design });

  it("is read back as it was, and never made from something else", () => {
    for (const design of [{ rows: "apart", unit: null }, { rows: "pairs", unit: "V1" }, { rows: "times", unit: null }, { rows: "places", unit: "V1" }]) expect(saved(design)?.design).toEqual(design);
    for (const wrong of ["pairs", { rows: "both", unit: null }, { rows: "pairs" }, { rows: "pairs", unit: 1 }, null]) expect(saved(wrong)?.design, JSON.stringify(wrong)).toBeUndefined();
    expect(readPreparation({ ...NO_PREPARATION })?.design).toBeUndefined();
    // What is said of chance changes no number, so one that cannot be read takes nothing else with it.
    const rows = { rows: "pairs", unit: "V1" };
    for (const chance of [{ decided: true, groups: ["V2"] }, { decided: true, groups: null }, { decided: false, groups: null }]) expect(saved({ ...rows, chance })?.design).toEqual({ ...rows, chance });
    for (const chance of [true, { decided: "yes", groups: null }, { decided: true }, { decided: true, groups: [2] }, null]) expect(saved({ ...rows, chance })?.design, JSON.stringify(chance)).toEqual(rows);
  });

  it("follows its column to another file, and is asked again where the column is gone", () => {
    const before: Preparation = { ...NO_PREPARATION, design: { rows: "pairs", unit: "V1" } };
    expect(preparationBy(before, (key) => (key === "V1" ? "V4" : key), data).design).toEqual({ rows: "pairs", unit: "V4" });
    expect(preparationBy(before, () => "", data).design).toBeUndefined();
    expect(preparationBy({ ...before, design: { rows: "apart", unit: null } }, () => "", data).design).toEqual({ rows: "apart", unit: null });
    // The groups of chance follow their columns too. Without any of them, only that is asked again.
    const formed = (groups: string[] | null, newKey: (key: string) => string) => preparationBy({ ...before, design: { rows: "apart", unit: null, chance: { decided: true, groups } } }, newKey, data).design;
    expect(formed(["V1", "V2"], (key) => (key === "V1" ? "V4" : ""))).toEqual({ rows: "apart", unit: null, chance: { decided: true, groups: ["V4"] } });
    expect(formed(["V1", "V2"], () => "")).toEqual({ rows: "apart", unit: null });
    expect(formed(null, () => "")).toEqual({ rows: "apart", unit: null, chance: { decided: true, groups: null } });
  });

  it("stays when the two people are put in one row, and when a change of the thesis map is taken back", () => {
    const chance = { decided: true, groups: ["V2"] };
    expect(designOfJoined({ rows: "times", unit: "V3", chance }, "V1")).toEqual({ rows: "times", unit: "V1", chance });
    expect(designOfJoined({ rows: "places", unit: "V3", chance }, "V1")).toEqual({ rows: "places", unit: "V3", chance });
    expect(designOfJoined(undefined, "V1")).toEqual({ rows: "pairs", unit: "V1" });
    expect(withChanceOf({ rows: "apart", unit: null }, { rows: "pairs", unit: "V1", chance })).toEqual({ rows: "apart", unit: null, chance });
    expect(withChanceOf({ rows: "apart", unit: null, chance }, undefined)).toEqual({ rows: "apart", unit: null });
    expect(withChanceOf(undefined, { rows: "pairs", unit: "V1", chance })).toBeUndefined();
  });

  it("says in the method whether chance formed the groups, in words that the check of the thesis understands", () => {
    const said = (chance: Chance, locale: "ar" | "en") => plain(buildMethod([item("t", { ...results.welch, preparation: { ...results.welch.preparation, chance: { ...chance, here: [] } } })], locale).blocks!.flatMap((b) => (b.type === "text" ? [b.text] : [])));
    const read = (text: string, locale: "ar" | "en") => trialIn(readSentences([{ text: locale === "ar" ? "منهج الدراسة" : "Method", level: 1, bold: false, table: false }, { text, level: null, bold: false, table: false }]));
    for (const locale of ["ar", "en"] as const) {
      const n = locale === "ar" ? 1 : 0;
      for (const groups of [null, ["Group"], ["المجموعة", "Lesson"]]) {
        expect(said({ decided: true, groups }, locale)).toContain(sayChance({ decided: true, groups })[n]);
        expect(read(sayChance({ decided: true, groups })[n], locale), `${groups} ${locale}`).toBe("random");
      }
      expect(said({ decided: false, groups: null }, locale)).toContain(sayChance({ decided: false, groups: null })[n]);
      expect(read(sayChance({ decided: false, groups: null })[n], locale)).toBeNull();
    }
    expect(sayChance({ decided: true, groups: ["Group"] })[0]).toBe("Chance decided who came into which group of “Group” (random assignment).");
  });

  it("goes into a result that is calculated again, also when it was taken back", () => {
    const own: Preparation = { ...NO_PREPARATION, design: { rows: "pairs", unit: "V1" } };
    expect(withMendsOf(NO_PREPARATION, own).design).toEqual(own.design);
    expect(withMendsOf(own, NO_PREPARATION).design).toBeUndefined();
  });

  it("answers the question about the groups of a comparison", () => {
    const asked = { ...NO_CHOICES, kind: "compare_groups" as const, outcome: "V3", group: "V2", roles: { V3: "amount" as const } };
    expect(readChoices(data, asked).request).toBeNull();
    expect(readChoices({ ...data, design: { rows: "apart", unit: null, units: 0, shared: 0 } }, asked).request).not.toBeNull();
    // The result of pairs says itself what it is worth, so nobody has to answer the same twice.
    expect(readChoices({ ...data, design: PAIRS }, asked).request).not.toBeNull();
  });

  it("stands in the method, in the plan and in what the assistant reads", () => {
    const method = (r: DataAnalysisResult, locale: "ar" | "en" = "en") => plain(buildMethod([item("t", r)], locale).blocks!.flatMap((b) => (b.type === "text" ? [b.text] : [])));
    expect(method(pairs)).toContain("The answers were collected in pairs, by “Branch” (60 in all)");
    expect(method(pairs, "ar")).toContain("جُمعت الإجابات في أزواج");
    expect(method(told("welch", undefined, ["matched_rows", "Branch"]))).toContain("[Whether some of these answers belong together");
    expect(method(results.welch)).not.toMatch(/belong together/);

    const plan = (d: DatasetSummary, ...kinds: string[]) => groundOf(d, 1, new Set(kinds), "en").join("\n");
    expect(plan(file(), "correlation")).toContain("Nobody has said yet how the answers were collected.");
    expect(plan(file({ design: { rows: "apart", unit: null, units: 0, shared: 0 } }), "correlation")).not.toMatch(/Nobody has said|do not suit/);
    expect(plan(file({ design: PAIRS }), "correlation", "descriptives")).toMatch(/collected in pairs[\s\S]*will not count for or against a hypothesis: “[^”]*”\./);

    const offered = (d: DatasetSummary) => Object.fromEntries(analysesForAi(d, dataAnalysisText.en.kinds).map((a) => [a.id, a.purpose]));
    expect(offered({ ...data, design: PAIRS }).correlation).toContain("NOT SUITED TO THIS FILE: rows go together by the column “Branch” (pairs)");
    expect(offered({ ...data, design: PAIRS }).descriptives).not.toContain("NOT SUITED");
    expect(offered({ ...data, design: PLACES }).regression).toContain("LIMIT IN THIS FILE");
    expect(JSON.stringify(offered(data))).not.toMatch(/NOT SUITED|LIMIT IN/);
  });
});
