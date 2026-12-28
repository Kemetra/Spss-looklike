import { samePlace } from "../recentTheses";
import type { ReadAs } from "../types/dataAnalysis";
import type { FileKnown, FoundFile, TableKnown } from "../types/studyMove";
import type { SavedSession } from "./analysisChoices";
import { isFar, type DataShelf } from "./dataShelf";
import { ENGINE, rulesOf } from "./engineRules";
import { isItem, type AnalysisItem, type OutputFile, type OutputItem } from "./outputs";
import { fingerprintOf, type PlanRecord } from "./planRecord";
import { restOf } from "./planRest";

/** A data file that the thesis leans on, however many of its parts were read from it. */
export interface StudyFile {
  /** Every way in which the thesis writes its place; the first one is read. */
  paths: string[];
  name: string;
  /** The contents that it was read with, each once. */
  known: string[];
  /** The ones that were read last. An older copy of the file is not the file that the thesis goes on with. */
  last: string;
  /** The tables that were read from it then. */
  tables: TableKnown[];
  /** How many people stood in it. Older work does not say. */
  people: number | null;
  /** The ids of the data of the thesis that come from it. */
  entries: string[];
  results: number;
  /** Only the measurements of another file came from it. */
  measured: boolean;
  /** Only numbers from before, which were calculated again since, came from it. */
  before: boolean;
  /** The file went on under its name in another place, with the same answers or the same columns, and only results from before that name this one. */
  moved: boolean;
  /** On another computer of the network, which the app does not turn to unasked. */
  far: boolean;
}

type Parts = { work: SavedSession | null; data?: DataShelf; items: OutputItem[]; plans?: PlanRecord[] };

/** The results that this version can read. An entry that it cannot show stays in the file as it is. */
const analyses = (items: OutputItem[]) => items.filter((i): i is AnalysisItem => isItem(i) && i.kind === "analysis" && !i.result.joined);
export const bareName = (path: string) => path.split(/[\\/]/).pop() ?? path;
const timeOf = (at: string) => Date.parse(at) || 0;

/** "answers (2).csv" without its number, which a second file of one name gets on the way. */
const unnumbered = (name: string) => name.toLowerCase().replace(/\s*\(\d+\)(?=\.[^.]*$)/, "");
/** Whether another file of the study has the same name, so that the name alone does not say which one is meant. */
export const hasTwin = (file: StudyFile, files: StudyFile[]) => files.some((f) => f !== file && unnumbered(f.name) === unnumbered(file.name));

/** The data files behind a thesis, in the order of its list. The fictional sample is in the app itself. `thesis`: where the thesis is. */
export function filesOf({ work, data, items, plans }: Parts, thesis: string | null = null): StudyFile[] {
  const files: StudyFile[] = [];
  /** When each file was read with which contents. */
  const read = new Map<StudyFile, { sha256: string; at: number; ran: boolean; table: TableKnown | null; columns: string | null }[]>();
  const add = (path: string, { sha256, contents, sheet, encoding, reading, columns }: ReadAs & { sha256: string; contents?: string; columns?: string[] }, at: number, more: { people?: number; entry?: string; result?: boolean; measured?: boolean; before?: boolean; ran?: boolean }) => {
    let file = files.find((f) => samePlace(f.paths[0], path));
    if (!file) {
      files.push((file = { paths: [], name: bareName(path), known: [], last: sha256, tables: [], people: null, entries: [], results: 0, measured: true, before: true, moved: false, far: isFar({ type: "file", path }, thesis) }));
      read.set(file, []);
    }
    if (!file.paths.includes(path)) file.paths.push(path);
    if (!file.known.includes(sha256)) file.known.push(sha256);
    file.people ??= more.people ?? null;
    if (more.entry && !file.entries.includes(more.entry)) file.entries.push(more.entry);
    if (more.result) file.results += 1;
    if (!more.measured) file.measured = false;
    if (!more.before) file.before = false;
    read.get(file)!.push({ sha256, at, ran: more.ran === true, table: contents ? { sheet, encoding, reading, contents } : null, columns: columns ? JSON.stringify(columns) : null });
  };
  const addWork = (w: SavedSession, at: string, more: Omit<Parameters<typeof add>[3], "people"> = {}) => {
    if (w.source.type === "file") add(w.source.path, w, timeOf(at), { ...more, people: w.rows });
  };
  for (const { id, work: w } of data?.all ?? []) addWork(w, w.savedAt, { entry: id });
  if (work) addWork(work, work.savedAt);
  // A plan that was interrupted goes on with its own data.
  for (const { work: w } of (plans ?? []).flatMap((p) => restOf(p) ?? [])) addWork(w, w.savedAt);
  const results = analyses(items);
  for (const { made, result } of results) if (made) addWork(made.work, result.ranAt, { result: true, ran: true });
  for (const { id, combined } of data?.all ?? []) combined?.times.forEach((t, i) => add(t.path, { ...t, ...combined.read[i] }, 0, { entry: id, measured: true }));
  for (const { earlier } of results) for (const { made, result } of earlier ?? []) if (made) addWork(made.work, result.ranAt, { before: true, ran: true });
  for (const file of files) {
    const all = read.get(file)!;
    // Open data are saved again and again without being read again, so a calculation says better when that was.
    const times = all.filter((r) => r.ran || !all.some((x) => x.ran && x.sha256 === r.sha256));
    file.last = times.reduce((a, b) => (b.at > a.at ? b : a)).sha256;
    const tables = all.flatMap(({ sha256, table }) => (sha256 === file.last && table ? [table] : []));
    file.tables = tables.filter((t, i) => tables.findIndex((x) => x.contents === t.contents && x.sheet === t.sheet) === i);
    // The name alone can be the one of another file, which says nothing about where this one is.
    const goesOnIn = (f: StudyFile) => f !== file && f.entries.length > 0 && f.name.toLowerCase() === file.name.toLowerCase() && read.get(f)!.some((r) => all.some((x) => x.sha256 === r.sha256 || (x.columns !== null && x.columns === r.columns)));
    file.moved = file.entries.length === 0 && files.some(goesOnIn);
  }
  return files;
}

export const asKnown = ({ paths, last, tables }: StudyFile): FileKnown => ({ path: paths[0], known: [last], tables });

/** What the list in the pack says beside the names and the checksums of its files. */
export async function aboutStudy({ savedAt, v, items, plans = [] }: Pick<OutputFile, "savedAt" | "v" | "items" | "plans">) {
  const seedsOf = ({ result }: AnalysisItem) => Object.fromEntries(result.notes.filter((n) => n.code.endsWith("_seed")).map((n) => [n.code, n.detail.names[0] ?? n.detail.key]));
  const scripts = items.flatMap((i) => (isItem(i) && i.kind === "script" ? [i] : []));
  return {
    savedAt,
    thesisVersion: v,
    results: analyses(items).map((item) => {
      const { id, result: r } = item;
      return { id, analysis: r.analysis, at: r.ranAt, app: r.appVersion, engine: rulesOf(r), r: r.rVersion, seeds: seedsOf(item), dataSha256: r.fileSha256 };
    }),
    // A script is only text here. The app runs none of them by itself.
    scripts: await Promise.all(scripts.map(async ({ id, code, result }) => ({ id, sha256: code === null ? result.scriptSha256 : await fingerprintOf(code), r: result.rVersion, libraries: result.libraries, dataSha256: result.fileSha256 }))),
    plans: plans.map(({ id, fingerprint }) => ({ id, fingerprint })),
  };
}

/** What differs between the computer where the results were calculated and this one. */
export interface OtherEnvironment {
  /** The versions of R that gave the results, without the one that is here. */
  r: string[];
  /** Null when R cannot calculate here. */
  here: string | null;
  /** Some results follow rules of a newer version of the app. */
  newer: boolean;
}
export function environmentOf(items: OutputItem[], here: string | null): OtherEnvironment {
  const all = analyses(items).map((i) => i.result);
  return { r: [...new Set(all.map((r) => r.rVersion))].filter((r) => r !== here).sort(), here, newer: all.some((r) => (r.engine ?? 1) > ENGINE) };
}

/** What scripts printed and what SPSS wrote stand in the thesis as they came. They can hold people's answers and the names of folders. */
export const hasPrinted = (items: OutputItem[]) => items.some((i: OutputItem | null) => i?.kind === "script" || i?.kind === "spss");

/** A file that the page asks for. */
export interface MissingFile {
  name: string;
  /** How many people stood in it, where two files have one name. */
  people: number | null;
  /** One with this name lies beside the thesis, and it holds something else. */
  other: boolean;
}
export const isGone = (found: FoundFile | undefined) => found?.state === "gone" || found?.state === "other";
/** Files that are not where the thesis says. Nothing is calculated any more from one that only a measurement or numbers from before came from. */
export const goneOf = (files: StudyFile[], found: FoundFile[]): MissingFile[] =>
  files.flatMap((f, i) => (!f.far && !f.measured && !f.before && !f.moved && isGone(found[i]) ? [{ name: f.name, people: hasTwin(f, files) ? f.people : null, other: found[i].state === "other" }] : []));
