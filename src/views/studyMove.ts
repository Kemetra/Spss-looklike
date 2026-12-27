import { samePlace } from "../recentTheses";
import type { FileKnown, FoundFile } from "../types/studyMove";
import type { SavedSession } from "./analysisChoices";
import { isFar, type DataShelf } from "./dataShelf";
import { ENGINE } from "./engineRules";
import type { AnalysisItem, OutputFile, OutputItem } from "./outputs";
import { fingerprintOf } from "./planRecord";

/** A data file that the thesis leans on, however many of its parts were read from it. */
export interface StudyFile {
  /** Every way in which the thesis writes its place; the first one is read. */
  paths: string[];
  name: string;
  /** The contents that it was read with, each once. */
  known: string[];
  /** How many people stood in it. Older work does not say. */
  people: number | null;
  /** The ids of the data of the thesis that come from it. */
  entries: string[];
  results: number;
  /** Only the measurements of another file came from it. */
  measured: boolean;
  /** On another computer of the network, which the app does not turn to unasked. */
  far: boolean;
}

type Parts = { work: SavedSession | null; data?: DataShelf; items: OutputItem[] };

const analyses = (items: OutputItem[]) => items.filter((i): i is AnalysisItem => i.kind === "analysis");
export const bareName = (path: string) => path.split(/[\\/]/).pop() ?? path;

/** The data files behind a thesis, in the order of its list. The fictional sample is in the app itself. */
export function filesOf({ work, data, items }: Parts): StudyFile[] {
  const files: StudyFile[] = [];
  const add = (path: string, sha256: string, more: Partial<Pick<StudyFile, "people">> & { entry?: string; result?: boolean; measured?: boolean }) => {
    let file = files.find((f) => samePlace(f.paths[0], path));
    if (!file) files.push((file = { paths: [], name: bareName(path), known: [], people: null, entries: [], results: 0, measured: true, far: isFar({ type: "file", path }) }));
    if (!file.paths.includes(path)) file.paths.push(path);
    if (!file.known.includes(sha256)) file.known.push(sha256);
    file.people ??= more.people ?? null;
    if (more.entry && !file.entries.includes(more.entry)) file.entries.push(more.entry);
    if (more.result) file.results += 1;
    if (!more.measured) file.measured = false;
  };
  const addWork = (w: SavedSession, more: { entry?: string; result?: boolean } = {}) => {
    if (w.source.type === "file") add(w.source.path, w.sha256, { ...more, people: w.rows });
  };
  for (const entry of data?.all ?? []) addWork(entry.work, { entry: entry.id });
  if (work) addWork(work);
  for (const { made, earlier } of analyses(items)) {
    if (made) addWork(made.work, { result: true });
    for (const old of earlier ?? []) if (old.made) addWork(old.made.work);
  }
  for (const { id, combined } of data?.all ?? []) combined?.times.forEach((t, i) => add(t.path, combined.read[i].sha256, { entry: id, measured: true }));
  return files;
}

export const asKnown = ({ paths, known }: StudyFile): FileKnown => ({ path: paths[0], known });

/** What the list in the pack says beside the names and the checksums of its files. */
export async function aboutStudy({ savedAt, v, items, plans = [] }: Pick<OutputFile, "savedAt" | "v" | "items" | "plans">) {
  const seedsOf = ({ result }: AnalysisItem) => Object.fromEntries(result.notes.filter((n) => n.code.endsWith("_seed")).map((n) => [n.code, n.detail.names[0] ?? n.detail.key]));
  const scripts = items.flatMap((i) => (i.kind === "script" ? [i] : []));
  return {
    savedAt,
    thesisVersion: v,
    results: analyses(items).map((item) => {
      const { id, result: r } = item;
      return { id, analysis: r.analysis, at: r.ranAt, app: r.appVersion, engine: r.engine ?? 1, r: r.rVersion, seeds: seedsOf(item), dataSha256: r.fileSha256 };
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

/** Files that are not where the thesis says, by name. One that only holds a measurement is missed only when it is combined again. */
export const goneOf = (files: StudyFile[], found: FoundFile[]) => files.filter((f, i) => !f.far && !f.measured && found[i]?.state === "gone").map((f) => f.name);
