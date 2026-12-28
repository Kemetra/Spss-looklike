import type { DataColumn, Theory } from "../types/dataAnalysis";
import { takes } from "./register";

/** What the person chose for one theory. Targets are "V3=2" (a group) or "V17" (a factor). */
export interface TheoryChoice {
  name: string;
  /** 1 is the highest or the strongest. */
  places: Record<string, number>;
  signs: Record<string, number>;
  /** Whether the same place means equal, or only not ordered. */
  tiedEqual: boolean;
}
export const NO_THEORY: TheoryChoice = { name: "", places: {}, signs: {}, tiedEqual: true };
export const MAX_PARTS = takes("theories", "claims").most;

export interface TheoryChoices {
  theoryAbout: "groups" | "factors";
  theories: [TheoryChoice, TheoryChoice];
}
export interface Target {
  id: string;
  name: string;
}

type Locale = "ar" | "en";

/** Members of each place, from the highest; empty places close up. */
const stepsOf = (claims: Theory["claims"]) =>
  [...new Set(claims.flatMap((c) => (c.place ? [c.place] : [])))].sort((a, b) => a - b).map((p) => claims.filter((c) => c.place === p).map((c) => c.target));

/** Whether two parts share a place, so that the person must say what this means. */
export const hasTies = (theory: Theory) => stepsOf(theory.claims).some((s) => s.length > 1);

/** A theory says something once it orders two parts, makes two equal, or gives a factor a direction. */
export function saysSomething(theory: Theory): boolean {
  const steps = stepsOf(theory.claims);
  return theory.claims.some((c) => c.sign !== null) || steps.length > 1 || (theory.tiedEqual && steps.some((s) => s.length > 1));
}

/** The same text for theories that say the same thing. */
const meaning = (theory: Theory) => {
  const steps = stepsOf(theory.claims).map((s) => [...s].sort());
  const signs = theory.claims.filter((c) => c.sign !== null).map((c) => `${c.target}:${c.sign}`).sort();
  const order = steps.length > 1 || hasTies(theory) ? steps : [];
  return JSON.stringify([signs, order, hasTies(theory) && theory.tiedEqual]);
};
export const sameTheory = (a: Theory, b: Theory) => meaning(a) === meaning(b);

/** The parts of a theory that its form may name, in the order of the form. */
export function toTheory(choice: TheoryChoice, targets: Target[], factors: boolean): Theory {
  const claims = targets.flatMap(({ id }) => {
    const sign = factors ? (choice.signs[id] ?? null) : null;
    const place = !factors || sign === 1 || sign === -1 ? (choice.places[id] ?? null) : null;
    return sign === null && place === null ? [] : [{ target: id, sign, place }];
  });
  return { name: choice.name.trim(), claims, tiedEqual: choice.tiedEqual };
}

/** The theory in one sentence. Its targets must be names. */
export function describeTheory(theory: Theory, factors: boolean, locale: Locale): string {
  const ar = locale === "ar";
  const quote = (s: string) => (ar ? `«${s}»` : `“${s}”`);
  const parts: string[] = [];
  const comma = ar ? "، " : ", ";
  for (const [sign, en, arabic] of [
    [1, "go up with the result", "تزيد مع النتيجة"],
    [-1, "go down as the result goes up", "تقل كلما زادت النتيجة"],
    [0, "have no relationship with the result", "لا علاقة لها بالنتيجة"],
  ] as const) {
    const names = theory.claims.filter((c) => c.sign === sign).map((c) => quote(c.target));
    if (names.length > 0) parts.push(ar ? `عوامل ${arabic}: ${names.join(comma)}` : `factors that ${en}: ${names.join(comma)}`);
  }
  const steps = stepsOf(theory.claims);
  if (steps.length > 1 || hasTies(theory)) {
    const tie = theory.tiedEqual ? " = " : ar ? " و" : " and ";
    const more = factors ? (ar ? " أقوى من " : " stronger than ") : ar ? " أعلى من " : " higher than ";
    const order = steps.map((s) => s.map(quote).join(tie)).join(more);
    parts.push(factors ? (ar ? `ترتيب القوة: ${order}` : `order of strength: ${order}`) : order);
  }
  return parts.join(ar ? "؛ " : "; ");
}

const isNumbers = (x: unknown): x is Record<string, number> =>
  typeof x === "object" && x !== null && !Array.isArray(x) && Object.values(x).every((v) => typeof v === "number");

/** Saved choices of an older version have no theories; ones that cannot be read start empty. */
export function readTheories(raw: Record<string, unknown>): TheoryChoices {
  const list = Array.isArray(raw.theories) ? raw.theories : [];
  const one = (x: unknown): TheoryChoice => {
    const t = (typeof x === "object" && x !== null ? x : {}) as Record<string, unknown>;
    const usable = typeof t.name === "string" && isNumbers(t.places) && isNumbers(t.signs) && typeof t.tiedEqual === "boolean";
    return usable ? (t as unknown as TheoryChoice) : NO_THEORY;
  };
  return { theoryAbout: raw.theoryAbout === "factors" ? "factors" : "groups", theories: [one(list[0]), one(list[1])] };
}

/** Gives every target its column's new key; `move` returns "" for a column that is gone. */
export function moveTheories(theories: TheoryChoices["theories"], move: (key: string) => string): TheoryChoices["theories"] {
  const all = (entries: Record<string, number>) =>
    Object.fromEntries(
      Object.entries(entries).flatMap(([id, v]) => {
        const [key, group] = id.split("=");
        const now = move(key);
        return now ? [[group === undefined ? now : `${now}=${group}`, v]] : [];
      }),
    );
  return theories.map((t) => ({ ...t, places: all(t.places), signs: all(t.signs) })) as TheoryChoices["theories"];
}

/** The groups of a column, without the values that mean "no answer". */
export const groupTargets = (column: DataColumn | undefined, noAnswer: Record<string, boolean>): Target[] =>
  (column?.answers ?? []).filter((a) => !noAnswer[`${column?.key}:${a.value}`]).map((a) => ({ id: `${column?.key}=${a.value}`, name: a.text }));
