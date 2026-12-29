import type { Dictionary, Meaning } from "../types/answerSheet";
import type { CoverageForm } from "../types/coverage";
import type { DataColumn, DatasetSummary, Design } from "../types/dataAnalysis";
import type { Scale } from "../types/planning";
import { sheetOf, type SheetForm } from "./answerSheet";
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
  /** More rows than two for each code. */
  | { code: "more"; name: string; rows: number; codes: number }
  /** The answers of the column for the role are not the two of the sheet. */
  | { code: "roles"; name: string; said: string[]; found: string[] }
  /** One person has several rows, and the sheet speaks of single people. */
  | { code: "repeated"; name: string }
  /** The rows seem to go together by another column, and the sheet says nothing of it. */
  | { code: "sign"; name: string };

const plain = (s: string) => s.split(/\s+/).filter(Boolean).join(" ").toLowerCase();

const sheetColumns = (form: SheetForm | null, library: Scale[] | null): Dictionary["columns"] | null => {
  if (!form || !library) return null;
  const made = sheetOf(form, library, "en");
  return "sheet" in made ? made.sheet.dictionary.columns : null;
};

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
  const inFile = (c: Meaning) => file.find((x) => plain(ownName(x)) === plain(c.name));
  // Another study can have a column with such a name too, so the questions of the sheet have to be there.
  const questions = columns.filter((c) => c.holds === "item" || c.holds === "group");
  if (questions.filter(inFile).length * 2 < questions.length) return null;
  const said = (holds: Meaning["holds"]) => columns.find((c) => c.holds === holds);
  const [pair, role, place, person] = [said("pair"), said("role"), said("place"), said("person")];

  const says: SheetSays = { offers: [], role: null, conflicts: [] };
  const goesTogether = (c: Meaning, rows: "pairs" | "places") => {
    const column = inFile(c);
    if (!column) says.conflicts.push({ code: "gone", holds: rows === "pairs" ? "pair" : "place", name: c.name });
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
    if (!column) return null;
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

/** What the count of whole pairs can take from the sheet. Only what is still open is offered; `otherwise` names a choice there that is not the one of the sheet. */
export function sheetForCoverage(form: SheetForm | null, library: Scale[] | null, f: CoverageForm, now: { pairColumns: string[]; roleColumns: string[]; groupColumns: string[] }): { patch: FromSheet; otherwise: string[] } | null {
  const columns = sheetColumns(form, library);
  if (!columns) return null;
  const named = (holds: Meaning["holds"], all: string[]) => {
    const c = columns.find((x) => x.holds === holds);
    return c && all.find((name) => plain(name) === plain(c.name));
  };
  const pair = named("pair", now.pairColumns);
  const role = named("role", now.roleColumns);
  const group = named("place", now.groupColumns);
  const patch: FromSheet = {};
  const otherwise: string[] = [];
  const take = (what: "pair" | "role" | "group", name: string | undefined) => {
    if (!name || f[what] === name) return;
    if (f[what] === "") patch[what] = name;
    else otherwise.push(name);
  };
  take("pair", pair);
  // Who of the two answered belongs to these pairs, and to no others.
  if (pair && (f.pair === "" || f.pair === pair)) {
    take("role", role);
    const [first = "", second = ""] = columns.find((c) => c.holds === "role")?.answers.map((a) => a.text) ?? [];
    if (role && (f.role === "" || f.role === role) && f.roles.every((r) => r.trim() === "")) patch.roles = [first, second];
  }
  take("group", group);
  return Object.keys(patch).length + otherwise.length > 0 ? { patch, otherwise } : null;
}
