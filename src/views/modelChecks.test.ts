import { describe, expect, it } from "vitest";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import { MODEL_DOUBTS, doubtAbout } from "./modelChecks";
import { publication, newChoice } from "./publication";
import sample from "./testData/sampleResults.json";
import { TO_THE_PERSON, inThesisVoice } from "./thesisVoice";

const results = sample as unknown as Record<string, DataAnalysisResult>;
const plain = (texts: string[] = []) => texts.join("\n").replace(/[\u200e\u200f]/g, "");
const noted = (name: string, ...notes: [code: string, key: string, ...names: string[]][]): DataAnalysisResult => ({
  ...results[name],
  notes: [...results[name].notes, ...notes.map(([code, key, ...names]) => ({ code, detail: { key, names } }))],
});
const MODELS = ["regression", "steps", "mediation", "moderation", "logistic", "counts_wide", "ordered", "unordered"];

describe("a doubt about a model", () => {
  it("says what it is about: a factor, a group of it, an interaction or an arrow", () => {
    const about = (key: string, names: string[], arrow: string | null = null) => doubtAbout({ key, names }, arrow);
    expect(about("V2", ["Trust"])).toBe("Trust");
    expect(about("V2|V3", ["Trust", "Age"])).toBe("Trust × Age");
    expect(about("V2|V3=2", ["Trust", "Women"])).toBe("Trust × Women");
    expect(about("V1|V3", ["Sales", "Trust"], " → ")).toBe("Trust → Sales");
    expect(about("V1|V3|V4", ["Sales", "Trust", "Age"], " → ")).toBe("Trust × Age → Sales");
    expect(about("V1|V5|V5=2", ["Sales", "City", "Other"], " → ")).toBe("City: Other → Sales");
    // A column whose groups are meant, as in the spread of a mediation.
    expect(about("V2|V2=3", ["City", "Other"])).toBe("City: Other");
    // A column that is no longer in the file keeps what is known of it.
    expect(about("V9", [])).toBe("V9");
  });

  it("names the arrow of a mediation in the reading direction of the language", () => {
    const result = noted("mediation", ["uneven_arrow", "V1|V3", "Sales", "Trust"], ["one_person_turns", "V1|V3", "Sales", "Trust"]);
    expect(plain(buildReport(result, "en").cautions)).toContain("are not safe: Trust → Sales.");
    expect(plain(buildReport(result, "ar").cautions)).toContain("الإجابة عن: Trust ← Sales.");
  });

  it("names what an interaction leads to in a mediation, also in a result from before that was kept", () => {
    const said = (...note: [string, string, ...string[]]) => plain(buildReport(noted("route_changed", note), "en").cautions);
    expect(said("curve_or_interaction", "V1|V3|V4", "Sales", "Trust", "Age")).toContain("may be only a curve: Trust × Age → Sales.");
    expect(said("curve_or_interaction", "V3|V4", "Trust", "Age")).toContain("may be only a curve: “Trust” with “Age”.");
  });

  it("names the interaction that may come from the end of a scale", () => {
    const said = (name: string, ...note: [string, string, ...string[]]) => plain(buildReport(noted(name, note), "en").cautions);
    expect(said("moderation", "end_of_scale", "V2|V3", "Trust", "Age")).toContain("only from the end of the scale: “Trust” with “Age”.");
    expect(said("route_changed", "end_of_scale", "V1|V2|V3", "Sales", "Trust", "Age")).toContain("only from the end of the scale: Trust × Age → Sales.");
  });

  it("does not make one of several interactions, also in a thesis", () => {
    for (const code of ["curve_or_interaction", "end_of_scale"]) for (const locale of ["en", "ar"] as const) {
      const two = buildReport(noted("route_changed", [code, "V1|V2|V3", "Sales", "Trust", "Age"], [code, "V1|V4|V3", "Sales", "Ease", "Age"]), locale).cautions ?? [];
      const said = two.find((t) => t.includes("Ease"))!;
      expect(said, code).toMatch(locale === "en" ? /^These interactions may (be only curves|come only from the end of the scale): Trust × Age .?→.? Sales, Ease × Age .?→.? Sales\./ : /هذه التفاعلات/);
      expect(said, code).not.toMatch(/This interaction|هذا التفاعل/);
      expect(inThesisVoice(said, locale), code).not.toMatch(TO_THE_PERSON);
      expect(inThesisVoice(said, locale), code).toMatch(/They are no evidence|فهي ليست دليلًا/);
    }
  });

  it("does not send to Welch's test where it was not calculated", () => {
    const { welch } = results;
    const without = { ...noted("welch", ["uneven_by_group", "V1", "Trust"], ["leaning_small_group", "V1", "Trust"]), tables: welch.tables.map((t) => (t.id === "t_test" ? { ...t, rows: t.rows.filter((r) => r.label.key !== "welch") } : t)) };
    expect(plain(buildReport(noted("welch", ["uneven_by_group", "V1", "Trust"]), "en").cautions)).toContain("Welch's test allows for that");
    expect(plain(buildReport(noted("anova", ["uneven_by_group", "V1", "Trust"]), "en").cautions)).toContain("Welch's test allows for that");
    expect(plain(buildReport(without, "en").cautions)).toContain("The usual test does not allow for that: it finds a difference too often.");
    expect(plain(buildReport(without, "en").cautions)).toContain("Then the test finds a difference too often");
    for (const locale of ["en", "ar"] as const) expect(plain(buildReport(without, locale).cautions)).not.toMatch(/Welch|ولش/);
  });

  it("does not make one person of two", () => {
    for (const code of ["one_person_turns", "one_person_pulls"]) {
      const one = plain(buildReport(noted("regression", [code, "V2", "Trust"]), "en").cautions);
      const two = plain(buildReport(noted("regression", [code, "V2", "Trust"], [code, "V3", "Age"]), "en").cautions);
      expect(one, code).not.toContain("another person each time");
      expect(two, code).toContain("it can be another person each time: Trust, Age.");
      expect(plain(buildReport(noted("regression", [code, "V2", "Trust"], [code, "V3", "Age"]), "ar").cautions), code).toContain("وقد يكون شخصًا مختلفًا في كل مرة");
    }
    const both = (code: string) => plain(buildReport(noted("logistic", [code, "V2", "City"], [code, "V3", "Job"]), "en").cautions);
    expect(both("one_person_group")).toContain("Each of these has a group with only one person in it: City, Job.");
    expect(both("one_person_holds")).toContain("enough to lose each of these numbers: City, Job.");
    const arrows = plain(buildReport(noted("mediation", ["bent_arrow", "V1|V3", "Sales", "Trust"], ["bent_arrow", "V4|V3", "Ease", "Trust"]), "en").cautions);
    expect(arrows).toContain("These arrows are bent and not straight lines: Trust → Sales, Trust → Ease.");
    const places = (...names: string[]) => plain(buildReport(noted("nested", ...names.map((n, i): [string, string, string] => ["changes_by_place", `V${i}`, n])), "en").cautions);
    expect(places("Trust")).toContain("This factor does not matter alike in every place: Trust.");
    expect(places("Trust", "Age")).toContain("These factors do not matter alike in every place: Trust, Age.");
  });

  it("does not advise to look for someone where too few people are the matter", () => {
    for (const name of MODELS) for (const code of ["one_person_group", "one_person_holds"]) {
      const said = plain(buildReport(noted(name, [code, "V2", "City"]), "en").cautions);
      expect(said, name).toContain(": City.");
      expect(said, name).not.toMatch(/with and without this person|Look in your file/);
    }
  });

  it("says what can be done about it, and removes or repairs nothing", () => {
    const said = (name: string, code: string) => plain(buildReport(noted(name, [code, "V2", "Trust"]), "en").cautions);
    for (const name of MODELS) for (const code of ["one_person_turns", "one_person_pulls"]) {
      expect(said(name, code), name).toContain("report the result with and without this person");
      expect(said(name, code), name).toContain("Do not leave anyone out because the result looks better that way");
    }
    // Only the regression has a page that shows who it is.
    expect(said("regression", "one_person_turns")).toContain("“Can it be trusted?” beside the regression shows who it is.");
    expect(said("logistic", "one_person_turns")).toContain("Look in your file for someone");
    // The turning point needs a quantity as its result.
    expect(said("regression", "bent_relation")).toContain("Turning point");
    for (const name of ["logistic", "counts_wide", "ordered", "unordered"]) expect(said(name, "bent_relation"), name).not.toContain("Turning point");
  });

  it("speaks of the study, and not to the person, in a thesis", () => {
    for (const locale of ["en", "ar"] as const) for (const name of [...MODELS, "welch", "mann_whitney", "correlation", "correlations", "nested"]) for (const code of MODEL_DOUBTS) {
      const doubt = noted(name, [code, "V2|V3", "Trust", "Age"]);
      const before = new Set(buildReport(results[name], locale).paragraphs);
      const added = buildReport(doubt, locale).paragraphs.filter((p) => !before.has(p));
      expect(added, `${name}, ${code}`).toHaveLength(1);
      const voiced = inThesisVoice(added[0], locale);
      expect(voiced, `${name}, ${code}`).not.toMatch(TO_THE_PERSON);
      expect(voiced, `${name}, ${code}`).toContain("Trust");
      expect(voiced, `${name}, ${code}`).not.toMatch(/[،,;؛:]$|\s$/);
    }
  });
});

describe("the checks of a model", () => {
  const notes = (r: DataAnalysisResult, locale: "ar" | "en" = "en") => buildReport(r, locale).footnotes;
  const LOOKED = "Looked for in this model";
  const COULD_NOT = "Could not be looked for in these data";
  const NO_CHECK = "This analysis has no check for";

  it("are named, also when they found nothing", () => {
    const all = noted("regression", ["looked_at", "spread"], ["looked_at", "bends"], ["looked_at", "person"]);
    const [said] = notes(all).filter((f) => f.startsWith(LOOKED));
    for (const part of ["errors that are larger for some people", "bent relationships", "one person who decides a number alone", "No warning is no proof"]) expect(said).toContain(part);
    expect(buildReport(all, "en").cautions).toEqual(buildReport(results.regression, "en").cautions);
    expect(notes(all, "ar").filter((f) => f.startsWith("تم البحث في هذا النموذج"))).toHaveLength(1);
  });

  it("are told apart from those that these data do not allow", () => {
    const some = notes(noted("logistic", ["looked_at", "person"], ["not_looked_at", "bends"]));
    expect(some.find((f) => f.startsWith(LOOKED))).not.toContain("bent");
    expect(some.find((f) => f.startsWith(COULD_NOT))).toContain("bent relationships");
  });

  /** What each result of the examples has to miss aloud. Everything that is not named here misses nothing. */
  const MISSED: Record<string, string> = {
    "spread bends person": "theories cause_map missing_answers missing_what_if importance partial nested nested_sides prediction trend_change outcomes_relation method_bias",
    "spread person": "correlation agreement turning growth growth_later raters_amounts raters_gap steady_twice",
    "bends person": "waiting_groups pls pls_groups sem sem_left_out sem_ordered ancova manova_two",
    person: "cfa cfa_ordered two_way manova before_after_groups three_times_groups groups_change unfair fair_released choices welch anova groups_three paired repeated three_times outcomes_two weighted_groups weighted_column known_mean who_left who_late",
    bends: "partial_many",
  };
  const missing = (r: DataAnalysisResult, locale: "ar" | "en" = "en") => notes(r, locale).find((f) => f.startsWith(locale === "en" ? NO_CHECK : "لا يوجد في هذا التحليل فحص"));

  it("are looked for between the columns of a correlation, which has no model", () => {
    const now = noted("correlation", ["looked_at", "spread"], ["looked_at", "bends"]);
    expect(notes(now).find((f) => f.startsWith("Looked for between these columns"))).toMatch(/errors that are larger.*bent relationships.*no proof that a correlation suits the data/);
    expect(missing(now)).not.toMatch(/errors that are larger/);
    expect(missing(now)).toMatch(/one person who decides/);
    const could_not = noted("correlation", ["not_looked_at", "spread"], ["looked_at", "bends"]);
    expect(notes(could_not).find((f) => f.startsWith(COULD_NOT))).toContain("errors that are larger");
    expect(missing(could_not)).not.toMatch(/errors that are larger/);
  });

  it("are missed aloud where an analysis has none, and only there", () => {
    const words = { spread: /errors that are larger/, bends: /\bbent\b/, person: /decides a number alone/ };
    const expected = new Map(Object.entries(MISSED).flatMap(([looks, names]) => names.split(" ").map((n) => [n, looks] as const)));
    for (const name of expected.keys()) expect(results[name], name).toBeDefined();
    for (const [name, result] of Object.entries(results)) {
      if (!result.tables) continue;
      const said = missing(result) ?? "";
      expect(Object.entries(words).filter(([, w]) => w.test(said)).map(([look]) => look).join(" "), name).toBe(expected.get(name) ?? "");
      expect(said, name).not.toContain("(");
      expect(missing(result, "ar") === undefined, name).toBe(said === "");
    }
  });

  it("name what the ordered way of a model of axes takes for granted, and only there", () => {
    for (const [name, result] of Object.entries(results)) if (result.tables) {
      const ordered = result.analysis === "sem" && result.details?.ordered === true;
      expect(/opinions behind the answers/.test(missing(result) ?? ""), name).toBe(ordered);
      expect(/آراء وراء الإجابات/.test(missing(result, "ar") ?? ""), name).toBe(ordered);
    }
    expect(missing(results.cfa_ordered)).toBeDefined();
  });

  it("are missed in profiles only where averages of another column are compared", () => {
    const { profiles } = results;
    const averages = { ...profiles, tables: [...profiles.tables, { ...profiles.tables[0], id: "profile_others" }] };
    expect(notes(averages).find((f) => f.startsWith(NO_CHECK))).toContain("one person who decides a number alone");
  });

  it("speak of periods where the rows are no people", () => {
    expect(missing(results.trend_change)).toContain("one period that decides a number alone");
    expect(missing(results.trend_change)).not.toMatch(/person|people/);
    expect(missing(results.trend_change, "ar")).toContain("فترة واحدة تحسم رقمًا وحدها");
  });

  it("do not miss a look at the spread where the errors allow for it", () => {
    expect(missing({ ...results.agreement, robust: true })).not.toContain("errors that are larger");
  });

  it("say nothing in a result from before they were made", () => {
    for (const name of MODELS) expect(notes(results[name]).some((f) => f.startsWith(LOOKED) || f.startsWith(COULD_NOT)), name).toBe(false);
  });

  it("go into a file for a reviewer, and talk to nobody there", () => {
    const result = noted("logistic", ["looked_at", "person"], ["not_looked_at", "bends"]);
    for (const locale of ["en", "ar"] as const) {
      const file = publication(buildReport(result, locale), newChoice("review"));
      expect(file.footnotes.length).toBeGreaterThan(0);
      for (const f of [...file.footnotes, ...notes(results.pls, locale)]) expect(inThesisVoice(f, locale)).not.toMatch(TO_THE_PERSON);
    }
  });
});
