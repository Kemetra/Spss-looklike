import { describe, expect, it } from "vitest";
import type { Construct, DataAnalysisResult, JoinedPick, ReportFigure, ResultTable } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import { firstPick, resultOf, sourceOf, whyOut } from "./joinedFit";
import { sourcesOfTable } from "./joinedReport";
import { offered } from "./joinedTable";
import type { AnalysisItem } from "./outputs";
import sample from "./testData/sampleResults.json";
import { NO_WORDS, itemsIn, setName } from "./thesisWords";

type Drawn = Extract<ReportFigure, { type: "structure" }>;
const { sem, pls } = structuredClone(sample) as unknown as Record<string, DataAnalysisResult>;
const [ease, interaction, satisfaction] = sem.structure!.constructs;
const WHOLE = "Experience";
const PARTS = ["Ease", "Interaction", "Satisfaction"];

const itemOf = (result: DataAnalysisResult, id: string): AnalysisItem => ({ id, kind: "analysis", title: null, addedAt: "2026-01-01T00:00:00Z", aiDraft: null, made: null, result });
const table = (id: string, columns: string[], rows: [names: string[], cells: (number | null)[]][], at: (n: string) => string, subject?: string): ResultTable => ({
  id, subject: subject ? { key: at(subject), names: [subject] } : null, columns: columns.map((key) => ({ key, names: [] })), rows: rows.map(([names, cells]) => ({ label: { key: names.map(at).join("|"), names }, cells })),
});
const COLUMNS = ["b", "se", "z", "p", "beta", "boot_low", "boot_high"];

interface Of {
  parts?: string[];
  /** Another order of the axes: their places in the model say nothing about their names. */
  turned?: boolean;
  axes?: Construct[];
  by?: number;
  whole?: string;
}
/** A model in which Experience, made of other axes, leads to Loyalty. Without `parts` it has items of its own. */
function model({ parts, turned = false, axes = [ease, interaction, satisfaction], by = 0, whole = WHOLE }: Of): DataAnalysisResult {
  const own: Construct[] = [...axes, { name: whole, items: parts ? [] : ["Experience 1", "Experience 2"], formative: false }, { name: "Loyalty", items: ["Loyalty 1", "Loyalty 2"], formative: false }];
  const constructs = turned ? [...own].reverse() : own;
  const place = (name: string) => constructs.findIndex((c) => c.name === name);
  const at = (name: string) => `L${place(name) + 1}`;
  if (parts) constructs[place(whole)] = { ...constructs[place(whole)], parts: parts.map(place) };
  const loading = (name: string) => Number((0.612 + PARTS.indexOf(name) / 10 + by).toFixed(3));
  const rest = sem.tables.filter((t) => ["sem_test", "sem_fit"].includes(t.id));
  const made = parts
    ? [table("sem_made", ["parts", "rho_c", "ave"], [[[whole], [parts.length, 0.812 + by, 0.587 + by]]], at), table("sem_parts", COLUMNS, parts.map((p, i) => [[p], [i === 0 ? 1 : 0.9 + by, i === 0 ? null : 0.1, i === 0 ? null : 9, i === 0 ? null : 0.001, loading(p), 0.5, 0.9]]), at, whole)]
    : [];
  const paths = table("sem_paths", COLUMNS, [[[whole, "Loyalty"], [0.4 + by, 0.1, 4, 0.001, 0.487 + by, 0.3, 0.7]]], at);
  return { ...sem, printout: undefined, structure: { constructs, paths: [[place(whole), place("Loyalty")]], errors: [] }, tables: [...rest, ...made, table("sem_r2", ["r2"], [[["Loyalty"], [0.237 + by]]], at), paths], notes: [] };
}

const joined = (all: DataAnalysisResult[], pick?: Partial<JoinedPick>, digits: 2 | 3 | null = null) => {
  const sources = all.map((r, i) => sourceOf(itemOf(r, `r${i + 1}`)));
  const read = sourcesOfTable({ sources, digits }, "en", buildReport);
  const chosen = pick && offered(read, { layout: pick.layout!, table: pick.table! });
  const picked = chosen ? { layout: pick.layout!, table: pick.table!, columns: chosen.columns.map((c) => c.key), rows: chosen.rows.map((r) => r.key), ...pick } : firstPick(read);
  return resultOf({ sources, picked, digits, title: "", note: "" });
};
const loadings: Partial<JoinedPick> = { layout: "beside", table: "sem_parts", columns: ["beta"] };
const drawingsOf = (r: DataAnalysisResult, locale: "ar" | "en" = "en") => (buildReport(r, locale).figures ?? []) as Drawn[];
const arrowOf = (d: Drawn, from: string, to: string) => d.paths.find((p) => d.constructs[p.from].name === from && d.constructs[p.to].name === to);
const clean = (s: string) => s.replace(/[\u200e\u200f]/g, "").replace(/ +/g, " ").trim();

describe("two versions of a model with an axis that is made of axes", () => {
  it("are not the same when they differ only in what that axis is made of", () => {
    const r = joined([model({ parts: PARTS }), model({ parts: PARTS.slice(0, 2), turned: true, by: 0.03 })]);
    const { paragraphs, tables } = buildReport(r, "en");
    expect(paragraphs.map(clean)).toContain("“Experience” is not made of the same axes. Only in “Model 1”: “Satisfaction”.");
    expect(paragraphs.join()).not.toContain("Both versions have the same axes");
    expect(buildReport(r, "ar").paragraphs.map(clean)).toContain("«Experience» لا يتكوّن من نفس المحاور. في «النموذج 1» فقط: «Satisfaction».");
    // So the numbers of its arrows are not about the same thing.
    expect(clean(tables[0].rows[0][0])).toBe("Experience → Loyalty †");
    expect(tables[0].note).toContain("because each version measures “Experience” in its own way");
  });

  it("are the same when only the order of their axes differs", () => {
    const { paragraphs, tables } = buildReport(joined([model({ parts: PARTS }), model({ parts: [...PARTS].reverse(), turned: true, by: 0.03 })]), "en");
    expect(paragraphs).toContain("Both versions have the same axes, items and arrows.");
    expect(tables[0].rows[0][0]).not.toContain("†");
  });

  it("have only the axis that holds the others in their drawings, at one place in both", () => {
    const [one, two] = drawingsOf(joined([model({ parts: PARTS }), model({ parts: PARTS.slice(0, 2), axes: [ease, interaction], turned: true, by: 0.03 })]));
    for (const d of [one, two]) expect(d.constructs.map((c) => [c.name, "gone" in c])).toEqual([[WHOLE, false], ["Loyalty", false]]);
    expect(arrowOf(one, WHOLE, "Loyalty")).toEqual({ from: 0, to: 1, text: "0.487 †", clear: true });
    expect(arrowOf(two, WHOLE, "Loyalty")).toMatchObject({ text: "0.517 †" });
    expect(one.places).toEqual(two.places);
    expect(one.caption).not.toMatch(/Dotted|only in this version/);
  });

  it("differ too when an axis inside it has other items", () => {
    const other = [{ ...ease, items: ease.items.slice(1) }, interaction, satisfaction];
    const r = joined([model({ parts: PARTS }), model({ parts: PARTS, axes: other, by: 0.03 })]);
    const { paragraphs, tables } = buildReport(r, "en");
    expect(paragraphs.join()).toContain("The items of “Ease” differ.");
    expect(paragraphs.join()).not.toContain("not made of the same axes");
    expect(tables[0].rows[0][0]).toContain("†");
    expect(tables[0].note).toContain("measures “Ease”, “Experience” in its own way");
  });

  it("are told apart when the axis has items of its own in one of them", () => {
    const r = joined([model({ parts: PARTS }), model({ by: 0.03 })]);
    expect(buildReport(r, "en").paragraphs).toContain("“Experience” is made of axes in “Model 1” (“Ease”, “Interaction”, “Satisfaction”), and has items of its own in “Model 2”.");
    expect(buildReport(r, "ar").paragraphs).toContain("«Experience» يتكوّن من محاور في «النموذج 1» («Ease»، «Interaction»، «Satisfaction»)، وله فقرات خاصة به في «النموذج 2».");
  });

  it("show where an axis went that has arrows of its own in the other version", () => {
    const hypothesis = model({ by: 0.03 });
    hypothesis.structure!.paths.push([1, 3]);
    const r = joined([model({ parts: PARTS }), hypothesis]);
    const [one, two] = drawingsOf(r);
    expect(one.constructs.find((c) => c.name === "Interaction")).toEqual({ name: "Interaction", note: "inside “Experience”", gone: true });
    expect(drawingsOf(r, "ar")[0].constructs.find((c) => c.name === "Interaction")).toMatchObject({ note: "داخل «Experience»" });
    expect(arrowOf(one, "Interaction", WHOLE)).toMatchObject({ text: "", only: "there" });
    expect(arrowOf(two, "Interaction", WHOLE)).toMatchObject({ only: "here" });
    expect(two.constructs.some((c) => "gone" in c)).toBe(false);
    expect(buildReport(r, "en").paragraphs.map(clean)).toContain("Arrows only in “Model 2”: “Interaction” → “Experience”.");
  });

  it("write the arrows with the decimals of the table", () => {
    const both = [model({ parts: PARTS }), model({ parts: PARTS, by: 0.03 })];
    const report = buildReport(joined(both, loadings, 2), "en");
    expect(report.tables[0].rows.map((r) => r.slice(1))).toEqual([["0.61", "0.64"], ["0.71", "0.74"], ["0.81", "0.84"]]);
    expect((report.figures as Drawn[]).map((d) => arrowOf(d, WHOLE, "Loyalty")!.text)).toEqual(["0.49", "0.52"]);
    expect(arrowOf(drawingsOf(joined(both))[0], WHOLE, "Loyalty")!.text).toBe("0.487");
  });
});

describe("a joined table about an axis that is made of axes", () => {
  it("puts the loadings of one axis side by side by their names, wherever the axes stand in each model", () => {
    const r = joined([model({ parts: PARTS }), model({ parts: PARTS.slice(1), turned: true, by: 0.03 })], loadings);
    for (const locale of ["en", "ar"] as const) {
      const [t] = buildReport(r, locale).tables;
      expect(t.rows.map((x) => [clean(x[0]), ...x.slice(1).map(clean)])).toEqual([["Ease", "0.612", ""], ["Interaction †", "0.712", "0.742"], ["Satisfaction †", "0.812", "0.842"]]);
      expect(t.numbers).toEqual([[0.612, null], [0.712, 0.742], [0.812, 0.842]]);
    }
  });

  it("does not put the axes of one beside the axes of another", () => {
    const read = (all: DataAnalysisResult[]) => offered(sourcesOfTable({ sources: all.map((x, i) => sourceOf(itemOf(x, `r${i}`))), digits: null }, "en", buildReport), { layout: "beside", table: "" }).tables.map((t) => t.key);
    expect(read([model({ parts: PARTS }), model({ parts: PARTS })])).toEqual(expect.arrayContaining(["sem_parts", "sem_made"]));
    const others = read([model({ parts: PARTS }), model({ parts: PARTS, whole: "Quality" })]);
    expect(others).not.toContain("sem_parts");
    expect(others).toContain("sem_paths");
  });

  it("says under its reliability that one name stands for other axes, or for an axis that is another one inside", () => {
    const whole = { layout: "beside", table: "sem_made" } as const;
    const noteOf = (all: DataAnalysisResult[], locale: "ar" | "en" = "en") => buildReport(joined(all, whole), locale).tables[0].note!;
    const [full, less] = [model({ parts: PARTS }), model({ parts: PARTS.slice(0, 2), turned: true, by: 0.03 })];
    expect(buildReport(joined([full, less], whole), "en").tables[0].rows).toEqual([["Experience", "3", "0.812", "0.587", "2", "0.842", "0.617"]]);
    expect(noteOf([full, less])).toContain("“Experience” is not made of the same axes: only in “Model 1”: “Satisfaction”. A difference between the results can come from that too.");
    expect(noteOf([full, less], "ar")).toContain("«Experience» لا يتكوّن من نفس المحاور في كل النتائج: في «النموذج 1» فقط: «Satisfaction».");
    expect(noteOf([full, model({ parts: [...PARTS].reverse(), turned: true, by: 0.03 })])).not.toMatch(/not made of|differs too/);

    const inside = noteOf([full, model({ parts: PARTS, axes: [{ ...ease, items: ease.items.slice(1) }, interaction, satisfaction] })]);
    expect(inside).toContain("“Ease” is not made of the same items: only in “Model 1”: ");
    expect(inside).toContain("“Experience” differs too, because it is made of “Ease”. A difference between the results can come from that too.");
  });

  it("says so for three models as well, where one of them has items of its own", () => {
    const three = [model({ parts: PARTS }), model({ parts: PARTS, by: 0.01 }), model({ by: 0.03 })];
    expect(buildReport(joined(three), "en").tables[0].note).toContain("“Experience” is made of axes in “Model 1”, “Model 2” (“Ease”, “Interaction”, “Satisfaction”), and has items of its own in “Model 3”.");
  });

  it("is not taken for one that points the other way, when the preparation has an axis of that name too", () => {
    const scored = (r: DataAnalysisResult): DataAnalysisResult => ({ ...r, preparation: { ...r.preparation, scores: [{ name: WHOLE, items: 3, min: 1, max: 5, minAnswered: 0.5, total: false, partial: 0, unscored: 0 }] } });
    expect(whyOut(sourceOf(itemOf(scored(model({ parts: PARTS })), "a")), itemOf(scored(model({ parts: PARTS.slice(1) })), "b"), "en")).toBeNull();
  });

  it("follows the names that the thesis gives to the axes, in the table and in both drawings", () => {
    const names = setName(setName(NO_WORDS, WHOLE, "ar", "التجربة"), "Ease", "ar", "السهولة");
    const r = joined([model({ parts: PARTS }), model({ parts: PARTS.slice(0, 2), turned: true, by: 0.03 })], loadings);
    const [shown] = itemsIn([itemOf(r, "t")], names, "ar") as AnalysisItem[];
    const report = buildReport(shown.result, "ar");
    expect(clean(report.tables[0].rows[0][0])).toBe("السهولة †");
    for (const d of report.figures as Drawn[]) expect(d.constructs.map((c) => c.name)).toContain("التجربة");
    expect(report.paragraphs.map(clean)).toContain("«التجربة» لا يتكوّن من نفس المحاور. في «النموذج 1» فقط: «Satisfaction».");
  });
});

const PLS = ["boot_se", "t", "p", "boot_low", "boot_high"];
/** The same model in PLS-SEM, in two stages. `makes`: the axes make Experience up, and are not what it shows itself in. */
function inStages(of: Of, makes: boolean): DataAnalysisResult {
  const { structure, tables } = model(of);
  const constructs = structure!.constructs.map((c) => ({ ...c, formative: makes && Boolean(c.parts) }));
  const at = (name: string) => `L${constructs.findIndex((c) => c.name === name) + 1}`;
  const cellOf = (id: string, row: number, key: string) => { const t = tables.find((x) => x.id === id)!; return t.rows[row].cells[t.columns.findIndex((c) => c.key === key)]; };
  const strength = (_: string, i: number) => (makes ? Number((0.2 + i / 10 + (of.by ?? 0)).toFixed(3)) : cellOf("sem_parts", i, "beta"));
  const rows = (names: string[], value: (n: string, i: number) => number | null): [string[], (number | null)[]][] => names.map((n, i) => [[n], [value(n, i), 0.1, 9, 0.001, 0.1, 0.9]]);
  return {
    ...pls,
    printout: undefined,
    structure: { ...structure!, constructs },
    tables: [
      ...(of.parts ? [table(makes ? "pls_weights" : "pls_loadings", [makes ? "weight_b" : "loading", ...PLS], rows(of.parts, strength), at, of.whole ?? WHOLE)] : []),
      table("pls_loadings", ["loading", ...PLS], rows(["Loyalty 1", "Loyalty 2"], () => 0.9), (n) => n, "Loyalty"),
      table("pls_r2", ["r2", "adj_r2"], [[["Loyalty"], [0.24, 0.23]]], at),
      table("pls_paths", ["b", ...PLS], [[[of.whole ?? WHOLE, "Loyalty"], [0.487 + (of.by ?? 0), 0.1, 9, 0.001, 0.3, 0.7]]], at),
    ],
    notes: [],
  };
}

describe("two versions of a PLS model with an axis that is made of axes", () => {
  it("differ when the same axes are sides of it in one and make it up in the other", () => {
    const r = joined([inStages({ parts: PARTS }, false), inStages({ parts: PARTS, by: 0.03 }, true)]);
    const { paragraphs, tables } = buildReport(r, "en");
    expect(paragraphs).toContain("“Experience” is made up by its axes in one version, and is what they have in common in the other.");
    expect(buildReport(r, "ar").paragraphs).toContain("«Experience» تكوّنه محاوره في نسخة، وهو ما تشترك فيه في الأخرى.");
    expect(tables[0].rows[0][0]).toContain("†");
    const [one, two] = drawingsOf(r);
    expect([arrowOf(one, WHOLE, "Loyalty")!.text, arrowOf(two, WHOLE, "Loyalty")!.text]).toEqual(["0.487 †", "0.517 †"]);
    expect(one.places).toEqual(two.places);
  });

  it("are told in both ways when the axes inside it differ too", () => {
    const text = buildReport(joined([inStages({ parts: PARTS }, false), inStages({ parts: PARTS.slice(0, 2) }, true)]), "en").paragraphs.map(clean);
    expect(text).toContain("“Experience” is not made of the same axes. Only in “Model 1”: “Satisfaction”.");
    expect(text).toContain("“Experience” is made up by its axes in one version, and is what they have in common in the other.");
  });

  it("put the weights or the loadings of one axis side by side, never beside the items of another", () => {
    const beside = (id: string, makes: boolean) => joined([inStages({ parts: PARTS }, makes), inStages({ parts: PARTS.slice(1), turned: true, by: 0.03 }, makes)], { layout: "beside", table: id, columns: [makes ? "weight_b" : "loading"] }, 2);
    const [t] = buildReport(beside("pls_weights", true), "en").tables;
    expect(t.rows.map((x) => x.map(clean))).toEqual([["Ease", "0.20", ""], ["Interaction †", "0.30", "0.23"], ["Satisfaction †", "0.40", "0.33"]]);
    // The first of the tables of loadings is that of Experience, and the one of Loyalty stands apart from it.
    expect(buildReport(beside("pls_loadings#0", false), "en").tables[0].rows.map((x) => x.map(clean))).toEqual([["Ease", "0.61", ""], ["Interaction †", "0.71", "0.74"], ["Satisfaction †", "0.81", "0.84"]]);

    const read = sourcesOfTable({ sources: [WHOLE, "Quality"].map((whole, i) => sourceOf(itemOf(inStages({ parts: PARTS, whole }, true), `r${i}`))), digits: null }, "en", buildReport);
    expect(offered(read, { layout: "beside", table: "" }).tables.map((x) => x.key)).toEqual(["pls_loadings", "pls_r2", "pls_paths"]);
  });

  it("are told under a table of three models as well", () => {
    const three = [inStages({ parts: PARTS }, false), inStages({ parts: PARTS, by: 0.01 }, true), inStages({ parts: PARTS, by: 0.03 }, true)];
    expect(buildReport(joined(three), "en").tables[0].note).toContain("“Experience” is made up by its axes (formative) in “Model 2”, “Model 3”, and is what they have in common in “Model 1”. A difference between the results can come from that too.");
    const items = three.map((r, i) => ({ ...r, structure: { ...r.structure!, constructs: r.structure!.constructs.map((c) => (c.name === "Loyalty" ? { ...c, formative: i === 0 } : { ...c, formative: false })) } }));
    expect(buildReport(joined(items), "ar").tables[0].note).toContain("«Loyalty» تكوّنه فقراته (نموذج تكويني) في «النموذج 1»، وتقيسه في «النموذج 2»، «النموذج 3».");
  });
});
