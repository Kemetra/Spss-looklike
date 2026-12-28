import { describe, expect, it } from "vitest";
import type { Chance, DataAnalysisRequest, DataAnalysisResult, Design } from "../types/dataAnalysis";
import told from "../../src-tauri/crates/core/tests/data/rows_told.json";
import { NO_CHOICES, NO_PREPARATION, type Made, type SavedSession } from "./analysisChoices";
import { buildReport } from "./analysisReport";
import { findingsOf } from "./findings";
import { readOutputs, type OutputItem } from "./outputs";
import { allToday, readToday } from "./readToday";
import type { Step } from "./repeat";
import { NEEDS } from "./studyDesign";
import sample from "./testData/sampleResults.json";
import { TO_THE_PERSON, inThesisVoice } from "./thesisVoice";

const results = sample as unknown as Record<string, DataAnalysisResult>;
const work = (design?: Design, together?: SavedSession["together"], patch: Partial<SavedSession> = {}): SavedSession =>
  ({ v: 1, columns: ["Gender", "Branch", "Satisfaction"], choices: NO_CHOICES, preparation: { ...NO_PREPARATION, design }, rows: 120, ...(together && { together }), ...patch }) as SavedSession;
const step = (name: string, request: Partial<DataAnalysisRequest>, before = work(), notes: string[] = []): Step => {
  const result = { ...results[name], notes: [...notes.map((code) => ({ code, detail: { key: "V2", names: ["Branch"] } })), ...results[name].notes] };
  return { id: name, kind: "analysis", title: null, addedAt: "x", aiDraft: null, result, made: { work: before, request: { analysis: result.analysis, variables: [], categories: [], missingCodes: [], theories: [], ...request } as unknown as DataAnalysisRequest, followUp: null } as Made } as Step;
};
const welch = (before?: SavedSession, notes?: string[], patch: Partial<DataAnalysisRequest> = {}) => step("welch", { outcome: "V3", group: "V1", ...patch }, before, notes);
const PAIRS: Design = { rows: "pairs", unit: "V2" };
const PLACES: Design = { rows: "places", unit: "V2" };
const ALL = { units: 60, shared: 120, same: [] };
const codes = (s: Step) => s.result.notes.map((n) => n.code).filter((c) => /^(rows|places|same_for|matched|one_and)_/.test(c));

describe("a result from before the person said how the answers were collected", () => {
  it("is no evidence once the rows are said to be pairs, and keeps its numbers", () => {
    const before = welch();
    const read = readToday(before, work(PAIRS, ALL));
    expect(codes(read)).toEqual(["rows_not_apart"]);
    expect(findingsOf(read.result, "en").every((f) => f.withheld)).toBe(true);
    expect(read.result.tables).toBe(before.result.tables);
    expect(read.result.preparation.design).toEqual({ rows: "pairs", unit: "Branch", units: 60, shared: 120, later: true });
    // The list keeps what was calculated, and so does the way to calculate it again.
    expect(codes(before)).toEqual([]);
    expect(read.made).toBe(before.made);
    expect(readToday(before, work(PAIRS, ALL)).result).toBe(read.result);
  });

  it("follows the answer: a warning for places or a few rows, and nothing where every row is another person", () => {
    const guessed = () => welch(undefined, ["matched_rows"]);
    expect(codes(readToday(guessed(), work({ rows: "apart", unit: null })))).toEqual([]);
    expect(codes(readToday(guessed(), work(PLACES, ALL)))).toEqual(["places_ignored"]);
    expect(codes(readToday(guessed(), work(PAIRS, { ...ALL, units: 118, shared: 4 })))).toEqual(["rows_may_share"]);
    expect(codes(readToday(guessed(), work(PAIRS, { ...ALL, units: 120, shared: 0 })))).toEqual([]);
    expect(codes(readToday(step("descriptives", { variables: ["V3"] }), work(PAIRS, ALL)))).toEqual(["rows_counted"]);
    expect(codes(readToday(step("descriptives", { variables: ["V3"] }), work(PLACES, ALL)))).toEqual([]);
    expect(codes(readToday(step("reliability", { variables: ["V3"] }), work(PLACES, ALL)))).toEqual(["places_ignored"]);
  });

  it("says what the engine says, for every analysis and every answer", () => {
    for (const { request, told: codes } of told.asked)
      told.designs.forEach(({ design, found }, i) => {
        const made = { v: 1, columns: told.columns, choices: NO_CHOICES, preparation: NO_PREPARATION, rows: told.rows } as unknown as SavedSession;
        const now = { ...made, preparation: { ...NO_PREPARATION, design: design as Design }, ...(found.unit && { together: { units: found.units, shared: found.shared, same: found.same ?? [] } }) };
        const read = readToday(step("welch", request as Partial<DataAnalysisRequest>, made), now);
        const said = read.result.notes.slice(0, read.result.notes.length - results.welch.notes.length).map((n) => `${n.code} ${n.detail.key}`);
        expect(said, `${JSON.stringify(request)}, ${JSON.stringify(design)}`).toEqual(codes[i]);
      });
    // The engine never makes a table out of results.
    expect(new Set(told.asked.map((a) => a.request.analysis))).toEqual(new Set(Object.keys(NEEDS).filter((kind) => kind !== "joined")));
  });

  it("is still no evidence once the two people stand in one row", () => {
    // The person does what the app advises. The old result keeps its separate rows.
    const joined = work(PAIRS, { ...ALL, shared: 0 }, { rows: 60, preparation: { ...NO_PREPARATION, design: PAIRS, joined: { unit: "V2", role: "V1", first: "a", second: "b" } } });
    const read = readToday(welch(), joined);
    expect(codes(read)).toEqual(["rows_not_apart"]);
    expect(findingsOf(read.result, "en").every((f) => f.withheld)).toBe(true);
    expect(codes(readToday(step("descriptives", { variables: ["V3"] }), joined))).toEqual(["rows_counted"]);
    // The same where the two people come from schools: the separate rows were pairs all the same.
    const columns = ["Gender", "Branch", "Satisfaction", "School"];
    const design: Design = { rows: "places", unit: "V4" };
    const inSchools = work(design, { units: 12, shared: 60, same: [] }, { columns, rows: 60, preparation: { ...NO_PREPARATION, design, joined: { unit: "V2", role: "V1", first: "a", second: "b" } } });
    for (const before of [work(undefined, undefined, { columns }), work(design, undefined, { columns })]) {
      const was = readToday(welch(before), inSchools);
      expect(codes(was)).toEqual(["rows_not_apart"]);
      // Twelve is the number of the schools.
      expect(was.result.preparation.design).toMatchObject({ rows: "pairs", unit: "Branch", units: 0 });
      expect(buildReport(was.result, "en").paragraphs.join("\n")).toContain("The rows of this file are pairs: people of one “Branch”");
      // A result that allows for the pairs is left with the schools.
      expect(codes(readToday(step("welch", { analysis: "nested", outcome: "V3", group: "V2" }, before), inSchools))).toEqual(["places_ignored"]);
    }
  });

  it("is no evidence about a column that a whole place shares, also behind a score, and keeps what was found before", () => {
    const type = { ...ALL, units: 12, same: ["V1"] };
    const read = readToday(welch(), work(PLACES, type));
    expect(read.result.notes.slice(0, 2)).toEqual([
      { code: "same_for_place", detail: { key: "V1", names: ["Gender"] } },
      { code: "places_ignored", detail: { key: "V2", names: ["Branch"] } },
    ]);
    expect(findingsOf(read.result, "en").every((f) => f.withheld)).toBe(true);
    // What counts as no answer, and the shares to weigh by, do not make a column a part of the question.
    const beside = { group: "V4", missingCodes: [{ column: "V1", value: 9 }], more: { shares: [{ column: "V1", shares: [] }] } } as unknown as Partial<DataAnalysisRequest>;
    expect(codes(readToday(welch(undefined, undefined, beside), work(PLACES, type)))).toEqual(["places_ignored"]);
    // A column says it of all its forms, and one form only of itself.
    const by = (group: string, same: string) => codes(readToday(welch(undefined, undefined, { group }), work(PLACES, { ...type, same: [same] })));
    for (const form of ["V1", "C1", "T1x1", "R1"]) expect(by(form, "V1"), form).toEqual(["same_for_place", "places_ignored"]);
    expect(by("C1", "C1")).toEqual(["same_for_place", "places_ignored"]);
    for (const [form, other] of [["V1", "C1"], ["T1x2", "T1x1"], ["V1", "V1a"]]) expect(by(form, other), form).toEqual(["places_ignored"]);
    const scored = work(undefined, undefined, { preparation: { ...NO_PREPARATION, axes: [{ key: "S1", name: "Climate", items: ["V1", "R3"], reversed: [], min: 1, max: 5, minAnswered: 1 }] } });
    const climate = (same: string[]) => readToday(step("correlation", { variables: ["S1"] }, scored), work(PLACES, { ...type, same })).result.notes[0];
    expect(climate(["V1", "V3"])).toEqual({ code: "same_for_place", detail: { key: "S1", names: ["Climate"] } });
    expect(climate(["V1"]).code).toBe("places_ignored");
    // The engine found it by another column of places, and now no column names them.
    const found = welch(work(PLACES), ["same_for_place", "places_ignored"]);
    expect(codes(readToday(found, work({ rows: "places", unit: null })))).toEqual(["same_for_place", "places_ignored"]);
    expect(codes(readToday(found, work({ rows: "apart", unit: null })))).toEqual([]);
  });

  it("tells of chance and the groups by the answer of today, and changes nothing else", () => {
    const by = (chance?: Chance, before?: SavedSession, patch?: Partial<DataAnalysisRequest>) => readToday(welch(before, undefined, patch), work({ rows: "apart", unit: null, ...(chance && { chance }) }));
    const lots: Chance = { decided: true, groups: ["V1"] };
    const said = (s: Step) => s.result.preparation.chance;
    expect(said(by())).toBeUndefined();
    expect(said(by({ decided: false, groups: null }))).toEqual({ decided: false, groups: null, here: [], keys: {} });
    expect(said(by({ decided: true, groups: null }))).toEqual({ decided: true, groups: null, here: [], keys: {} });
    expect(said(by(lots))).toEqual({ decided: true, groups: ["Gender"], here: ["Gender"], keys: { V1: "Gender" } });
    // The answer names columns of the file, and a result can use another form of one, or none of them.
    expect(said(by(lots, undefined, { group: "C1" }))?.here).toEqual(["Gender"]);
    expect(said(by(lots, undefined, { group: "V2" }))).toMatchObject({ decided: true, groups: ["Gender"], here: [] });
    // The numbers and the notes are those of the engine, also where the rows were said before.
    const before = welch(work(PAIRS), ["rows_not_apart"]);
    const read = readToday(before, work({ ...PAIRS, chance: lots }, ALL));
    expect(read.result.notes).toBe(before.result.notes);
    expect(read.result.tables).toBe(before.result.tables);
    expect(readToday(before, work({ ...PAIRS, chance: lots }, ALL)).result).toBe(read.result);
    expect(said(readToday(before, work({ ...PAIRS, chance: { decided: false, groups: null } }, ALL)))).toMatchObject({ decided: false });
    expect(before.result.preparation).not.toHaveProperty("chance");
    // What was said later counts, also when it is taken back. Where nothing is known of today, the result keeps what was said then.
    const then = work({ rows: "apart", unit: null, chance: lots });
    expect(said(by({ decided: false, groups: null }, then))).toMatchObject({ decided: false });
    expect(said(by(undefined, then))).toBeUndefined();
    expect(said(readToday(welch(then), null))).toMatchObject({ groups: ["Gender"], here: ["Gender"] });
  });

  it("says nothing of chance where a column can be the same under a new name", () => {
    const lots = (chance: Chance, columns: string[]) => readToday(welch(), work({ rows: "apart", unit: null, chance }, undefined, { columns })).result.preparation.chance;
    const [first, both] = [{ decided: true, groups: ["V1"] }, { decided: true, groups: ["V1", "V2"] }];
    expect(lots(first, ["Sex", "Branch", "Satisfaction"])).toBeUndefined();
    // Of two columns that chance filled, the one of this result has gone since.
    expect(lots({ decided: true, groups: ["V1"] }, ["Branch", "Satisfaction"])).toBeUndefined();
    expect(lots(both, ["Gender", "Branch", "Satisfaction"])).toMatchObject({ here: ["Gender"] });
    // A column that came to the file later is not one of this result.
    expect(lots({ decided: true, groups: ["V4"] }, ["Gender", "Branch", "Satisfaction", "Course"])).toMatchObject({ decided: true, groups: ["Course"], here: [] });
    // A column that this result does not use can go, and without names there is nothing to compare.
    expect(lots(first, ["Gender", "Satisfaction"])).toMatchObject({ here: ["Gender"] });
    expect(lots({ decided: true, groups: null }, ["Sex", "Satisfaction"])).toMatchObject({ decided: true, groups: null, here: [] });
    expect(lots({ decided: false, groups: null }, ["Sex", "Satisfaction"])).toMatchObject({ decided: false });
  });

  it("takes the name of the column from a row that names its answer too, also with two people in one row", () => {
    const lots: Design = { rows: "pairs", unit: "V2", chance: { decided: true, groups: ["V1"] } };
    const table = (key: string, ...names: string[]) => ({ ...results.welch.tables[0], rows: [{ label: { key, names }, cells: [] }] });
    const said = (group: string, ...tables: ReturnType<typeof table>[]) => {
      const one = step("logistic", { variables: [group] });
      return readToday({ ...one, result: { ...one.result, tables } } as Step, work(lots, ALL)).result.preparation.chance;
    };
    expect(said("V1a", table("V1a|V1a=2", "Gender (first)", "man"))).toMatchObject({ here: ["Gender (first)"], keys: { V1a: "Gender (first)" } });
    expect(said("V1", table("step2|V1|V1=2", "Are you a man or a woman?", "man"))).toMatchObject({ here: ["Are you a man or a woman?"] });
    // One name for two columns together is the name of neither.
    expect(said("V1", table("V1|V3", "Both together"))).toMatchObject({ here: ["Gender"] });
    // Where the result has only the answer, the column goes by its name in the file.
    expect(said("V1a", table("V1a=2", "man"))).toMatchObject({ here: ["Gender"], keys: { V1a: "Gender" } });
  });

  it("is not taken from a damaged file", () => {
    const { result } = welch();
    const read = (chance?: unknown) => readOutputs({ v: 1, items: [{ ...welch(), made: null, result: { ...result, preparation: { ...result.preparation, ...(chance !== undefined && { chance }) } } }] })?.items.length;
    expect([read(), read({ decided: true, groups: ["Gender"], here: ["Gender"] })]).toEqual([1, 1]);
    expect([true, { decided: true, groups: ["Gender"] }, { decided: 1, groups: null, here: [] }].map(read)).toEqual([0, 0, 0]);
  });

  it("knows a construct that is nothing but the column of the groups", () => {
    const structure = { constructs: [{ name: "Programme", items: ["V1"] }, { name: "Mood", items: ["V1", "V3"] }], paths: [[0, 1]] };
    const made = step("pls", { structure } as unknown as Partial<DataAnalysisRequest>);
    expect(readToday(made, work({ rows: "apart", unit: null, chance: { decided: true, groups: ["V1"] } })).result.preparation.chance?.here).toContain("Programme");
    expect(readToday(made, work({ rows: "apart", unit: null, chance: { decided: true, groups: ["V1"] } })).result.preparation.chance?.here).not.toContain("Mood");
  });

  it("finds the column of the groups under another number, and under its long name", () => {
    const now = work({ rows: "apart", unit: null, chance: { decided: true, groups: ["V2"] } }, undefined, { columns: ["Branch", "Gender", "Satisfaction"] });
    const old = welch();
    const read = readToday({ ...old, result: { ...old.result, group: "Are you a man or a woman?" } } as Step, now);
    expect(read.result.preparation.chance).toEqual({ decided: true, groups: ["Gender"], here: ["Are you a man or a woman?"], keys: { V1: "Are you a man or a woman?" } });
  });

  it("knows a column whose question is its name in the result, as in a file of SPSS", () => {
    const places = (columns: string[], ...same: string[]) => work(PLACES, { units: 12, shared: 120, same }, { columns });
    const names = ["type", "school", "calm", "trust", "effort"];
    // The file calls the column "type", and the tables, the findings and the decision call it "Kind of school".
    const asked: [name: string, request: Partial<DataAnalysisRequest>, patch: Partial<DataAnalysisResult>, key: string, called: string][] = [
      ["welch", { outcome: "V3", group: "V1" }, { group: "Kind of school" }, "V1", "Kind of school"],
      ["welch", { outcome: "V3", group: "V4" }, { outcome: "How calm are you?" }, "V3", "How calm are you?"],
      ["two_way", { outcome: "V3", group: "V4", second: "V1" }, { second: "Kind of school" }, "V1", "Kind of school"],
      ["mediation", { outcome: "V3", model: { focal: "V4", mediators: ["V5", "V1"], moderator: null, serial: false } }, { model: { ...results.mediation.model!, mediators: ["Effort", "Kind of school"] } }, "V1", "Kind of school"],
      ["mediation", { outcome: "V3", model: { focal: "V1", mediators: ["V5"], moderator: null, serial: false } }, { model: { ...results.mediation.model!, focal: "Kind of school" } }, "V1", "Kind of school"],
      ["moderation", { outcome: "V3", model: { focal: "V4", mediators: [], moderator: "V1", serial: false } }, { model: { ...results.moderation.model!, moderator: "Kind of school" } }, "V1", "Kind of school"],
      ["pls", { structure: { constructs: [{ name: "A", items: ["V3", "V1"] }], paths: [] } as unknown as DataAnalysisRequest["structure"] }, { structure: { ...results.pls.structure!, constructs: [{ ...results.pls.structure!.constructs[0], items: ["How calm are you?", "Kind of school"] }] } }, "V1", "Kind of school"],
    ];
    for (const [name, request, patch, key, called] of asked) {
      const old = step(name, { analysis: results[name].analysis, ...request } as Partial<DataAnalysisRequest>, work(undefined, undefined, { columns: names }));
      const read = readToday({ ...old, result: { ...old.result, ...patch } } as Step, places(names, key));
      expect(read.result.notes[0], `${name} ${called}`).toEqual({ code: "same_for_place", detail: { key, names: [called] } });
    }
    // The rows of a table have the names of the others.
    const label = results.regression.tables.flatMap((t) => t.rows.map((r) => r.label)).find((l) => /^V\d+$/.test(l.key) && l.names.length === 1)!;
    const many = Array.from({ length: 40 }, (_, i) => `q${i + 1}`);
    const old = step("regression", { outcome: "V39", variables: [label.key] }, work(undefined, undefined, { columns: many }));
    const now = work({ rows: "places", unit: "V40" }, { units: 12, shared: 120, same: [label.key] }, { columns: many });
    expect(readToday(old, now).result.notes[0].detail.names).toEqual(label.names);
    // So nothing of it decides, although the names differ.
    const groups = step("welch", { outcome: "V3", group: "V1" }, work(undefined, undefined, { columns: names }));
    expect(groups.result.group).not.toBe("type");
    expect(findingsOf(readToday(groups, places(names, "V1")).result, "en").every((f) => f.withheld)).toBe(true);
  });

  it("warns about one group of the file, whose rows only a new calculation can count", () => {
    const managers = () => welch(undefined, undefined, { only: { column: "V1", text: "Male", groups: 2 } } as Partial<DataAnalysisRequest>);
    const read = readToday(managers(), work(PAIRS, ALL));
    expect(codes(read)).toEqual(["rows_may_share"]);
    expect(buildReport(read.result, "en").paragraphs.join("\n")).toContain("This result looks at one group of them, and two rows that go together may stand in it.");
    expect(codes(readToday(managers(), work(PLACES, ALL)))).toEqual(["places_ignored"]);
    for (const locale of ["en", "ar"] as const) for (const text of buildReport(read.result, locale).paragraphs) expect(inThesisVoice(text, locale)).not.toMatch(TO_THE_PERSON);
  });

  it("stays as it is where nobody has said anything new, or where the result allows for it", () => {
    const joined = { ...NO_PREPARATION, design: PAIRS, joined: { unit: "V2", role: "V1", first: "a", second: "b" } };
    const kept: [Step, SavedSession | null][] = [
      [welch(), null],
      [welch(), work()],
      [welch(work(PAIRS)), work(PAIRS, ALL)],
      [welch(undefined, undefined, { group: "V2" }), work(PAIRS, ALL)],
      [welch(work(undefined, undefined, { preparation: { ...joined, design: undefined } })), work(PAIRS, ALL)],
    ];
    for (const [s, now] of kept) expect(readToday(s, now)).toBe(s);
    const note = { id: "n", kind: "text", title: null, addedAt: "x", text: "" } as OutputItem;
    const items = [welch(), note];
    expect(allToday(items, () => work())).toBe(items);
    expect(allToday(items, () => work(PAIRS, ALL)).map((i) => i.id)).toEqual(["welch", "n"]);
  });
});
