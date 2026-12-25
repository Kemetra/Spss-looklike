import type { DataAnalysisResult, DatasetSummary } from "../types/dataAnalysis";
import { KINDS, isObject, readSession, type SavedSession } from "./analysisChoices";

interface Common {
  id: string;
  /** The person's own title. Without one, the title follows the result and the language. */
  title: string | null;
  addedAt: string;
}
export type AnalysisItem = Common & { kind: "analysis"; result: DataAnalysisResult; aiDraft: string | null };
export type TextItem = Common & { kind: "text"; text: string };
export type OutputItem = AnalysisItem | TextItem;

/** The saved output file. It holds results and where the data is, never the rows. */
export interface OutputFile {
  format: "thesis-studio-output";
  v: 1;
  savedAt: string;
  /** The open data file and its choices, as in the automatic saving. */
  work: SavedSession | null;
  items: OutputItem[];
}

/** The list as it is kept on this computer between two starts of the app. */
export interface OutputsDraft {
  items: OutputItem[];
  /** The item that automatic updates on the analysis page belong to. */
  liveId: string | null;
  path: string | null;
  unsaved: boolean;
  work: SavedSession | null;
}

const isText = (x: unknown): x is string => typeof x === "string";
const isTextOrNull = (x: unknown) => x === null || isText(x);
const isLabel = (x: unknown) => isObject(x) && isText(x.key) && Array.isArray(x.names) && x.names.every(isText);

function isTable(x: unknown): boolean {
  if (!isObject(x) || !isText(x.id) || !(x.subject === null || isLabel(x.subject))) return false;
  const { columns, rows } = x;
  if (!Array.isArray(columns) || !columns.every(isLabel) || !Array.isArray(rows)) return false;
  return rows.every(
    (r) => isObject(r) && isLabel(r.label) && Array.isArray(r.cells) && r.cells.length === columns.length && r.cells.every((c) => c === null || typeof c === "number"),
  );
}

const isCount = (x: unknown) => typeof x === "number";

/** How the answers were prepared. Results saved before that existed have none. */
function isPreparationRecord(x: unknown): boolean {
  if (!isObject(x) || !Array.isArray(x.codings) || !Array.isArray(x.reversed) || !Array.isArray(x.scores)) return false;
  return (
    x.codings.every((c) => Array.isArray(c) && c.every((a) => isObject(a) && isText(a.text) && (a.value === null || isCount(a.value)))) &&
    x.reversed.every((r) => isObject(r) && isText(r.name) && isCount(r.min) && isCount(r.max)) &&
    x.scores.every((s) => isObject(s) && isText(s.name) && [s.items, s.min, s.max, s.minAnswered, s.partial, s.unscored].every(isCount))
  );
}

/** The parts of a mediation or moderation model; the page cannot show such a result without them. */
const isModelRecord = (x: unknown) =>
  isObject(x) && isText(x.focal) && Array.isArray(x.mediators) && x.mediators.every(isText) && isTextOrNull(x.moderator) && typeof x.serial === "boolean";

/** A cause map whose numbers all point at a box that exists. */
function isMapRecord(x: unknown): boolean {
  if (!isObject(x) || !Array.isArray(x.nodes) || !x.nodes.every((n) => isObject(n) && isText(n.name) && typeof n.hidden === "boolean" && isCount(n.x) && isCount(n.y))) return false;
  const size = x.nodes.length;
  const isPlace = (n: unknown) => Number.isInteger(n) && (n as number) >= 0 && (n as number) < size;
  const arePlaces = (list: unknown) => Array.isArray(list) && list.every(isPlace);
  return (
    [x.focal, x.outcome].every(isPlace) && [x.held, x.lacking].every(arePlaces) &&
    [x.arrows, x.claims].every((lists) => Array.isArray(lists) && lists.every((l) => arePlaces(l) && l.length > 1))
  );
}

/** A question about a regression, as people read it. */
const isQuestionRecord = (x: unknown) =>
  isObject(x) && [x.factor, x.from, x.to].every(isText) && (x.matters === null || isCount(x.matters)) && typeof x.groups === "boolean" && Array.isArray(x.others) && x.others.every(isText);

function isResult(x: unknown): boolean {
  return (
    isObject(x) &&
    [...KINDS, "ask"].some((k) => k === x.analysis) &&
    (x.method === "pearson" || x.method === "spearman") &&
    [x.outcome, x.group, x.sheet].every(isTextOrNull) &&
    [x.fileName, x.fileSha256, x.rVersion, x.appVersion, x.ranAt].every(isText) &&
    [x.rowsUsed, x.rowsTotal].every((n) => typeof n === "number") &&
    typeof x.completeRows === "boolean" &&
    Array.isArray(x.tables) &&
    x.tables.every(isTable) &&
    Array.isArray(x.notes) &&
    x.notes.every((n) => isObject(n) && isText(n.code) && isLabel(n.detail)) &&
    Array.isArray(x.missingCodes) &&
    x.missingCodes.every((m) => isObject(m) && isText(m.column) && typeof m.value === "number") &&
    (x.preparation === undefined || isPreparationRecord(x.preparation)) &&
    (x.analysis === "mediation" || x.analysis === "moderation" ? isModelRecord(x.model) : true) &&
    (x.analysis === "cause_map" ? isMapRecord(x.map) : true) &&
    (x.analysis === "ask" ? isQuestionRecord(x.question) : true) &&
    (x.robust === undefined || typeof x.robust === "boolean")
  );
}

function isItem(x: unknown): x is OutputItem {
  if (!isObject(x) || !isText(x.id) || !isTextOrNull(x.title) || !isText(x.addedAt)) return false;
  return x.kind === "text" ? isText(x.text) : x.kind === "analysis" && isTextOrNull(x.aiDraft) && isResult(x.result);
}

/** The list in a file or in the automatic saving; null when this version of the app cannot show all of it. */
export function readOutputs(raw: unknown): { items: OutputItem[]; work: SavedSession | null } | null {
  if (!isObject(raw) || !Array.isArray(raw.items) || !raw.items.every(isItem)) return null;
  if (new Set(raw.items.map((i) => i.id)).size !== raw.items.length) return null;
  const items = raw.items.map((i) =>
    i.kind === "analysis" ? { ...i, result: { ...i.result, preparation: i.result.preparation ?? { codings: [], reversed: [], scores: [] } } } : i,
  );
  return { items, work: readSession(raw.work) };
}

/** Whether the open file is the one the result came from, but with other contents. */
export const isOutOfDate = (result: DataAnalysisResult, data: Pick<DatasetSummary, "fileName" | "sheet" | "sha256"> | null) =>
  data !== null && result.fileName === data.fileName && result.sheet === data.sheet && result.fileSha256 !== data.sha256;
