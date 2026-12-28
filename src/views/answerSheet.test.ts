import { describe, expect, it } from "vitest";
import { answerSheetText } from "../i18n/answerSheet";
import type { DataColumn, DatasetSummary } from "../types/dataAnalysis";
import type { SheetCheck } from "../types/answerSheet";
import type { Scale } from "../types/planning";
import { NO_SHEET, goneScales, readSheetForm, sheetOf, withScale, type SheetForm } from "./answerSheet";
import { NO_PREPARATION } from "./analysisChoices";
import { matchScale } from "./scales";
import { sheetFindings } from "./sheetCheck";

const scale = (id: string, name: string, items: string[], more: Partial<Scale> = {}): Scale => ({
  id, name, source: "", min: 1, max: 5, answers: [], minAnswered: 0.8, total: null,
  axes: [{ name: "One", items: items.slice(0, 2).map((text) => ({ text, reversed: false })) }, { name: "Two", items: items.slice(2).map((text, i) => ({ text, reversed: i === 1 })) }], ...more,
});
const LIBRARY = [scale("a", "Trust", ["I trust them", "They help me", "They listen", "They forget me"]), scale("b", "Climate", ["They listen", "It is calm", "We talk", "We argue"], { answers: [1, 2, 3, 4, 5].map((value) => ({ value, text: `word ${value}` })) })];
const form = (patch: Partial<SheetForm>): SheetForm => ({ ...NO_SHEET, scales: [{ id: "a", letter: 0 }, { id: "b", letter: 1 }], ...patch });
const made = (patch: Partial<SheetForm>, locale: "ar" | "en" = "en") => {
  const found = sheetOf(form(patch), LIBRARY, locale);
  if (!("sheet" in found)) throw new Error(found.problem);
  return found.sheet;
};
const problem = (patch: Partial<SheetForm>) => {
  const found = sheetOf(form(patch), LIBRARY, "en");
  return "problem" in found ? [found.problem, found.at] : null;
};

describe("the sheet for the answers", () => {
  it("has a column for every question, also when two scales hold the same sentence", () => {
    const { dictionary, rows } = made({ groups: [{ name: "sex", answers: "male\nfemale" }, { name: "age", answers: "" }] });
    expect(dictionary.columns.map((c) => c.name)).toEqual(["sex", "age", "A1: I trust them", "A2: They help me", "A3: They listen", "A4: They forget me", "B1: They listen", "B2: It is calm", "B3: We talk", "B4: We argue"]);
    expect(dictionary.columns[5]).toMatchObject({ holds: "item", scale: "Trust", axis: "Two", reversed: true });
    expect(dictionary.columns[6].answers[4]).toEqual({ value: 5, text: "word 5" });
    expect(rows).toEqual([]);
  });

  it("gives codes to pairs that name nobody", () => {
    const { dictionary, rows } = made({ person: "code", pair: "family", role: "role", roles: ["mother", "father"], count: "٢", noAnswer: "99" });
    expect(rows).toEqual([["S001", "P001", "mother"], ["S002", "P001", "father"], ["S003", "P002", "mother"], ["S004", "P002", "father"]]);
    expect(dictionary.columns.slice(0, 3).map((c) => c.holds)).toEqual(["person", "pair", "role"]);
    expect(dictionary.noAnswer).toBe(99);
    // The number of codes was typed before the person took the codes away.
    expect(made({ count: "5" }).rows).toEqual([]);
  });

  it("names what is missing", () => {
    expect(problem({ scales: [] })).toEqual(["empty", undefined]);
    expect(problem({ scales: [{ id: "gone", letter: 0 }] })).toEqual(["empty", undefined]);
    expect(problem({ groups: [{ name: " ", answers: "" }] })).toEqual(["name", undefined]);
    expect(problem({ groups: [{ name: "sex", answers: "male" }] })).toEqual(["answers", "sex"]);
    expect(problem({ groups: [{ name: "Sex", answers: "" }, { name: "sex", answers: "" }] })).toEqual(["twice", "sex"]);
    expect(problem({ pair: "family", role: "role", roles: ["mother", "Mother"] })).toEqual(["roles", undefined]);
    expect(problem({ noAnswer: "3" })).toEqual(["no_answer", undefined]);
    for (const noAnswer of ["9.5", "0x10", "1e2"]) expect(problem({ noAnswer })).toEqual(["no_answer", undefined]);
    expect(problem({ noAnswer: "99", groups: [{ name: "x", answers: "1\n99" }] })).toEqual(["no_answer", undefined]);
    expect(problem({ noAnswer: "99", groups: [{ name: "x", answers: "1\n99.0" }] })).toEqual(["no_answer", undefined]);
    // A tick without a name is a problem that is named, and no column that is left out.
    for (const key of ["person", "place"] as const) for (const name of ["", "  "]) expect(problem({ [key]: name })).toEqual(["column", undefined]);
    expect(problem({ pair: "", role: "role", roles: ["a", "b"] })).toEqual(["column", undefined]);
    expect(problem({ pair: "family", role: " ", roles: ["a", "b"] })).toEqual(["column", undefined]);
    expect(problem({ person: "code", count: "many" })).toEqual(["count", undefined]);
  });

  it("explains every column in both languages", () => {
    for (const locale of ["ar", "en"] as const) {
      const { meanings, dictionary, rtl } = made({ pair: "family", role: "role", roles: ["a", "b"], noAnswer: "99" }, locale);
      expect(meanings).toHaveLength(dictionary.columns.length + 1);
      expect(new Set(meanings.map((r) => r.length))).toEqual(new Set([7]));
      expect(meanings[6][5]).toBe(answerSheetText[locale].file.reversed);
      expect(rtl).toBe(locale === "ar");
    }
  });

  it("keeps the letter of a scale when another one goes, because the sheet may be out already", () => {
    const names = (patch: Partial<SheetForm>) => made(patch).dictionary.columns.map((c) => c.name.slice(0, 2));
    const left = form({}).scales.filter((s) => s.id !== "a");
    expect(names({ scales: left })).toEqual(["B1", "B2", "B3", "B4"]);
    expect(withScale(left, "a")).toEqual(form({}).scales);
    const without = LIBRARY.slice(1);
    const found = sheetOf(form({}), without, "en");
    expect("sheet" in found && found.sheet.dictionary.columns[0].name).toBe("B1: They listen");
    expect(goneScales(form({}), without)).toEqual([{ id: "a", letter: "A" }]);
    expect(goneScales(form({}), LIBRARY)).toEqual([]);
  });

  it("says that the number for no answer is not for questions where people write a number", () => {
    const { meanings } = made({ noAnswer: "99", groups: [{ name: "sex", answers: "male\nfemale" }, { name: "age", answers: "" }] });
    const t = answerSheetText.en.file;
    expect(meanings.slice(1, 4).map((m) => m[6])).toEqual([t.writeCode(99), t.leaveEmpty, t.writeCode(99)]);
  });

  it("is recognised by the scale library when it comes back", () => {
    const { dictionary } = made({});
    const columns = dictionary.columns.map((c, i) => ({ key: `V${i + 1}`, name: c.name, description: null, origin: null, kind: "numeric", categorical: true, answers: [1, 2, 3, 4, 5].map((value) => ({ value, text: String(value), count: 3 })) })) as unknown as DataColumn[];
    const data = { columns } as DatasetSummary;
    for (const [i, s] of LIBRARY.entries()) {
      // The sentence that both scales hold comes from the columns of this one.
      expect(matchScale(data, NO_PREPARATION, s).flat()).toEqual([1, 2, 3, 4].map((k) => ({ column: `V${i * 4 + k}`, unsure: false })));
    }
    // Two sentences of three stand in the other scale too, which comes first in the file.
    const [mother, father] = ["We play", "We work"].map((last, i) => scale(`${i}`, `${i}`, ["I am calm", "I listen", last]));
    const twins = { columns: [mother, father].flatMap((s, i) => s.axes.flatMap((a) => a.items).map((item, k) => ({ ...columns[0], key: `V${i * 3 + k + 1}`, name: `${"AB"[i]}${k + 1}: ${item.text}` }))) } as unknown as DatasetSummary;
    expect(matchScale(twins, NO_PREPARATION, father).flat().map((m) => m.column)).toEqual(["V4", "V5", "V6"]);
    // Its own column is gone, so the sentence of the other scale is a guess.
    const without = { columns: twins.columns.filter((c) => c.key !== "V4") } as DatasetSummary;
    expect(matchScale(without, NO_PREPARATION, father).flat()).toEqual([{ column: "V1", unsure: true }, { column: "V5", unsure: false }, { column: "V6", unsure: false }]);
    // Also when only one of its own columns is left.
    const last = { columns: twins.columns.filter((c) => c.key !== "V4" && c.key !== "V5") } as DatasetSummary;
    expect(matchScale(last, NO_PREPARATION, father).flat()).toEqual([{ column: "V1", unsure: true }, { column: "V2", unsure: true }, { column: "V6", unsure: false }]);
    // The other scale holds all three sentences, and one of its own columns is gone.
    const named = (names: string[]) => ({ columns: names.map((name, i) => ({ ...columns[0], key: `V${i + 1}`, name })) }) as unknown as DatasetSummary;
    const unsure = (names: string[]) => matchScale(named(names), NO_PREPARATION, mother).flat().map((m) => m.unsure);
    expect(unsure(["A1: I am calm", "A2: I listen", "A3: We play", "B2: I listen", "B3: We play"])).toEqual([false, true, true]);
    // Axes with letters of their own are one scale.
    const parts = { columns: ["T1: I am calm", "T2: I listen", "C1: We play", "sex"].map((name, i) => ({ ...columns[0], key: `V${i + 1}`, name })) } as unknown as DatasetSummary;
    expect(matchScale(parts, NO_PREPARATION, mother).flat().every((m) => m.column && !m.unsure)).toBe(true);
    // The second column of one name, as the app calls it.
    const copies = { columns: ["I am calm", "I listen", "We play", "I am calm (2)"].map((name, i) => ({ ...columns[0], key: `V${i + 1}`, name })) } as unknown as DatasetSummary;
    expect(matchScale(copies, NO_PREPARATION, mother).flat().map((m) => m.unsure)).toEqual([true, false, false]);
    // Where nothing tells the two apart, the person has to look.
    const same = { columns: twins.columns.map((c, i) => ({ ...c, name: `${"AB"[Math.floor(i / 3)]}${(i % 3) + 1}: ${["I am calm", "I listen", "We play"][i % 3]}` })) } as DatasetSummary;
    expect(matchScale(same, NO_PREPARATION, mother).flat().every((m) => m.unsure)).toBe(true);
  });

  it("reads what was kept, and nothing that is broken", () => {
    const kept = form({ person: "code", roles: ["a", "b"], groups: [{ name: "x", answers: "1\n2" }] });
    expect(readSheetForm(JSON.parse(JSON.stringify(kept)))).toEqual(kept);
    for (const raw of [null, 5, [], { scales: [1], roles: "x", groups: [{ name: 1 }], count: 3 }]) expect(readSheetForm(raw)).toEqual(NO_SHEET);
  });
});

describe("a filled sheet", () => {
  const fine: SheetCheck = { fileName: "a.csv", sheet: null, sheets: [], rows: 6, waiting: 0, isOther: false, missing: [], extra: [], doubled: [], placesUnnamed: [], noResult: [], noResultTotal: 0, merged: [], columns: [], peopleTwice: [], peopleTwiceTotal: 0, peopleUnnamed: [], pairs: 3, pairProblems: [], pairsUnnamed: [], alike: [] };
  const clean = (s: string) => s.replace(/[\u200e\u200f\u2066-\u2069]/g, "");
  const said = (patch: Partial<SheetCheck>, locale: "ar" | "en" = "en") => {
    const { mend, know } = sheetFindings({ ...fine, ...patch }, locale);
    return { mend: mend.map(clean), know: know.map(clean) };
  };

  it("says nothing when everything fits", () => {
    for (const locale of ["ar", "en"] as const) expect(said({}, locale)).toEqual({ mend: [], know: [] });
  });

  it("asks about a column under another name, and does not take it by itself", () => {
    const { mend, know } = said({ missing: ["A1: I trust my colleague", "B2: It is calm"], extra: ["A1: I trust my colleagues", "notes"] });
    expect(mend[0]).toBe("Not in the file: “B2: It is calm”.");
    expect(mend[1]).toContain("“A1: I trust my colleague” is missing, and “A1: I trust my colleagues” looks like it.");
    expect(know).toEqual(["Columns that the study does not know: “notes”."]);
  });

  it("names pairs, codes and answers with their rows, and how many there are", () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ text: `P${i}`, rows: [i + 2], count: 1 }));
    const patch: Partial<SheetCheck> = {
      columns: [{ name: "sex", empty: 2, noAnswer: 1, unknown: [{ text: "man", rows: [4, 9], count: 2 }, { text: "Male", rows: [5], count: 1 }], unknownTotal: 2, spelled: [["Male", "male"]], mixed: true }],
      peopleTwice: [{ text: "S1", rows: [2, 3], count: 2 }], peopleTwiceTotal: 1,
      pairProblems: [{ problem: "half", total: 41, pairs: many }, { problem: "twice", total: 1, pairs: [{ text: "Q", rows: [7, 8], count: 2 }] }],
      alike: [{ column: "Pair", names: ["P1", "p-01"] }],
    };
    const { mend, know } = said(patch);
    expect(mend.join("\n")).toContain("“sex” has answers that the study does not know: “man” (rows 4, 9).");
    expect(mend.join("\n")).toContain("One code stands in more than one row: “S1” (rows 2, 3).");
    expect(mend.join("\n")).toContain("In one pair one role stands more than once, so nobody knows who belongs together: “Q” (rows 7, 8).");
    expect(mend.join("\n")).toContain("“P1”, “p-01”");
    expect(know[0]).toMatch(/^In 41 pairs only one of the two answered: “P0” \(row 2\).*and 35 more\.$/);
    expect(know[1]).toBe("Without an answer: “sex” (3).");
    expect(mend.join("\n")).toContain("In “sex” only capital letters differ from the study: “Male” (row 5) instead of “male”.");
    const ar = said(patch, "ar");
    expect([ar.mend.length, ar.know.length]).toEqual([mend.length, know.length]);
    expect([...ar.mend, ...ar.know].join("")).not.toMatch(/undefined|NaN|null/);
  });

  it("does not praise a sheet that nobody filled, or another table", () => {
    expect(said({ rows: 0, waiting: 6 })).toEqual({ mend: ["Nobody has answered yet: 6 rows have only codes."], know: [] });
    expect(said({ isOther: true, missing: ["A1"] }).mend).toHaveLength(1);
    expect(said({ isOther: true, missing: ["SEX", "Role"], extra: ["sex", "role"] }).mend[0]).toContain("“SEX” is missing, and “sex” looks like it.");
    expect(said({ waiting: 1 }).know[0]).toMatch(/^1 row has only codes and no answers\. It is left out/);
    const column = { name: "age", noAnswer: 0, unknown: [], unknownTotal: 0, spelled: [], mixed: false };
    expect(said({ columns: [{ ...column, empty: 6 }] })).toEqual({ mend: ["Nobody answered: “age”."], know: [] });
    const more = said({ doubled: ["A1"], placesUnnamed: [4], noResult: ["A2"], noResultTotal: 6, merged: [2], pairProblems: [{ problem: "two_places", total: 1, pairs: [{ text: "P1", rows: [2, 3], count: 2 }] }] });
    expect([more.mend.length, more.know]).toEqual([4, ["In one pair the two people stand in different places: “P1” (rows 2, 3)."]]);
  });

  it("does not stand still when a whole file has other names", () => {
    const names = (letter: string) => Array.from({ length: 1000 }, (_, i) => `${letter}${i}: a question of some length number ${i}`);
    const start = performance.now();
    said({ missing: names("A"), extra: names("B") });
    said({ missing: names("A").slice(0, 200), extra: names("B").slice(0, 200) });
    expect(performance.now() - start).toBeLessThan(2000);
  });
});
