import type { Axis, DataColumn, DatasetSummary } from "../../types/dataAnalysis";

/** A made-up study of 60 branches, where the manager and the deputy of each answered, with each pair in one row. */
const ROLES = ["manager", "deputy"] as const;
type Origin = NonNullable<DataColumn["origin"]>;
const column = (key: string, name: string, patch: Partial<DataColumn> = {}): DataColumn => ({
  key, name, description: null, kind: "numeric", valid: 60, missing: 0, distinct: 40, strayText: [], strayCells: 0, categorical: false, labelled: false, suspectCodes: [], answers: [], origin: null, ...patch,
});
const both = (key: string, name: string, patch: Partial<DataColumn> = {}, origin: (side: string) => Origin | null = () => null) => ROLES.map((role, i) => column(`${key}${"ab"[i]}`, `${name} (${role})`, { ...patch, origin: origin("ab"[i]) }));
/** The mean of the two people under the plain key, and how far apart they are. */
const between = (key: string, name: string): DataColumn[] => [
  column(key, name, { origin: { type: "pair", from: [`${key}a`, `${key}b`], items: [] } as Origin }),
  column(`${key}d`, `${name} (difference)`, { origin: { type: "difference", from: [`${key}a`, `${key}b`], absolute: false } as Origin }),
];
const score = (items: string[], total = false) => (side: string) => ({ type: "score", items: items.map((k) => `${k}${side}`), min: 1, max: 5, minAnswered: 0.8, total, partial: 0, unscored: 0 }) as Origin;
const GENDER = { kind: "text", categorical: true, distinct: 2, answers: [{ value: 1, text: "f", count: 30 }, { value: 2, text: "m", count: 30 }] } as const;
const ITEM = { categorical: true, distinct: 5 };

export const AXES: Axis[] = [
  { key: "S1", name: "climate", items: ["V4", "V5"], reversed: [], min: 1, max: 5, minAnswered: 0.8 },
  { key: "S2", name: "trust", items: ["V6", "V7"], reversed: [], min: 1, max: 5, minAnswered: 0.8 },
];
export const pairs: DatasetSummary = {
  token: "p1", sha256: "pairs", contents: "pairs", fileName: "branches.csv", sheet: null, sheets: [], encoding: "UTF-8", rows: 60, preview: [],
  joined: { unit: "branch", role: "role", roles: ["manager", "deputy"], units: 60, leftOut: [], leftOutTotal: 0, otherRows: 0, before: [], fileColumns: [] } as unknown as DatasetSummary["joined"],
  columns: [
    column("V1", "branch", { kind: "text", distinct: 60 }),
    ...both("V3", "gender", { ...GENDER, answers: [...GENDER.answers] }),
    ...["V4", "V5", "V6", "V7"].flatMap((k, i) => both(k, `item ${i + 1}`, ITEM)),
    ...between("V8", "years"), ...both("V8", "years"),
    // Whole numbers with few different ones could be codes.
    ...both("V9", "visits", { categorical: true, distinct: 6 }),
    ...between("S1", "climate"), ...both("S1", "climate", {}, score(["V4", "V5"])),
    ...between("S2", "trust"), ...both("S2", "trust", {}, score(["V6", "V7"])),
    ...between("S3", "everything"), ...both("S3", "everything", {}, score(["S1", "S2"], true)),
  ],
};
/** The same answers with one person in each row. */
export const people: DatasetSummary = { ...pairs, token: "p0", rows: 120, joined: null, columns: [column("V1", "branch", { kind: "text", distinct: 60 }), column("V2", "role", { kind: "text", categorical: true, distinct: 2 }), column("V8", "years")] };
