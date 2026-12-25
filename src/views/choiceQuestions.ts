import { plain } from "./thesisNumbers";

/** The questions of a choice experiment: what differs between the options, and which options meet in each question. */
export interface ChoicePart {
  name: string;
  /** One level on each line. */
  levels: string;
}

export interface ChoiceForm {
  parts: ChoicePart[];
  questions: string;
  /** Options in each question, without "none of these". */
  options: 2 | 3;
  none: boolean;
}

/** `sets[question][option][part]` is the place of a level. */
export type ChoiceSets = number[][][];
export interface ChoicePlan {
  parts: { name: string; levels: string[] }[];
  sets: ChoiceSets;
  none: boolean;
}

export type ChoiceProblem = "few_parts" | "part_name" | "part_twice" | "few_levels" | "many_levels" | "level_twice" | "marks" | "count" | "few_questions";

export const MAX_PARTS = 6;
export const MAX_LEVELS = 6;
/** More questions than this tire people, and their answers get worse. */
export const MAX_QUESTIONS = 20;
export const TIRING = 12;
export const NO_CHOICE_FORM: ChoiceForm = { parts: [{ name: "", levels: "" }, { name: "", levels: "" }], questions: "8", options: 2, none: true };

const tidy = (s: string) => s.split(/\s+/).filter(Boolean).join(" ");
/** The analysis reads the titles of the questions, where these marks have a meaning of their own. */
const MARKS = /[=;؛|]/;

/** What is asked for, or what is missing. `least` is the fewest questions that can tell all the levels apart. */
export function readChoiceForm(form: ChoiceForm): { parts: ChoicePlan["parts"]; questions: number; least: number } | { problem: ChoiceProblem; least?: number } {
  const parts = form.parts.map((p) => ({ name: tidy(p.name), levels: p.levels.split("\n").map(tidy).filter(Boolean) }));
  if (parts.length < 2) return { problem: "few_parts" };
  if (parts.some((p) => !p.name)) return { problem: "part_name" };
  if (new Set(parts.map((p) => p.name)).size < parts.length) return { problem: "part_twice" };
  if (parts.some((p) => p.levels.length < 2)) return { problem: "few_levels" };
  if (parts.some((p) => p.levels.length > MAX_LEVELS)) return { problem: "many_levels" };
  if (parts.some((p) => new Set(p.levels).size < p.levels.length)) return { problem: "level_twice" };
  if (parts.some((p) => MARKS.test(p.name) || p.name.includes(":") || p.levels.some((l) => MARKS.test(l)))) return { problem: "marks" };
  const unknowns = unknownsOf(parts.map((p) => p.levels.length), form.none);
  const least = Math.ceil(unknowns / (form.options - 1 + (form.none ? 1 : 0)));
  const questions = Number(plain(form.questions).trim() || NaN);
  if (!Number.isInteger(questions) || questions < 1 || questions > MAX_QUESTIONS) return { problem: "count", least };
  return questions < least ? { problem: "few_questions", least } : { parts, questions, least };
}

const unknownsOf = (sizes: number[], none: boolean) => sizes.reduce((sum, k) => sum + k - 1, 0) + (none ? 1 : 0);

/** Numbers from 0 to 1 that are the same for the same seed (a linear congruential generator, Park and Miller). */
function numbersFrom(seed: number): () => number {
  let state = (Math.abs(Math.trunc(seed)) % 2147483646) + 1;
  return () => (state = (state * 48271) % 2147483647) / 2147483647;
}

/** The logarithm of the determinant of a symmetric matrix, or -Infinity when it cannot be turned round. */
function logDet(m: Float64Array, k: number): number {
  const a = Float64Array.from(m);
  let sum = 0;
  for (let i = 0; i < k; i++) {
    for (let j = 0; j <= i; j++) {
      let v = a[i * k + j];
      for (let s = 0; s < j; s++) v -= a[i * k + s] * a[j * k + s];
      if (i === j) {
        if (v <= 1e-9) return -Infinity;
        a[i * k + i] = Math.sqrt(v);
        sum += Math.log(v);
      } else a[i * k + j] = v / a[j * k + j];
    }
  }
  return sum;
}

/** Effect coding: the last level is minus one everywhere, so every part counts alike whatever its order. */
function codeOption(option: number[] | null, sizes: number[], none: boolean, k: number): Float64Array {
  const x = new Float64Array(k);
  if (option === null) {
    x[k - 1] = 1;
    return x;
  }
  let at = 0;
  sizes.forEach((size, p) => {
    for (let l = 0; l < size - 1; l++) x[at + l] = option[p] === size - 1 ? -1 : option[p] === l ? 1 : 0;
    at += size - 1;
  });
  if (none) x[k - 1] = 0;
  return x;
}

/** What one question tells when nothing is known yet about what people like. */
function addSet(into: Float64Array, set: number[][], sizes: number[], none: boolean, k: number, sign: 1 | -1) {
  const xs = [...set, ...(none ? [null] : [])].map((o) => codeOption(o, sizes, none, k));
  const share = 1 / xs.length;
  const mean = new Float64Array(k);
  for (const x of xs) for (let i = 0; i < k; i++) mean[i] += x[i] * share;
  for (const x of xs) for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) into[i * k + j] += sign * share * (x[i] - mean[i]) * (x[j] - mean[j]);
}

/** How much a set of questions tells, as the logarithm of the determinant of its information. */
export function toldBy(sets: ChoiceSets, sizes: number[], none: boolean): number {
  const k = unknownsOf(sizes, none);
  const m = new Float64Array(k * k);
  for (const set of sets) addSet(m, set, sizes, none, k, 1);
  return logDet(m, k);
}

const sameOption = (a: number[], b: number[]) => a.every((l, i) => l === b[i]);
const setKey = (set: number[][]) => set.map((o) => o.join()).sort().join("|");
/** Two options of one question are never the same, and neither are two questions. */
const allowed = (sets: ChoiceSets, q: number) =>
  sets[q].every((a, i) => sets[q].every((b, j) => i >= j || !sameOption(a, b))) && sets.every((s, i) => i === q || setKey(s) !== setKey(sets[q]));

const STARTS = 12;
const ROUNDS = 12;

/**
 * Questions that tell as much as possible about every level: each start is random, and then every level of
 * every option is exchanged for the one that tells most, until nothing gets better (coordinate exchange for a
 * D-optimal design, with no assumption about what people prefer).
 */
export function makeSets(sizes: number[], questions: number, options: number, none: boolean, seed: number): ChoiceSets | null {
  const next = numbersFrom(seed);
  const pick = (n: number) => Math.floor(next() * n);
  const k = unknownsOf(sizes, none);
  // With few parts there may not be so many different questions; then there is no answer.
  let best: ChoiceSets | null = null;
  let most = -Infinity;
  for (let start = 0; start < STARTS; start++) {
    const sets: ChoiceSets = [];
    for (let tries = 0; sets.length < questions && tries < questions * 200; tries++) {
      sets.push(Array.from({ length: options }, () => sizes.map(pick)));
      if (!allowed(sets, sets.length - 1)) sets.pop();
    }
    if (sets.length < questions) continue;
    const m = new Float64Array(k * k);
    for (const set of sets) addSet(m, set, sizes, none, k, 1);
    // A little on the diagonal lets a start that cannot tell everything apart get better too.
    const worth = () => {
      const a = Float64Array.from(m);
      for (let i = 0; i < k; i++) a[i * k + i] += 1e-3;
      return logDet(a, k);
    };
    let now = worth();
    for (let round = 0; round < ROUNDS; round++) {
      const before = now;
      sets.forEach((set, q) =>
        set.forEach((option) =>
          sizes.forEach((size, p) => {
            let kept = option[p];
            for (let level = 0; level < size; level++) {
              if (level === kept) continue;
              addSet(m, set, sizes, none, k, -1);
              option[p] = level;
              addSet(m, set, sizes, none, k, 1);
              const got = allowed(sets, q) ? worth() : -Infinity;
              if (got > now + 1e-9) {
                now = got;
                kept = level;
              } else {
                addSet(m, set, sizes, none, k, -1);
                option[p] = kept;
                addSet(m, set, sizes, none, k, 1);
              }
            }
          }),
        ),
      );
      if (now - before < 1e-9) break;
    }
    const told = toldBy(sets, sizes, none);
    if (told > most) [most, best] = [told, sets];
  }
  if (!best) return null;
  // The search leaves an order that people could notice.
  for (let i = best.length - 1; i > 0; i--) {
    const j = pick(i + 1);
    [best[i], best[j]] = [best[j], best[i]];
  }
  return best.map((set) => (pick(2) ? [...set].reverse() : set));
}

/** How often each level appears, for every part. */
export const timesShown = (plan: ChoicePlan): number[][] => plan.parts.map((p, i) => p.levels.map((_, l) => plan.sets.flat().filter((o) => o[i] === l).length));

/** The usual rule for the number of people (Orme): 500 times the most levels, over questions times options. */
export const peopleNeeded = (plan: ChoicePlan) => Math.ceil((500 * Math.max(...plan.parts.map((p) => p.levels.length))) / (plan.sets.length * plan.sets[0].length));

const LETTERS = { en: ["A", "B", "C", "D"], ar: ["أ", "ب", "ج", "د"] };

/** Each question as its title in the form, which the analysis reads later, and the letters to choose from. */
export function choiceTitles(plan: ChoicePlan, locale: "ar" | "en"): { title: string; answers: string[]; options: string[] }[] {
  const letters = LETTERS[locale];
  const [end, none] = locale === "ar" ? ["؛ ", "لا شيء منها"] : ["; ", "none of these"];
  return plan.sets.map((set, q) => {
    const options = [...set.map((o) => o.map((l, p) => `${plan.parts[p].name} = ${plan.parts[p].levels[l]}`).join(end)), ...(plan.none ? [none] : [])];
    return { title: `${q + 1}) ${options.map((o, i) => `${letters[i]}: ${o}`).join(" | ")}`, answers: letters.slice(0, options.length), options };
  });
}

const isText = (x: unknown): x is string => typeof x === "string";
const isPlace = (x: unknown): x is number => Number.isInteger(x) && (x as number) >= 0;

/** What was kept: the form, and the questions that were made from it. */
export interface ChoiceDraft {
  form: ChoiceForm;
  plan: ChoicePlan | null;
}
export const NO_CHOICE_DRAFT: ChoiceDraft = { form: NO_CHOICE_FORM, plan: null };

export function readChoiceDraft(raw: unknown): ChoiceDraft {
  const d = raw as Partial<ChoiceDraft> | null;
  const f = d?.form;
  if (!f || !Array.isArray(f.parts) || f.parts.length === 0 || !f.parts.every((p) => isText(p?.name) && isText(p?.levels)) || !isText(f.questions) || ![2, 3].includes(f.options) || typeof f.none !== "boolean") return NO_CHOICE_DRAFT;
  const p = d.plan;
  const whole =
    p && typeof p.none === "boolean" && Array.isArray(p.parts) && p.parts.every((x) => isText(x?.name) && Array.isArray(x.levels) && x.levels.every(isText)) &&
    Array.isArray(p.sets) && p.sets.length > 0 &&
    p.sets.every((s) => Array.isArray(s) && s.length > 0 && s.every((o) => Array.isArray(o) && o.length === p.parts.length && o.every((l, i) => isPlace(l) && l < p.parts[i].levels.length)));
  return { form: f, plan: whole ? p : null };
}
