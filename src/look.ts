import { useSyncExternalStore } from "react";
import type { AnalysisReport } from "./types/dataAnalysis";

export const LOOK_STYLES = ["app", "spss", "apa", "thesis"] as const;
export type LookStyle = (typeof LOOK_STYLES)[number];

/** The font and the sizes, in points, that one faculty or university asks for. */
export interface Setup {
  name: string;
  font: string;
  textSize: number;
  tableSize: number;
}

/** How every table and drawing looks. Only the thesis look uses the font and the sizes. */
export interface Look extends Omit<Setup, "name"> {
  style: LookStyle;
  /** The number of the first table, where tables are numbered. */
  firstTable: number;
}

/** What is remembered: one choice, and a setup for each thesis. An empty name is shown as "Thesis 1", "Thesis 2"... */
export interface SavedLook {
  style: LookStyle;
  firstTable: number;
  setups: Setup[];
  chosen: number;
}

export const NEW_SETUP: Setup = { name: "", font: "Times New Roman", textSize: 14, tableSize: 12 };
export const DEFAULT_SAVED: SavedLook = { style: "app", firstTable: 1, setups: [NEW_SETUP], chosen: 0 };
export const SIZES = { min: 8, max: 24 };
/** Excel refuses a longer name. */
export const FONT_LETTERS = 31;
export const NAME_LETTERS = 60;
export const MAX_SETUPS = 30;

const STORAGE_KEY = "thesis-studio-look";

const whole = (value: unknown, min: number, max: number, otherwise: number) =>
  typeof value === "number" && Number.isInteger(value) && value >= min && value <= max ? value : otherwise;
const fields = (value: unknown) => (typeof value === "object" && value !== null ? value : {}) as Record<string, unknown>;

function readSetup(value: unknown): Setup {
  const { name, font, textSize, tableSize } = fields(value);
  const d = NEW_SETUP;
  return {
    name: typeof name === "string" ? name.slice(0, NAME_LETTERS) : "",
    font: (typeof font === "string" && font.replace(/["\\;{}<>]/g, "").trim().slice(0, FONT_LETTERS)) || d.font,
    textSize: whole(textSize, SIZES.min, SIZES.max, d.textSize),
    tableSize: whole(tableSize, SIZES.min, SIZES.max, d.tableSize),
  };
}

/** A saved choice, with the default in place of everything that cannot be used. */
export function readLook(value: unknown): SavedLook {
  const saved = fields(value);
  const setups = Array.isArray(saved.setups) && saved.setups.length > 0 ? saved.setups.slice(0, MAX_SETUPS).map(readSetup) : DEFAULT_SAVED.setups;
  return {
    style: LOOK_STYLES.find((s) => s === saved.style) ?? DEFAULT_SAVED.style,
    firstTable: whole(saved.firstTable, 1, 999, DEFAULT_SAVED.firstTable),
    setups,
    chosen: whole(saved.chosen, 0, setups.length - 1, 0),
  };
}

export function lookOf({ style, firstTable, setups, chosen }: SavedLook): Look {
  const { font, textSize, tableSize } = setups[chosen];
  return { style, firstTable, font, textSize, tableSize };
}

function load(): SavedLook {
  try {
    return readLook(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null"));
  } catch {
    return DEFAULT_SAVED;
  }
}

let current: SavedLook | null = null;
const listeners = new Set<() => void>();
export const getSaved = () => (current ??= load());

export function setLook(change: Partial<SavedLook>) {
  current = readLook({ ...getSaved(), ...change });
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
  } catch {
    // The choice still holds until the app closes.
  }
  listeners.forEach((l) => l());
}

export function changeSetup(change: Partial<Setup>) {
  const { setups, chosen } = getSaved();
  setLook({ setups: setups.map((s, i) => (i === chosen ? { ...s, ...change } : s)) });
}

/** A new setup starts as a copy of the one that is chosen. */
export function addSetup() {
  const { setups, chosen } = getSaved();
  if (setups.length < MAX_SETUPS) setLook({ setups: [...setups, { ...setups[chosen], name: "" }], chosen: setups.length });
}

export function removeSetup() {
  const { setups, chosen } = getSaved();
  if (setups.length > 1) setLook({ setups: setups.filter((_, i) => i !== chosen), chosen: Math.max(0, chosen - 1) });
}

export const useSavedLook = (): SavedLook =>
  useSyncExternalStore((l) => {
    listeners.add(l);
    return () => listeners.delete(l);
  }, getSaved);

export const useLook = (): Look => lookOf(useSavedLook());

/** What a thesis file keeps of the look: the style, and the setup that was chosen for it. */
export interface ThesisLook {
  style: LookStyle;
  firstTable: number;
  setup: Setup;
}
export function lookToKeep(): ThesisLook {
  const { style, firstTable, setups, chosen } = getSaved();
  return { style, firstTable, setup: setups[chosen] };
}
/** The look of a thesis that was opened. Its setup is chosen where it exists, and added where it does not; the others stay. */
export function takeLook(kept: unknown) {
  const { style, firstTable, setup } = fields(kept);
  // Files of older versions say nothing about it.
  if (style === undefined) return;
  const wanted = readLook({ style, firstTable, setups: [setup] });
  const { setups } = getSaved();
  const same = setups.findIndex((s) => JSON.stringify(s) === JSON.stringify(wanted.setups[0]));
  const room = setups.length < MAX_SETUPS;
  setLook({ style: wanted.style, firstTable: wanted.firstTable, ...(same >= 0 ? { chosen: same } : room ? { setups: [...setups, wanted.setups[0]], chosen: setups.length } : {}) });
}

export const isNumbered = (look: { style: LookStyle }) => look.style === "apa" || look.style === "thesis";

/** The report with the number of each table in its title. `before`: how many tables stand before it. A title of two lines has its number in the first. */
export function numberTables(report: AnalysisReport, look: Look, before = 0): AnalysisReport {
  if (!isNumbered(look)) return report;
  const word = report.locale === "ar" ? "جدول" : "Table";
  return {
    ...report,
    tables: report.tables.map((table, i) => {
      const n = look.firstTable + before + i;
      return { ...table, title: look.style === "apa" ? `${word} ${n}\n${table.title}` : `${word} (${n}): ${table.title}` };
    }),
  };
}

/** Keeps "p < .001" on one line: cut in two in Arabic text, it reads as if the sign were turned round. */
export const keepTogether = (text: string) => text.replace(/\bp ([<>=]) /g, "p\u00a0$1\u00a0");

/** For text on a page: a bracket of numbers is one piece from left to right, and "from" and "to" stay with their numbers. */
export const setText = (text: string) =>
  keepTogether(text)
    .replace(/\([^()\p{Script=Arabic}]{0,60}[=<>][^()\p{Script=Arabic}]{0,60}\)/gu, (part) => `\u2066${part.replace(/[\u200e\u200f]/g, "").replace(/،/g, ",").replace(/ /g, "\u00a0")}\u2069`)
    .replace(/(^|\s)(من|إلى) (?=\u200e?-?\d)/g, "$1$2\u00a0");

/** An English line may begin with an Arabic name or list some: the names then still follow one another from left to right, and each keeps its own quotation marks. */
export const listInOrder = (text: string, locale: "ar" | "en") =>
  locale === "en" ? text.replace(/(\p{Script=Arabic}), /gu, "$1,\u200e ").replace(/(\p{Script=Arabic}[^“”A-Za-z]*”)(?!\u200e)/gu, "$1\u200e") : text;
