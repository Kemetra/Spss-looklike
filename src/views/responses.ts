import type { Addition, Counted, Following, Person } from "../types/responses";
import { isObject } from "./analysisChoices";
import { readCoverage } from "./coverage";
import { readNumber } from "./planning";

const DAY = 86_400_000;
/** The pace is that of this many days. */
const WINDOW = 7;
/** With fewer days than this since the first response, there is no pace to speak of. */
const DAYS_TO_KNOW = 3;
const MAX_LOG = 200;

export const readTarget = (text: string): number | null => {
  const n = readNumber(text);
  return n !== null && Number.isInteger(n) && n > 0 ? n : null;
};

export const fileOf = (path: string) => path.split(/[\\/]/).pop() ?? path;
/** `رضا العملاء.csv.zip` is about `رضا العملاء`. */
export const formName = (path: string) => fileOf(path).replace(/(\.(csv|zip|xlsx?|xlsm|xlsb|ods|tsv|txt))+$/i, "").trim() || fileOf(path);

const readPerson = (raw: unknown): Person => {
  if (!isObject(raw)) return { type: "auto" };
  if (raw.type === "column" && typeof raw.name === "string") return { type: "column", name: raw.name };
  return raw.type === "nobody" || raw.type === "answers" ? { type: raw.type } : { type: "auto" };
};

/** One that cannot be read is left out; the others stay. */
export function readFollowings(raw: unknown): Following[] {
  if (!isObject(raw) || !Array.isArray(raw.all)) return [];
  const text = (x: unknown) => (typeof x === "string" ? x : "");
  return raw.all.flatMap((f): Following[] => {
    if (!isObject(f) || typeof f.id !== "string" || typeof f.path !== "string") return [];
    const coverage = readCoverage(f.coverage);
    return [
      {
        id: f.id,
        path: f.path,
        name: text(f.name) || formName(f.path),
        sha256: text(f.sha256),
        target: text(f.target),
        person: readPerson(f.person),
        keep: f.keep === "last" ? "last" : "first",
        group: text(f.group),
        groupTarget: text(f.groupTarget),
        log: Array.isArray(f.log) ? (f.log.filter((l) => isObject(l) && typeof l.at === "string" && typeof l.fileName === "string" && typeof l.before === "number" && typeof l.after === "number") as Following["log"]) : [],
        ...(coverage && { coverage }),
      },
    ];
  });
}

export const withLog = (f: Following, entry: Following["log"][number]): Following => ({ ...f, log: [...f.log, entry].slice(-MAX_LOG) });

/** What the choice list shows for a person rule, and back. */
export const personValue = (p: Person, found: string | null) => (p.type === "column" ? `c:${p.name}` : p.type === "auto" ? (found === null ? "nobody" : `c:${found}`) : p.type);
export const personOf = (value: string): Person => (value.startsWith("c:") ? { type: "column", name: value.slice(2) } : { type: value === "answers" ? "answers" : "nobody" });

const dayOf = (text: string) => Date.parse(`${text}T00:00:00Z`);
const nameDay = (time: number) => new Date(time).toISOString().slice(0, 10);
/** The day on the person's own clock, which is what the responses are written in. */
export const localDay = (at: Date) => nameDay(Date.UTC(at.getFullYear(), at.getMonth(), at.getDate()));

/** The last days with nothing left out, so that a day without responses shows. */
export function lastDays(days: Counted[], count: number): Counted[] {
  if (days.length === 0) return [];
  const known = new Map(days.map((d) => [d.text, d.count]));
  const end = dayOf(days[days.length - 1].text);
  const start = Math.max(dayOf(days[0].text), end - (count - 1) * DAY);
  return Array.from({ length: Math.round((end - start) / DAY) + 1 }, (_, i) => nameDay(start + i * DAY)).map((text) => ({ text, count: known.get(text) ?? 0 }));
}

/** Responses for each day of the last week, counted back from the day of the latest export. */
export function paceOf(days: Counted[], exported: string): number | null {
  if (days.length === 0) return null;
  const end = Math.max(dayOf(exported), dayOf(days[days.length - 1].text));
  const since = Math.round((end - dayOf(days[0].text)) / DAY) + 1;
  if (!(since >= DAYS_TO_KNOW)) return null;
  const recent = days.filter((d) => dayOf(d.text) > end - WINDOW * DAY).reduce((n, d) => n + d.count, 0);
  return recent / Math.min(WINDOW, since);
}

/** null: at this pace it takes longer than anyone would wait, or nothing is missing. */
export function daysLeft(rows: number, target: number, pace: number | null): number | null {
  if (!pace || rows >= target) return null;
  const days = Math.ceil((target - rows) / pace);
  return days <= 365 ? days : null;
}

export const additionTo = (f: Following | null, file: string, sheet: string | null = null): Addition => ({
  path: f?.path ?? "",
  start: f === null,
  file,
  sheet,
  person: f?.person ?? { type: "auto" },
  keep: f?.keep ?? "first",
  edited: "new",
});
