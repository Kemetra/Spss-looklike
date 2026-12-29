import { useSyncExternalStore } from "react";
import { signsInPlace } from "./i18n/direction";
import type { AnalysisReport } from "./types/dataAnalysis";

export const LOOK_STYLES = ["app", "spss", "apa", "thesis"] as const;
export type LookStyle = (typeof LOOK_STYLES)[number];

/** How sure the intervals of an analysis can be, in percent. */
export const LEVELS = [90, 95, 99] as const;
export const LEVEL_WORDS = ["", "3", "5", "7", "none"] as const;

/** How the results of one thesis look, and what its analyses begin with. Each thesis has its own, and a new one begins with a copy of what the person chose for new ones. */
export interface Look {
  style: LookStyle;
  /** Only the thesis look uses the font and the sizes, in points. */
  font: string;
  textSize: number;
  tableSize: number;
  /** The number of the first table, where tables are numbered. */
  firstTable: number;
  /** How many digits stand after the point: three like SPSS, or two. */
  digits: 2 | 3;
  /** Whether a p-value is written 0.032 or .032. */
  zero: boolean;
  /** A star beside each p-value below .05, and two below .01. */
  stars: boolean;
  /** Filled in where a new analysis asks for them. A result that is there does not change. */
  levels: (typeof LEVEL_WORDS)[number];
  manySamples: boolean;
  /** The level of the intervals, in the analyses that let a person change it. */
  level: (typeof LEVELS)[number];
}

export const DEFAULT_LOOK: Look = { style: "app", font: "Times New Roman", textSize: 14, tableSize: 12, firstTable: 1, digits: 3, zero: false, stars: false, levels: "", manySamples: false, level: 95 };
export const SIZES = { min: 8, max: 24 };
/** Excel refuses a longer name. */
export const FONT_LETTERS = 31;

const whole = (value: unknown, min: number, max: number, otherwise: number) =>
  typeof value === "number" && Number.isInteger(value) && value >= min && value <= max ? value : otherwise;
const fields = (value: unknown) => (typeof value === "object" && value !== null ? value : {}) as Record<string, unknown>;

/** The look as it stands in a file. The font and the sizes keep the place where older versions look for them. */
export interface KeptLook {
  style: LookStyle;
  firstTable: number;
  setup: { name: string } & Pick<Look, "font" | "textSize" | "tableSize">;
  numbers: Pick<Look, "digits" | "zero" | "stars">;
  analyses: Pick<Look, "levels" | "manySamples" | "level">;
}
export const keptLook = ({ style, firstTable, font, textSize, tableSize, digits, zero, stars, levels, manySamples, level }: Look): KeptLook => ({
  style,
  firstTable,
  setup: { name: "", font, textSize, tableSize },
  numbers: { digits, zero, stars },
  analyses: { levels, manySamples, level },
});

/** A look that was kept, with the default in place of everything that cannot be used. */
export function readLook(value: unknown): Look {
  const kept = fields(value);
  // Older versions kept a list of setups on the computer, and which of them was chosen.
  const old = Array.isArray(kept.setups) ? kept.setups[whole(kept.chosen, 0, kept.setups.length - 1, 0)] : null;
  const { font, textSize, tableSize } = fields(kept.setup ?? old);
  const { digits, zero, stars } = fields(kept.numbers);
  const { levels, manySamples, level } = fields(kept.analyses);
  const d = DEFAULT_LOOK;
  return {
    style: LOOK_STYLES.find((s) => s === kept.style) ?? d.style,
    font: (typeof font === "string" && font.replace(/["\\;{}<>]/g, "").trim().slice(0, FONT_LETTERS)) || d.font,
    textSize: whole(textSize, SIZES.min, SIZES.max, d.textSize),
    tableSize: whole(tableSize, SIZES.min, SIZES.max, d.tableSize),
    firstTable: whole(kept.firstTable, 1, 999, d.firstTable),
    digits: digits === 2 ? 2 : 3,
    zero: zero === true,
    stars: stars === true,
    levels: LEVEL_WORDS.find((l) => l === levels) ?? d.levels,
    manySamples: manySamples === true,
    level: LEVELS.find((l) => l === level) ?? d.level,
  };
}

/** Fonts and sizes under a name, of which older versions kept a list. */
export interface Setup {
  name: string;
  font: string;
  textSize: number;
  tableSize: number;
}
const SETUPS = "thesis-studio-look-setups";
export function earlierSetups(): Setup[] {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(SETUPS) ?? "[]");
    return (Array.isArray(kept) ? kept : []).map((s) => {
      const { font, textSize, tableSize } = readLook({ setup: s });
      return { name: String(fields(s).name ?? "").trim() || font, font, textSize, tableSize };
    });
  } catch {
    return [];
  }
}
/** A look now holds one of them, so the others are put aside before it takes their place. */
function putAside(kept: unknown) {
  const { setups } = fields(kept);
  if (!Array.isArray(setups) || setups.length < 2) return;
  const all = new Map([...earlierSetups(), ...setups].map((s) => [JSON.stringify(s), s]));
  try {
    localStorage.setItem(SETUPS, JSON.stringify([...all.values()]));
  } catch {
    // Full or closed: the chosen one is still in the look.
  }
}

/** One look that is remembered on this computer, for everything that shows it. */
function remembered(key: string, otherwise: () => Look) {
  let now: Look | null = null;
  const listeners = new Set<() => void>();
  const write = (look: Look) => {
    now = look;
    try {
      localStorage.setItem(key, JSON.stringify(keptLook(look)));
    } catch {
      // The choice still holds until the app closes.
    }
  };
  const get = (): Look => {
    if (now) return now;
    let kept: string | null = null;
    try {
      kept = localStorage.getItem(key);
      if (kept) {
        putAside(JSON.parse(kept));
        return (now = readLook(JSON.parse(kept)));
      }
    } catch {
      // Damaged or not readable: it begins again.
    }
    write(otherwise());
    return now!;
  };
  const set = (look: Look) => {
    write(look);
    listeners.forEach((l) => l());
  };
  const use = () =>
    useSyncExternalStore((l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    }, get);
  return { get, set, use };
}

const ofThesis = remembered("thesis-studio-look", () => DEFAULT_LOOK);
/** The first time, it is what the person had chosen before each thesis had a look of its own. */
const ofNew = remembered("thesis-studio-look-new", () => forNew(ofThesis.get()));
/** The number of the first table belongs to one thesis only. */
const forNew = (look: Look): Look => ({ ...look, firstTable: DEFAULT_LOOK.firstTable });

/** The look of the thesis that is open. */
export const getLook = ofThesis.get;
export const useLook = ofThesis.use;
/** What a new analysis of the open thesis begins with. */
export const analysisStart = () => {
  const { levels, manySamples, level } = getLook();
  return { levels, manySamples, level };
};
/** What a new thesis begins with. */
export const getNewLook = ofNew.get;
export const useNewLook = ofNew.use;

const chosen = new Set<() => void>();
/** Tells when the person changes the look of the open thesis, which is a change to save. */
export function onLookChosen(tell: () => void) {
  chosen.add(tell);
  return () => void chosen.delete(tell);
}

/** The person changes how the open thesis looks. */
export function changeLook(change: Partial<Look>) {
  ofNew.get();
  ofThesis.set(readLook(keptLook({ ...ofThesis.get(), ...change })));
  chosen.forEach((tell) => tell());
}

/** The look of a thesis that was opened. A file of an older version says nothing about it, and gets the look of a new one. */
export function takeLook(kept: unknown) {
  const other = ofNew.get();
  putAside(kept);
  ofThesis.set(fields(kept).style === undefined ? other : readLook(kept));
}

/** New theses look like the open one from now on. */
export const keepForNew = () => ofNew.set(forNew(ofThesis.get()));
export const setNewLook = (look: Look) => ofNew.set(forNew(look));
export const isSameLook = (a: Look, b: Look) => JSON.stringify(forNew(a)) === JSON.stringify(forNew(b));

export const isNumbered = (look: { style: LookStyle }) => look.style === "apa" || look.style === "thesis";

/** The report with the number of each table in its title. `before`: how many tables stand before it. A title of two lines has its number in the first. A table about single people has none, because files leave it out. */
export function numberTables(report: AnalysisReport, look: Look, before = 0): AnalysisReport {
  if (!isNumbered(look)) return report;
  const word = report.locale === "ar" ? "جدول" : "Table";
  let n = look.firstTable + before - 1;
  return {
    ...report,
    tables: report.tables.map((table) => {
      if (table.people) return table;
      n += 1;
      return { ...table, title: look.style === "apa" ? `${word} ${n}\n${table.title}` : `${word} (${n}): ${table.title}` };
    }),
  };
}

/** Keeps "p < .001" and "t(111.71) = -0.213" on one line: cut in two in Arabic text, they read as if the sign were turned round. */
export const keepTogether = (text: string) =>
  text.replace(/(\S) ([<>=]) (?=[\u200e\u200f\u2066]*-?\.?\d)/g, "$1\u00a0$2\u00a0").replace(/([([]-?[\d.]+), (?=-?[\d.]+[)\]])/g, "$1,\u00a0").replace(/(\d\d)% CI /g, "$1%\u00a0CI\u00a0");

/** "< .001" alone in a cell of a table. */
export const inOnePiece = (cell: string) => cell.replace(/^([\u200e\u200f]*[<>]) (?=-?\.?\d)/, "$1\u00a0");

/** For text on a page: a bracket of numbers is one piece from left to right, and "from" and "to" stay with their numbers. A line of code may break. */
export const setText = (text: string) =>
  keepTogether(text)
    .replace(/(?<![A-Za-z])\([^()\p{Script=Arabic}]{0,60}[=<>][^()\p{Script=Arabic}]{0,60}\)/gu, (part) => `\u2066${part.replace(/[\u200e\u200f]/g, "").replace(/،/g, ",").replace(/ /g, "\u00a0")}\u2069`)
    .replace(/(^|\s)(من|إلى) (?=[\u200e\u2066]?-?\d)/g, "$1$2\u00a0");

/** An English line may begin with an Arabic name or list some: the names then still follow one another from left to right, and each keeps its own quotation marks. */
export const listInOrder = (text: string, locale: "ar" | "en") =>
  locale === "en" ? text.replace(/(\p{Script=Arabic}), /gu, "$1,\u200e ").replace(/(\p{Script=Arabic}[^“”A-Za-z]*”)(?!\u200e)/gu, "$1\u200e") : signsInPlace(text);
