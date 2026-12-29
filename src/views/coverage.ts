import type { Asked, AskedOf, Coverage, CoverageForm, Frame } from "../types/coverage";
import type { Person } from "../types/responses";
import { isObject } from "./analysisChoices";
import { readNumber } from "./planning";

const NO_NUMBERS: AskedOf = { eligible: "", asked: "", groups: [] };
export const NO_COVERAGE: CoverageForm = { pair: "", role: "", roles: ["", ""], group: "", needed: "", people: NO_NUMBERS, pairs: NO_NUMBERS };

const text = (x: unknown) => (typeof x === "string" ? x : "");
const readAsked = (raw: unknown): AskedOf => {
  if (!isObject(raw)) return NO_NUMBERS;
  const groups = Array.isArray(raw.groups) ? raw.groups.filter(isObject) : [];
  return {
    eligible: text(raw.eligible),
    asked: text(raw.asked),
    groups: groups.filter((g) => typeof g.column === "string" && typeof g.name === "string").map((g) => ({ column: text(g.column), name: text(g.name), eligible: text(g.eligible), asked: text(g.asked) })),
  };
};

export function readCoverage(raw: unknown): CoverageForm | undefined {
  if (!isObject(raw)) return undefined;
  const roles = Array.isArray(raw.roles) ? raw.roles : [];
  return { pair: text(raw.pair), role: text(raw.role), roles: [text(roles[0]), text(roles[1])], group: text(raw.group), needed: text(raw.needed), people: readAsked(raw.people), pairs: readAsked(raw.pairs) };
}

export const frameOf = (f: CoverageForm, person: Person): Omit<Frame, "expected"> => ({
  pair: f.pair || null,
  role: (f.pair && f.role) || null,
  roles: f.roles,
  group: f.group || null,
  person: person.type === "column" ? person.name : null,
});

const unitOf = (f: CoverageForm) => (f.pair ? "pairs" : "people");
const isGroup = (f: CoverageForm, name: string) => (g: { column: string; name: string }) => g.column === f.group && g.name === name;

/** What was written about everybody (`null`) or about one place. */
export function askedIn(f: CoverageForm, name: string | null): Asked {
  const of = f[unitOf(f)];
  const { eligible, asked } = name === null ? of : (of.groups.find(isGroup(f, name)) ?? NO_NUMBERS);
  return { eligible, asked };
}

export function withAsked(f: CoverageForm, name: string | null, patch: Partial<Asked>): CoverageForm {
  const unit = unitOf(f);
  const of = f[unit];
  if (name === null) return { ...f, [unit]: { ...of, ...patch } };
  const mine = isGroup(f, name);
  const groups = of.groups.some(mine) ? of.groups.map((g) => (mine(g) ? { ...g, ...patch } : g)) : [...of.groups, { column: f.group, name, eligible: "", asked: "", ...patch }];
  return { ...f, [unit]: { ...of, groups } };
}

export function withoutGroup(f: CoverageForm, name: string): CoverageForm {
  const unit = unitOf(f);
  return { ...f, [unit]: { ...f[unit], groups: f[unit].groups.filter((g) => !isGroup(f, name)(g)) } };
}

/**
 * Nobody is a number here: a place where nobody was asked is worth knowing. Digits only, because 1.000 is a thousand
 * to some people and one to others.
 */
export const readCount = (written: string): number | null => (/^[0-9٠-٩]+$/.test(written.trim()) ? readNumber(written) : null);

export interface CoverageRow {
  /** null: everybody. Empty: answers without a place. */
  name: string | null;
  eligible: number | null;
  asked: number | null;
  answered: number | null;
  whole: number | null;
  /** null: cannot be judged. */
  share: number | null;
  wholeShare: number | null;
  /** People of a place, also those who are in no pair. */
  people: number;
  /** The person wrote this place down; nobody in the file is from there. */
  added: boolean;
}

export type LineCode =
  | "askedUnknown" | "askedShare" | "askedMore"
  | "eligibleUnknown" | "eligibleShare" | "eligibleLess" | "eligibleAnswered"
  | "groupsUnknown" | "groupsFit" | "groupsNobody" | "groupsNotAsked" | "groupsMore" | "groupsLess" | "groupsSum" | "groupsListSum" | "groupsWritten" | "groupsBlank"
  | "pairsGone" | "pairsPerson" | "rolesUnknown" | "pairsFit" | "pairsSameRole" | "pairsTooMany" | "pairsUnclearRole" | "pairsHalfUnclear" | "pairsUnnamed" | "pairsAlike" | "pairsTwoPlaces"
  | "neededUnknown" | "neededReached" | "neededLeft";

/** `fits`: nothing speaks against it. `look`: two things do not fit, or something is missing. `unknown`: cannot be judged. */
export interface CoverageLine {
  state: "fits" | "look" | "unknown";
  code: LineCode;
  n?: number;
  of?: number;
  /** Pairs in which both answered, beside those in which somebody did. */
  whole?: number;
  /** What `n` and `of` count. */
  unit: "people" | "pairs";
  names?: string[];
}

/** As `person_text` in `responses.rs`. */
const same = (a: string) =>
  a
    .replace(/[\u200e\u200f\u061c\u202a-\u202e\u2066-\u2069]/g, "")
    .replace(/[٠-٩۰-۹]/g, (d) => String(d.charCodeAt(0) & 15))
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
const shareOf = (n: number | null, of: number | null) => (n === null || of === null || of === 0 || n > of ? null : n / of);

/** One decimal, and never "100%" while somebody is missing. */
export function percent(share: number): string {
  const rounded = Math.round(share * 1000) / 10;
  return `${share < 1 && rounded === 100 ? 99.9 : share > 0 && rounded === 0 ? 0.1 : rounded}%`;
}

/** Sets what the file holds beside the numbers that the person gave. Nothing is guessed, and nobody is left out. */
export function judge(f: CoverageForm, found: Coverage, person: string | null): { unit: "people" | "pairs"; rows: CoverageRow[]; lines: CoverageLine[] } {
  const unit = unitOf(f);
  const gone = unit === "pairs" && found.pairs === null;
  const row = (name: string | null, answered: number | null, whole: number | null, people: number, added = false): CoverageRow => {
    const written = askedIn(f, name);
    const [eligible, asked] = name === "" ? [null, null] : [readCount(written.eligible), readCount(written.asked)];
    const fits = eligible === null || asked === null || asked <= eligible;
    return { name, eligible, asked, answered, whole, share: fits ? shareOf(answered, asked) : null, wholeShare: fits && answered !== null && asked !== null && answered <= asked ? shareOf(whole, asked) : null, people, added };
  };
  const all = row(null, unit === "people" ? found.rows : (found.pairs?.codes ?? null), found.pairs?.whole ?? null, found.rows);
  if (gone) return { unit, rows: [all], lines: [{ state: "unknown", code: "pairsGone", unit }] };

  const here = f.group && !found.refused.includes("group") ? found.groups.map((g) => row(g.text, unit === "people" ? g.people : g.pairs, unit === "people" ? null : g.whole, g.people)) : [];
  const more = f.group && !found.refused.includes("group") ? f[unit].groups.filter((g) => g.column === f.group && !found.groups.some((h) => h.text === g.name)).map((g) => row(g.name, 0, unit === "people" ? null : 0, 0, true)) : [];
  const places = [...here.filter((r) => r.name !== ""), ...more];
  // Somebody can leave the place empty while the other one of the pair says it.
  const blank = here.filter((r) => r.name === "" && r.answered! > 0);
  const rows = [all, ...places, ...blank];
  /** The places together, where they contradict the total. */
  const wrongSum = (key: "asked" | "eligible"): number | null => {
    const [total, sum] = [all[key], places.reduce((n, r) => n + (r[key] ?? 0), 0)];
    return places.length > 0 && total !== null && (sum > total || (places.every((r) => r[key] !== null) && sum !== total)) ? sum : null;
  };
  const [askedSum, listSum] = [wrongSum("asked"), wrongSum("eligible")];
  // Nobody knows which of the numbers is wrong, so none of them gives a share.
  if (askedSum !== null) for (const r of rows) r.share = r.wholeShare = null;

  const lines: CoverageLine[] = [];
  const say = (state: CoverageLine["state"], code: LineCode, rest: Omit<CoverageLine, "state" | "code" | "unit"> = {}) => lines.push({ state, code, unit, ...rest });
  const answered = all.answered ?? 0;
  const { asked, eligible } = all;
  if (asked !== null && answered > asked) say("look", "askedMore", { n: answered, of: asked });
  else if (asked === null || asked === 0) say("unknown", "askedUnknown");
  else if (all.share !== null) say("fits", "askedShare", { n: answered, of: asked, ...(all.whole !== null && { whole: all.whole }) });
  if (eligible !== null && asked !== null && asked > eligible) say("look", "eligibleLess", { n: asked, of: eligible });
  else if (eligible !== null && answered > eligible) say("look", "eligibleAnswered", { n: answered, of: eligible });
  else if (eligible === null || eligible === 0) say("unknown", "eligibleUnknown");
  else if (asked !== null && answered <= asked && askedSum === null && listSum === null) say("fits", "eligibleShare", { n: asked, of: eligible });

  if (places.length > 0) {
    const before = lines.length;
    const named = (state: CoverageLine["state"], code: LineCode, fits: (r: CoverageRow) => boolean) => {
      const names = places.filter(fits).map((r) => r.name!);
      if (names.length > 0) say(state, code, { names });
    };
    named("unknown", "groupsUnknown", (r) => r.asked === null);
    named("look", "groupsNobody", (r) => r.people === 0 && r.asked !== 0);
    named("look", "groupsNotAsked", (r) => r.people === 0 && r.asked === 0);
    named("look", "groupsMore", (r) => r.asked !== null && (r.answered! > r.asked || (r.asked === 0 && r.people > 0)));
    named("look", "groupsLess", (r) => r.eligible !== null && ((r.asked ?? r.answered!) > r.eligible || (r.eligible === 0 && r.people > 0)));
    if (askedSum !== null) say("look", "groupsSum", { n: askedSum, of: asked! });
    if (listSum !== null) say("look", "groupsListSum", { n: listSum, of: eligible! });
    const twice = places.filter((r) => places.some((o) => o !== r && same(o.name!) === same(r.name!)));
    if (twice.length > 0) say("look", "groupsWritten", { names: twice.map((r) => r.name!) });
    if (lines.length === before) say("fits", "groupsFit");
  }
  for (const r of blank) say("look", "groupsBlank", { n: r.answered! });

  const p = found.pairs;
  if (p) {
    const rolesKnown = f.role !== "" && !found.refused.includes("role") && f.roles.every((r) => r.trim() !== "") && same(f.roles[0]) !== same(f.roles[1]);
    // The second person of each pair would be left out as somebody who answered twice.
    if (person === f.pair) say("look", "pairsPerson");
    if (!rolesKnown) say("unknown", "rolesUnknown");
    const problems = [["pairsSameRole", p.sameRole], ["pairsTooMany", p.tooMany], ["pairsUnclearRole", p.unclearRole], ["pairsHalfUnclear", rolesKnown ? p.halves[2] : 0], ["pairsUnnamed", p.unnamed], ["pairsAlike", p.alike], ["pairsTwoPlaces", p.twoPlaces]] as const;
    for (const [code, n] of problems) if (n > 0) say("look", code, { n });
    if (rolesKnown && person !== f.pair && p.codes > 0 && problems.every(([, n]) => n === 0)) say("fits", "pairsFit");
    const needed = readCount(f.needed);
    if (needed === null || needed === 0) say("unknown", "neededUnknown");
    else if (p.whole >= needed) say("fits", "neededReached", { n: p.whole, of: needed });
    else say("look", "neededLeft", { n: needed - p.whole, of: needed });
  }
  return { unit, rows, lines };
}
