import type { Dictionary, Meaning } from "../types/answerSheet";
import type { Coverage, CoverageForm } from "../types/coverage";
import type { DataColumn, DatasetSummary, Design } from "../types/dataAnalysis";
import type { Scale } from "../types/planning";
import { goneScales, sheetOf, type SheetForm } from "./answerSheet";
import { fileColumns, ownName } from "./analysisChoices";

/**
 * What the sheet for the answers said of the people, beside an open file. It is offered where the same is asked again,
 * and is never taken for the answer: the sheet may belong to another study, and the file may have come back otherwise.
 */
export interface SheetSays {
  /** What a press can say of the rows of this file. Two of them when the sheet names pairs and places: an answer can hold one. */
  offers: Offer[];
  /** Who of the two answered, as the file writes it, in the order of the sheet. null: the file does not hold exactly these two. */
  role: { key: string; name: string; people: [string, string] } | null;
  /** What does not fit between the sheet and the file. */
  conflicts: SheetConflict[];
}

export type Offer = { rows: "pairs" | "places"; unit: string; name: string } | { rows: "apart"; unit: null; name: string };
export type SheetConflict =
  /** The sheet has this column, and the file has not. */
  | { code: "gone"; holds: "pair" | "place" | "role"; name: string }
  /** No two rows have the same code, so nothing goes together by it. */
  | { code: "alone"; name: string }
  /** The same code in every row, or none at all. */
  | { code: "one"; name: string }
  /** More rows than two for each code, taken all together. */
  | { code: "more"; name: string; rows: number; codes: number }
  /** The answers of the column for the role are not the two of the sheet. */
  | { code: "roles"; name: string; said: string[]; found: string[] }
  /** One person has several rows, and the sheet speaks of single people. */
  | { code: "repeated"; name: string }
  /** The rows seem to go together by another column, and the sheet says nothing of it. */
  | { code: "sign"; name: string };

const plain = (s: string) => s.split(/\s+/).filter(Boolean).join(" ").toLowerCase();

const sheetColumns = (form: SheetForm | null, library: Scale[] | null): Dictionary["columns"] | null => {
  // With a scale gone from the library nobody can tell whose file it is: some questions of the sheet are not known any more.
  if (!form || !library || goneScales(form, library).length > 0) return null;
  const made = sheetOf(form, library, "en");
  return "sheet" in made ? made.sheet.dictionary.columns : null;
};

/** Another study can have a column for pairs with the same name too, so at least half of the questions of the sheet have to be there. */
function ofThisStudy(columns: Dictionary["columns"], has: (c: Meaning) => unknown): boolean {
  const questions = columns.filter((c) => c.holds === "item" || c.holds === "group");
  return questions.filter(has).length * 2 >= questions.length;
}

/** The answers of the file that are the two people of the sheet, or null when it holds others, or only one of them. */
function peopleIn(column: DataColumn, said: string[]): [string, string] | null {
  const found = said.map((s) => column.answers.find((a) => plain(a.text) === plain(s))?.text);
  return column.answers.length === 2 && found[0] !== undefined && found[1] !== undefined ? [found[0], found[1]] : null;
}

/** null: there is no sheet, it says nothing of the people, or the file is not the sheet of this study. */
export function sheetSays(form: SheetForm | null, library: Scale[] | null, data: DatasetSummary): SheetSays | null {
  const columns = sheetColumns(form, library);
  if (!columns || data.joined) return null;
  const file = fileColumns(data);
  const inFile = (c: Meaning) => {
    // An SPSS file has short names, and the question or the name of the sheet stands beside them.
    const shown = file.filter((x) => plain(x.name) === plain(c.name));
    return file.find((x) => plain(ownName(x)) === plain(c.name)) ?? (shown.length === 1 ? shown[0] : undefined);
  };
  if (!ofThisStudy(columns, inFile)) return null;
  const said = (holds: Meaning["holds"]) => columns.find((c) => c.holds === holds);
  const [pair, role, place, person] = [said("pair"), said("role"), said("place"), said("person")];

  const says: SheetSays = { offers: [], role: null, conflicts: [] };
  const goesTogether = (c: Meaning, rows: "pairs" | "places") => {
    const column = inFile(c);
    if (!column) says.conflicts.push({ code: "gone", holds: rows === "pairs" ? "pair" : "place", name: c.name });
    else if (column.distinct < 2) says.conflicts.push({ code: "one", name: c.name });
    else if (column.distinct >= column.valid) says.conflicts.push({ code: "alone", name: c.name });
    else {
      says.offers.push({ rows, unit: column.key, name: column.name });
      if (rows === "pairs" && column.valid > 2 * column.distinct) says.conflicts.push({ code: "more", name: c.name, rows: column.valid, codes: column.distinct });
    }
  };
  if (pair && role) {
    goesTogether(pair, "pairs");
    const column = inFile(role);
    const roles = role.answers.map((a) => a.text);
    const people = column ? peopleIn(column, roles) : null;
    if (!column) says.conflicts.push({ code: "gone", holds: "role", name: role.name });
    else if (people) says.role = { key: column.key, name: column.name, people };
    else says.conflicts.push({ code: "roles", name: role.name, said: roles, found: column.answers.map((a) => a.text) });
  }
  if (place) goesTogether(place, "places");
  if (!pair && !place) {
    // A code for each person is all that the sheet says. Without one it says nothing.
    const column = person && inFile(person);
    if (!column || column.valid === 0) return null;
    const sign = data.designSign && file.find((c) => c.key === data.designSign!.unit);
    if (column.distinct < column.valid) says.conflicts.push({ code: "repeated", name: column.name });
    else if (sign) says.conflicts.push({ code: "sign", name: sign.name });
    else says.offers.push({ rows: "apart", unit: null, name: column.name });
  }
  return says;
}

/** Whether the answer that is kept with the data says something else than the sheet did. A sheet of single people contradicts nobody: it only did not ask. */
export const saysOtherwise = (says: SheetSays | null, design: Design | undefined): boolean =>
  Boolean(says && design && says.offers.some((o) => o.rows !== "apart") && !says.offers.some((o) => o.rows === design.rows && o.unit === design.unit));

type FromSheet = Partial<Pick<CoverageForm, "pair" | "role" | "roles" | "group">>;
export interface CoverageSays {
  /** What is still open and can be taken over. */
  patch: FromSheet;
  /** Columns of the sheet where another one was chosen. */
  otherwise: string[];
  /** The two people of the sheet, where the person has `chosen` others, or the file has others (null). Whom the file has is not told, because it can be a name. */
  people: { name: string; said: string[]; chosen: [string, string] | null } | null;
}

/** The two people of the sheet, to be looked for in the file. */
export const sheetRoles = (form: SheetForm | null, library: Scale[] | null): string[] => sheetColumns(form, library)?.find((c) => c.holds === "role")?.answers.map((a) => a.text) ?? [];

/** What the count of whole pairs can take from the sheet. null: nothing to say, or the file is not the sheet of this study. */
export function sheetForCoverage(form: SheetForm | null, library: Scale[] | null, f: CoverageForm, now: Pick<Coverage, "columns" | "pairColumns" | "roleColumns" | "roleFits" | "groupColumns">): CoverageSays | null {
  const columns = sheetColumns(form, library);
  if (!columns || !ofThisStudy(columns, (c) => now.columns.some((name) => plain(name) === plain(c.name)))) return null;
  const named = (holds: Meaning["holds"], all: string[]) => {
    const c = columns.find((x) => x.holds === holds);
    return c && all.find((name) => plain(name) === plain(c.name));
  };
  const pair = named("pair", now.pairColumns);
  const role = named("role", now.roleColumns);
  const says: CoverageSays = { patch: {}, otherwise: [], people: null };
  const take = (what: "pair" | "role" | "group", name: string | undefined) => {
    if (!name || f[what] === name) return;
    if (f[what] === "") says.patch[what] = name;
    else says.otherwise.push(name);
  };
  take("pair", pair);
  // Who of the two answered belongs to these pairs, and to no others.
  if (pair && (f.pair === "" || f.pair === pair)) {
    take("role", role);
    if (role && (f.role === "" || f.role === role)) {
      const said = sheetRoles(form, library);
      const fit = now.roleFits[now.roleColumns.indexOf(role)];
      const known = f.roles.every((a) => said.some((s) => plain(s) === plain(a)));
      if (f.roles.every((r) => r.trim() === "")) {
        // One of the two may not have answered yet. Somebody else in the file is no person of the sheet.
        if (fit && !fit.others) says.patch.roles = [fit.found[0] ?? said[0], fit.found[1] ?? said[1]];
        else says.people = { name: role, said, chosen: null };
      } else if (f.roles.every((r) => r.trim() !== "") && !known) says.people = { name: role, said, chosen: f.roles };
    }
  }
  take("group", named("place", now.groupColumns));
  return Object.keys(says.patch).length + says.otherwise.length > 0 || says.people ? says : null;
}
