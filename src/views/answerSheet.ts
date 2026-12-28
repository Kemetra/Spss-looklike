import type { AnswerSheet, Dictionary, Meaning } from "../types/answerSheet";
import type { Scale } from "../types/planning";
import { answerSheetText } from "../i18n/answerSheet";
import { plain } from "./thesisNumbers";

/** What the person says about the sheet. `null` means that there is no such column. */
export interface SheetForm {
  /** `letter`: 0 is A. It stays with its scale, because the names of the columns in a sheet that is out already begin with it. */
  scales: { id: string; letter: number }[];
  person: string | null;
  pair: string | null;
  role: string;
  roles: [string, string];
  place: string | null;
  /** Other questions, such as sex. `answers`: one on each line; none means that anything can be written. */
  groups: { name: string; answers: string }[];
  noAnswer: string;
  /** How many people, or pairs, get a code in the sheet. */
  count: string;
}

export const NO_SHEET: SheetForm = { scales: [], person: null, pair: null, role: "", roles: ["", ""], place: null, groups: [], noAnswer: "", count: "" };
export type SheetProblem = "empty" | "name" | "column" | "twice" | "roles" | "answers" | "no_answer" | "count" | "many";
const MAX_COLUMNS = 1000;
const MAX_COUNT = 5000;

const tidy = (s: string) => s.split(/\s+/).filter(Boolean).join(" ");
const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);

/** The form as it was kept. What cannot be read begins empty. */
export function readSheetForm(raw: unknown): SheetForm {
  if (!isRecord(raw)) return NO_SHEET;
  const text = (key: "role" | "noAnswer" | "count") => (typeof raw[key] === "string" ? raw[key] : "");
  const name = (key: "person" | "pair" | "place") => (typeof raw[key] === "string" ? raw[key] : null);
  const texts = (x: unknown): string[] => (Array.isArray(x) ? x.filter((v): v is string => typeof v === "string") : []);
  const [first = "", second = ""] = texts(raw.roles);
  const scales = Array.isArray(raw.scales) ? raw.scales.filter(isRecord).flatMap(({ id, letter }) => (typeof id === "string" && Number.isInteger(letter) && Number(letter) >= 0 ? [{ id, letter: Number(letter) }] : [])) : [];
  const groups = Array.isArray(raw.groups) ? raw.groups.filter(isRecord).flatMap(({ name, answers }) => (typeof name === "string" && typeof answers === "string" ? [{ name, answers }] : [])) : [];
  return { scales, person: name("person"), pair: name("pair"), role: text("role"), roles: [first, second], place: name("place"), groups, noAnswer: text("noAnswer"), count: text("count") };
}

/** A, B … Z, AA. Each scale has a letter, so that two scales can hold the same sentence. */
const letterOf = (i: number): string => (i < 26 ? "" : letterOf(Math.floor(i / 26) - 1)) + String.fromCharCode(65 + (i % 26));

/** The scales of the sheet with one more, which gets the first letter that no other one has. */
export function withScale(scales: SheetForm["scales"], id: string): SheetForm["scales"] {
  const letter = Array.from({ length: scales.length + 1 }, (_, i) => i).find((i) => !scales.some((s) => s.letter === i))!;
  return [...scales, { id, letter }].sort((a, b) => a.letter - b.letter);
}

/** Letters of scales that the library does not have any more. */
export const goneScales = (form: SheetForm, library: Scale[]) => form.scales.filter((s) => !library.some((l) => l.id === s.id)).map((s) => ({ id: s.id, letter: letterOf(s.letter) }));

/** P001, P002 … Codes that say nothing about anybody, and that no program takes for numbers. */
const codeOf = (letter: string, i: number, all: number) => `${letter}${String(i + 1).padStart(Math.max(3, String(all).length), "0")}`;

const ABOUT: Dictionary["about"] = {
  en: "What the columns of an answer sheet mean, made by Thesis Studio before collecting. It holds no answers of people. Reversed items are written as people answered them; the program that calculates turns them.",
  ar: "معنى أعمدة ورقة الإجابات، كوّنه Thesis Studio قبل جمع البيانات. ليس فيه إجابات أشخاص. الفقرات العكسية تُكتب كما أجاب عنها الناس، والبرنامج الذي يحسب هو الذي يعكسها.",
};

/** The sheet that the form asks for, or what is missing. `at` names the place of the problem. */
export function sheetOf(form: SheetForm, library: Scale[], locale: "ar" | "en"): { sheet: AnswerSheet; items: number } | { problem: SheetProblem; at?: string } {
  const t = answerSheetText[locale].file;
  const chosen = form.scales.flatMap(({ id, letter }) => library.filter((s) => s.id === id).map((scale) => ({ scale, letter: letterOf(letter) })));
  const scales = chosen.map((c) => c.scale);
  const groups = form.groups.map((g) => ({ name: tidy(g.name), answers: g.answers.split("\n").map(tidy).filter(Boolean) }));
  if (scales.length === 0 && groups.length === 0) return { problem: "empty" };
  if (groups.some((g) => !g.name)) return { problem: "name" };
  const same = (all: string[]) => new Set(all.map((a) => a.toLowerCase())).size < all.length;
  const wrong = groups.find((g) => g.answers.length === 1 || same(g.answers));
  if (wrong) return { problem: "answers", at: wrong.name };
  const hasPairs = form.pair !== null;
  if ([form.person, form.pair, form.place, hasPairs ? form.role : null].some((name) => name !== null && !tidy(name))) return { problem: "column" };
  const roles = form.roles.map(tidy);
  if (hasPairs && (roles.includes("") || same(roles))) return { problem: "roles" };

  const items = chosen.flatMap(({ scale: s, letter }): Meaning[] => {
    const answers = Array.from({ length: s.max - s.min + 1 }, (_, k) => ({ value: s.min + k, text: s.answers.find((a) => a.value === s.min + k)?.text ?? "" }));
    let number = 0;
    return s.axes.flatMap((axis) => axis.items.map((item): Meaning => ({ name: `${letter}${(number += 1)}: ${tidy(item.text)}`, holds: "item", answers, scale: s.name, axis: axis.name, reversed: item.reversed })));
  });
  const named = (holds: Meaning["holds"], name: string | null, answers: string[] = []): Meaning[] => (name !== null ? [{ name: tidy(name), holds, answers: answers.map((text) => ({ text })) }] : []);
  const columns = [
    ...named("person", form.person),
    ...(hasPairs ? [...named("pair", form.pair), ...named("role", form.role, roles)] : []),
    ...named("place", form.place),
    ...groups.flatMap((g) => named("group", g.name, g.answers)),
    ...items,
  ];
  const twice = columns.find((c, i) => columns.findIndex((x) => x.name.toLowerCase() === c.name.toLowerCase()) < i);
  if (twice) return { problem: "twice", at: twice.name };
  if (columns.length > MAX_COLUMNS) return { problem: "many" };

  const whole = (text: string) => (text.trim() === "" ? null : /^[-+]?\d+$/.test(plain(text).trim()) ? Number(plain(text).trim()) : NaN);
  const noAnswer = whole(form.noAnswer);
  if (noAnswer !== null && (!Number.isSafeInteger(noAnswer) || scales.some((s) => noAnswer >= s.min && noAnswer <= s.max) || groups.some((g) => g.answers.some((a) => Number(plain(a)) === noAnswer)))) return { problem: "no_answer" };
  const hasCodes = hasPairs || form.person !== null;
  const count = (hasCodes ? whole(form.count) : null) ?? 0;
  if (!Number.isInteger(count) || count < 0 || count > MAX_COUNT) return { problem: "count" };

  const people = count * (hasPairs ? 2 : 1);
  const rows = Array.from({ length: people }, (_, i) => [
    ...(form.person !== null ? [codeOf("S", i, people)] : []),
    ...(hasPairs ? [codeOf("P", Math.floor(i / 2), count), roles[i % 2]] : []),
  ]);
  const dictionary: Dictionary = {
    format: "thesis-studio-dictionary",
    v: 1,
    about: ABOUT,
    noAnswer,
    scales: scales.map(({ name, source, min, max, minAnswered, total }) => ({ name, source, min, max, minAnswered, total })),
    columns,
  };
  const comma = locale === "ar" ? "، " : ", ";
  const answersOf = (c: Meaning) => (c.answers.length === 0 ? (c.holds === "group" ? t.anything : "") : c.answers.map((a) => (a.value === undefined ? a.text : a.text ? `${a.value} = ${a.text}` : String(a.value))).join(comma));
  const meanings = columns.map((c) => [c.name, t.holds[c.holds], answersOf(c), c.scale ?? "", c.axis ?? "", c.holds !== "item" ? "" : c.reversed ? t.reversed : t.straight, c.holds !== "item" && c.holds !== "group" ? "" : noAnswer === null || c.answers.length === 0 ? t.leaveEmpty : t.writeCode(noAnswer)]);
  return { sheet: { dictionary, titles: [t.answers, t.meanings], rtl: locale === "ar", rows, meanings: [t.headings, ...meanings] }, items: items.length };
}
