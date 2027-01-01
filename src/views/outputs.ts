import type { DataAnalysisResult, DatasetSummary } from "../types/dataAnalysis";
import type { ScriptBlock, ScriptResult } from "../types/scripts";
import type { SpssOutput } from "../types/spssFiles";
import type { KeptLook } from "../look";
import { readWriter, type AiWriter } from "../ai";
import { readChapter, type Chapter } from "./chapter";
import { readReported, unreadReported, type Reported } from "./toReport";
import { readViva, type Viva } from "./viva";
import { readPapers, type Papers } from "./papers";
import { readDesk, type Desk } from "./comments";
import { readBoard, type PriorBoard } from "./priorStudies";
import { readWords, type ThesisWords } from "./thesisWords";
import { entryFor, readShelf, withOpen, type DataShelf } from "./dataShelf";
import { KINDS, contentsOf, inOrder, isChance, isDesign, isObject, isModerations, isParts, isRests, isRouteArrows, isShakeRecord, readMade, readSession, sameContents, type Made, type SavedSession } from "./analysisChoices";
import { NO_FILES, type FilesNow } from "./filesNow";
import { isScreen, joinScreens, readUsed, type SavedScreen, type UsedScreen } from "./ownMethod";
import { readPlans, type PlanRecord } from "./planRecord";
import { buildReport } from "./analysisReport";
import { isWhole } from "./repeat";

interface Common {
  id: string;
  /** The person's own title. Without one, the title follows the result and the language. */
  title: string | null;
  addedAt: string;
}
/** Who wrote the draft of the assistant that stands with a result. `edited`: the person changed its words. Missing in older drafts. */
export type DraftWriter = AiWriter & { edited?: boolean };
/** `made` is null for results of an older version. `why`: the person's reason for choosing this analysis. */
export type AnalysisItem = Common & { kind: "analysis"; result: DataAnalysisResult; aiDraft: string | null; draftBy?: DraftWriter; made: Made | null; why?: string; earlier?: EarlierResult[]; /** What tells it from another result with the same title. Only the shown copy has it (`itemsIn`), and no file. */ apart?: string };
/** What an entry held before it was repeated on changed data, or calculated with another choice; oldest first. */
export interface EarlierResult {
  result: DataAnalysisResult;
  made: Made | null;
  aiDraft: string | null;
  draftBy?: DraftWriter;
  replacedAt: string;
  /** Columns that had another name then. */
  names?: Record<string, string>;
}
export type TextItem = Common & { kind: "text"; text: string };
/** Files that a script wrote are kept only until the next run, so they are not part of the entry. */
export type KeptScript = Omit<ScriptResult, "files">;
/** `code` is what ran, not what the editor holds now. `screen`: the person's own method behind it, read by `usedOf`. */
export type ScriptItem = Common & { kind: "script"; code: string | null; result: KeptScript; screen?: unknown };
/** An output file of SPSS, as it was when it was opened. */
export type SpssItem = Common & { kind: "spss"; output: SpssOutput };
export type OutputItem = AnalysisItem | TextItem | ScriptItem | SpssItem;

/** The saved output file. It holds results and where the data is, never the rows. */
export interface OutputFile {
  format: "thesis-studio-output";
  /** 2: with more than one data file. A version that knows only one refuses it and does not lose the others. */
  v: 1 | 2;
  savedAt: string;
  /** The open data file and its choices, as in the automatic saving. */
  work: SavedSession | null;
  /** Every data file with its own preparation. The open one says the same as `work`, which older versions know. */
  data?: DataShelf;
  items: OutputItem[];
  /** The results chapter that is built from the list. */
  chapter?: Chapter | null;
  /** The person's answers to the questions of a committee. */
  viva?: Viva;
  /** What the papers of the thesis need beside the results. */
  papers?: Papers;
  /** The comments of a supervisor, with the person's replies. */
  comments?: Desk;
  /** What earlier studies found, beside the results. */
  prior?: PriorBoard;
  /** The language of the files, the names in both languages and the words of the supervisor. */
  words?: ThesisWords;
  /** The plans that were approved, oldest first. */
  plans?: PlanRecord[];
  /** The screens for commands of R that the person saved, with what they wrote about each method. */
  screens?: SavedScreen[];
  /** The points of a thesis that the person has answered, with the time. */
  reported?: Reported;
  look?: KeptLook;
  /** What an earlier opening could not read of these parts. Nothing reads it but a person, or a later version. */
  damaged?: Damaged;
}

/** The list as it is kept on this computer between two starts of the app. */
export interface OutputsDraft {
  items: OutputItem[];
  /** The item that automatic updates on the analysis page belong to. */
  liveId: string | null;
  path: string | null;
  /** When the file at `path` was saved, as it was opened or written here. Drafts of older versions do not say. */
  savedAt: string | null;
  unsaved: boolean;
  /** The data of the thesis as they were last saved, and their entry in the list of data files. */
  work: SavedSession | null;
  workId: string | null;
  shelf: DataShelf;
  chapter: Chapter | null;
  viva: Viva;
  papers: Papers;
  comments: Desk;
  prior: PriorBoard;
  words: ThesisWords;
  plans: PlanRecord[];
  screens: SavedScreen[];
  reported: Reported;
  unread: Unread;
}

/** What a file holds that this version cannot show. It goes back into the file as it was. */
export interface Unread {
  items: unknown[];
  parts: Record<string, unknown>;
  screens?: unknown[];
  /** What a later version says in another form about the points of the reporting list. */
  reported?: Record<string, unknown>;
  /** Parts that could be read only in part, or not at all, as they came. */
  damaged?: Damaged;
}
/** The names of these parts. "results": what made a result, or what it said before; the result itself is shown. */
export const DAMAGED_PARTS = ["results", "work", "data", "chapter", "viva", "papers", "comments", "prior", "words", "plans"] as const;
export type DamagedPart = (typeof DAMAGED_PARTS)[number];
export type Damaged = Partial<Record<DamagedPart, unknown[]>>;
export const NOTHING_UNREAD: Unread = { items: [], parts: {} };
/** Everything a file or the automatic saving can hold, as far as this version knows. */
const PARTS = ["format", "v", "savedAt", "work", "items", "chapter", "viva", "papers", "comments", "prior", "words", "plans", "screens", "reported", "look", "liveId", "path", "unsaved", "data", "shelf", "workId", "damaged"];
const once = (all: unknown[]) => [...new Map(all.map((x) => [JSON.stringify(x), x])).values()];
function joinDamaged(...all: (Damaged | undefined)[]): { damaged?: Damaged } {
  const found = DAMAGED_PARTS.flatMap((part) => {
    const parts = once(all.flatMap((d) => d?.[part] ?? []));
    return parts.length > 0 ? [[part, parts]] : [];
  });
  return found.length > 0 ? { damaged: Object.fromEntries(found) } : {};
}
/** The parts that could be read only in part. */
export const damagedIn = ({ damaged }: Unread): DamagedPart[] => DAMAGED_PARTS.filter((part) => damaged?.[part]);
/** What two lists could not show, once each. */
export function joinUnread(a: Unread, b: Unread): Unread {
  const screens = once([...(a.screens ?? []), ...(b.screens ?? [])]);
  const reported = { ...a.reported, ...b.reported };
  return { items: once([...a.items, ...b.items]), parts: { ...a.parts, ...b.parts }, ...(screens.length > 0 && { screens }), ...(Object.keys(reported).length > 0 && { reported }), ...joinDamaged(a.damaged, b.damaged) };
}
/** The list as it is written, with what could not be shown. */
export const withUnread = <T extends { items: OutputItem[]; screens?: SavedScreen[]; reported?: Reported }>(list: T, { items, parts, screens = [], reported, damaged }: Unread): T => ({
  ...parts,
  ...list,
  ...(damaged && { damaged }),
  items: [...list.items, ...(items as OutputItem[])],
  ...(screens.length > 0 && { screens: [...(list.screens ?? []), ...(screens as SavedScreen[])] }),
  ...(reported && { reported: { ...(reported as Reported), ...list.reported } }),
  // Screens in a form that only a later version knows stay, as long as nobody saves one here.
  ...(!list.screens?.length && screens.length === 0 && parts.screens !== undefined && { screens: parts.screens as SavedScreen[] }),
});

/** A script can draw 40 large plots, and the whole list is saved after every change. */
const MAX_PLOT_CHARS = 10_000_000;

/** What the list keeps of a run; null when it showed nothing, or only its error. */
export function keptScript({ files: _, ...result }: ScriptResult): KeptScript | null {
  if (result.blocks.every((b) => b.type === "error")) return null;
  let room = MAX_PLOT_CHARS;
  const blocks = result.blocks.filter((b) => b.type !== "plot" || (room -= b.image.length) >= 0);
  return { ...result, blocks, shortened: result.shortened || blocks.length < result.blocks.length };
}

/** What the list keeps of an SPSS file: SPSS itself hides the notes that it saves with every command. */
export const keptSpss = (output: SpssOutput): SpssOutput => ({ ...output, parts: output.parts.filter((p) => p.type !== "table" || !(p.hidden || p.kind === "note")) });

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

/** Every kind of result that this version can show. */
const KNOWN: string[] = [...KINDS, "published", "ask", "prediction", "checkup", "shake", "joined"];

const isCount = (x: unknown) => typeof x === "number";

const isExcluded = (x: unknown) =>
  isObject(x) &&
  isCount(x.total) &&
  Array.isArray(x.rows) &&
  x.rows.every(isCount) &&
  Array.isArray(x.answers) &&
  x.answers.every((a) => isObject(a) && isText(a.column) && isText(a.text) && isCount(a.count));

const isJoinedRecord = (x: unknown) =>
  isObject(x) && isText(x.unit) && Array.isArray(x.roles) && x.roles.length === 2 && x.roles.every(isText) && [x.units, x.leftOut, x.otherRows].every(isCount);

/** How the answers were prepared. Results saved before that existed have none. */
export const isMendRecord = (m: unknown) =>
  isObject(m) &&
  isText(m.column) &&
  (m.type === "same"
    ? isText(m.to) && [undefined, true, false].includes(m.grouped as boolean | undefined) && Array.isArray(m.texts) && m.texts.every(isText)
    : m.type === "names"
      ? Array.isArray(m.given) && m.given.every((a) => isObject(a) && isText(a.text) && isCount(a.value))
      : m.type === "numbers" && Array.isArray(m.given) && m.given.every((a) => isObject(a) && isText(a.text) && isCount(a.value)) && Array.isArray(m.none) && m.none.every(isText) && isCount(m.cells));

function isPreparationRecord(x: unknown): boolean {
  if (!isObject(x) || !Array.isArray(x.codings) || !Array.isArray(x.reversed) || !Array.isArray(x.scores)) return false;
  return (
    x.codings.every((c) => Array.isArray(c) && c.every((a) => isObject(a) && isText(a.text) && (a.value === null || isCount(a.value)))) &&
    x.reversed.every((r) => isObject(r) && isText(r.name) && isCount(r.min) && isCount(r.max)) &&
    x.scores.every((s) => isObject(s) && isText(s.name) && [s.items, s.min, s.max, s.minAnswered, s.partial, s.unscored].every(isCount) && (s.total === undefined || typeof s.total === "boolean")) &&
    (x.mended === undefined || (Array.isArray(x.mended) && x.mended.every(isMendRecord))) &&
    (x.joined === undefined || x.joined === null || isJoinedRecord(x.joined)) &&
    (x.design === undefined || (isDesign(x.design) && isObject(x.design) && [x.design.units, x.design.shared].every(isCount))) &&
    (x.chance === undefined || (isChance(x.chance) && isObject(x.chance) && Array.isArray(x.chance.here) && x.chance.here.every(isText))) &&
    (x.excluded === undefined || x.excluded === null || isExcluded(x.excluded)) &&
    (x.themes === undefined || (Array.isArray(x.themes) && x.themes.every((t) => isObject(t) && isText(t.question) && typeof t.second === "boolean" && [t.read, t.unread].every(isCount)))) &&
    (x.differences === undefined || (Array.isArray(x.differences) && x.differences.every((d) => isObject(d) && isText(d.name) && typeof d.absolute === "boolean")))
  );
}

/** The parts of a mediation or moderation model; the page cannot show such a result without them. */
const isModelRecord = (x: unknown) =>
  isObject(x) && isText(x.focal) && Array.isArray(x.mediators) && x.mediators.every(isText) && isTextOrNull(x.moderator) && typeof x.serial === "boolean" && (x.moderates === undefined || isRouteArrows(x.moderates));

/** The constructs and arrows of a PLS-SEM or CB-SEM result. */
const isStructureRecord = (x: unknown) => {
  if (!isObject(x) || !Array.isArray(x.constructs) || !Array.isArray(x.paths)) return false;
  const count = x.constructs.length;
  return (
    x.constructs.every((c) => isObject(c) && isText(c.name) && Array.isArray(c.items) && c.items.every(isText) && typeof c.formative === "boolean" && isParts(c.parts, count)) &&
    x.paths.every((p) => Array.isArray(p) && p.length === 2 && p.every((i) => Number.isInteger(i) && i >= 0 && i < count)) &&
    isModerations(x.moderations, count) &&
    isRests(x.rests, count) &&
    (x.released === undefined || (Array.isArray(x.released) && x.released.every(isText))) &&
    (x.errors === undefined || (Array.isArray(x.errors) && x.errors.every((p) => Array.isArray(p) && p.length === 2 && p.every(isText))))
  );
};
const isTheory = (x: unknown) =>
  isObject(x) && isText(x.name) && typeof x.tiedEqual === "boolean" && Array.isArray(x.claims) &&
  x.claims.every((c) => isObject(c) && isText(c.target) && [c.sign, c.place].every((v) => v === null || isCount(v)));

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

const isAxisMade = (x: unknown) => isObject(x) && isText(x.name) && [x.items, x.reversed].every((l) => Array.isArray(l) && l.every(isText));

/** A table that is put together, with the results that it was made of. */
const isJoinedTable = (x: unknown): boolean =>
  isObject(x) &&
  Array.isArray(x.sources) && x.sources.length > 1 &&
  x.sources.every((s) => isObject(s) && isText(s.id) && isTextOrNull(s.name) && isObject(s.result) && s.result.analysis !== "joined" && isResult(s.result) && (s.axes === undefined || (Array.isArray(s.axes) && s.axes.every(isAxisMade)))) &&
  isObject(x.picked) && ["lines", "under", "beside"].includes(x.picked.layout as string) && isText(x.picked.table) && [x.picked.columns, x.picked.rows].every((l) => Array.isArray(l) && l.every(isText)) &&
  [null, 2, 3].includes(x.digits as number | null) && [x.title, x.note].every(isText) &&
  (x.changed === undefined || (Array.isArray(x.changed) && x.changed.every(isText)));

const isFactor = (x: unknown) =>
  isObject(x) && [x.key, x.name].every(isText) && (x.range === null || (Array.isArray(x.range) && x.range.every(isCount))) && Array.isArray(x.groups) && x.groups.every((g) => isObject(g) && isCount(g.value) && isText(g.text));

/** Whether the page can say the result in words. Each kind reads tables and numbers of its own, so only that shows whether one is missing. */
function canBeSaid(result: DataAnalysisResult): boolean {
  try {
    buildReport(withPreparation(result), "en");
    return true;
  } catch {
    return false;
  }
}

/** A part that most kinds of results do not have. Some of them read it all the same when it is there. */
const isNoneOr = (is: (x: unknown) => boolean, x: unknown) => x === undefined || x === null || is(x);

function isResult(x: unknown): x is DataAnalysisResult {
  return (
    isObject(x) &&
    KNOWN.some((k) => k === x.analysis) &&
    ["pearson", "spearman", "kendall"].some((m) => m === x.method) &&
    [x.outcome, x.group, x.sheet].every(isTextOrNull) &&
    [x.fileName, x.fileSha256, x.rVersion, x.appVersion, x.ranAt].every(isText) &&
    [x.rowsUsed, x.rowsTotal].every((n) => typeof n === "number") &&
    typeof x.completeRows === "boolean" &&
    Array.isArray(x.tables) &&
    x.tables.every(isTable) &&
    (x.printout === undefined || (Array.isArray(x.printout) && x.printout.every(isTable))) &&
    Array.isArray(x.notes) &&
    x.notes.every((n) => isObject(n) && isText(n.code) && isLabel(n.detail)) &&
    Array.isArray(x.missingCodes) &&
    x.missingCodes.every((m) => isObject(m) && isText(m.column) && typeof m.value === "number") &&
    (x.preparation === undefined || isPreparationRecord(x.preparation)) &&
    (["mediation", "moderation", "agreement", "turning"].some((k) => k === x.analysis) ? isModelRecord(x.model) : isNoneOr(isModelRecord, x.model)) &&
    (x.matters === undefined || x.matters === null || isCount(x.matters)) &&
    (x.saidByOne === undefined || (Array.isArray(x.saidByOne) && x.saidByOne.every(isLabel))) &&
    (x.leftOut === undefined || (Array.isArray(x.leftOut) && x.leftOut.every(isCount))) &&
    (x.only === undefined || (isObject(x.only) && [x.only.column, x.only.text].every(isText) && isCount(x.only.groups))) &&
    (["pls", "sem", "fairness", "method_bias"].some((k) => k === x.analysis) ? isStructureRecord(x.structure) : isNoneOr(isStructureRecord, x.structure)) &&
    (x.analysis === "theories" ? Array.isArray(x.theories) && x.theories.length === 2 && x.theories.every(isTheory) : isNoneOr((all) => Array.isArray(all) && all.every(isTheory), x.theories)) &&
    (x.analysis === "cause_map" ? isMapRecord(x.map) : isNoneOr(isMapRecord, x.map)) &&
    (x.analysis === "ask" ? isQuestionRecord(x.question) : true) &&
    (x.analysis === "shake" ? isShakeRecord(x.shake) : true) &&
    (x.analysis === "joined" ? isJoinedTable(x.joined) : x.joined === undefined || x.joined === null) &&
    isNoneOr((all) => Array.isArray(all) && all.every(isFactor), x.factors) &&
    isNoneOr((f) => isObject(f) && isNoneOr(areTexts, f.others), x.further) &&
    (x.robust === undefined || typeof x.robust === "boolean") &&
    canBeSaid(x as unknown as DataAnalysisResult)
  );
}

const STATUSES: unknown[] = ["finished", "error", "stopped", "too_much_output", "crashed"] satisfies ScriptResult["status"][];
const areTexts = (x: unknown) => Array.isArray(x) && x.every(isText);

function isBlock(x: unknown): x is ScriptBlock {
  if (!isObject(x)) return false;
  if (x.type === "text") return isText(x.text) && isCount(x.leftOut);
  if (x.type === "table") return areTexts(x.headers) && Array.isArray(x.rows) && x.rows.every(areTexts) && isCount(x.totalRows) && isCount(x.totalColumns);
  if (x.type === "plot") return isText(x.file) && isText(x.image);
  return x.type === "error" && (x.line === null || isCount(x.line)) && isTextOrNull(x.missingLibrary) && isText(x.text);
}

const isScript = (x: unknown) =>
  isObject(x) &&
  STATUSES.includes(x.status) &&
  Array.isArray(x.blocks) &&
  x.blocks.every(isBlock) &&
  typeof x.shortened === "boolean" &&
  [x.fileName, x.sheet, x.fileSha256].every(isTextOrNull) &&
  [x.scriptSha256, x.rVersion, x.ranAt].every(isText) &&
  areTexts(x.libraries);

const SPSS_MISSING: unknown[] = ["chart", "old_table", "model", "damaged"];

function isSpssPart(x: unknown): boolean {
  if (!isObject(x)) return false;
  if (x.type === "heading") return isText(x.text);
  if (x.type === "text") return isText(x.text) && typeof x.log === "boolean";
  if (x.type === "missing") return SPSS_MISSING.includes(x.what) && isText(x.title);
  const { headers, rows, numbers, labelColumns } = x;
  return (
    x.type === "table" && isText(x.title) && isCount(labelColumns) && areTexts(headers) && areTexts(x.footnotes) &&
    Array.isArray(rows) && rows.every(areTexts) &&
    Array.isArray(numbers) && numbers.length === rows.length && numbers.every((r) => Array.isArray(r) && r.every((n) => n === null || isCount(n)))
  );
}
const isSpss = (x: unknown) => isObject(x) && isText(x.fileName) && isText(x.version) && Array.isArray(x.parts) && x.parts.every(isSpssPart);

/** Whether this version can show an entry. A file keeps the others as they came. */
export function isItem(x: unknown): x is OutputItem {
  if (!isObject(x) || !isText(x.id) || !isTextOrNull(x.title) || !isText(x.addedAt)) return false;
  if (x.kind === "script") return isTextOrNull(x.code) && isScript(x.result);
  if (x.kind === "spss") return isSpss(x.output);
  return x.kind === "text" ? isText(x.text) : x.kind === "analysis" && isTextOrNull(x.aiDraft) && (x.why === undefined || isText(x.why)) && isResult(x.result);
}

/** What made a result, with every part of the request that a repeat reads. */
function wholeMade(raw: unknown): Made | null {
  const made = readMade(raw);
  return made && isWhole(made.request) ? made : null;
}

const withPreparation = (result: DataAnalysisResult): DataAnalysisResult => ({ ...result, preparation: result.preparation ?? { codings: [], reversed: [], scores: [] } });

/** A writer that cannot be read is no writer, and the draft stays. */
const writerOf = ({ draftBy }: { draftBy?: unknown }) => (draftBy === undefined ? {} : { draftBy: readWriter(draftBy) });

/** Earlier results are an extra: one that cannot be read is left out, and the entry stays. */
const readEarlier = (raw: unknown): EarlierResult[] =>
  (Array.isArray(raw) ? raw : [])
    .filter((e): e is EarlierResult => isObject(e) && isText(e.replacedAt) && isTextOrNull(e.aiDraft) && isResult(e.result) && (e.names === undefined || (isObject(e.names) && Object.values(e.names).every(isText))))
    .map((e) => ({ ...e, result: withPreparation(e.result), made: wholeMade(e.made), ...writerOf(e) }));

type SavedList = Pick<OutputsDraft, "items" | "savedAt" | "work" | "workId" | "shelf" | "chapter" | "viva" | "papers" | "comments" | "prior" | "words" | "plans" | "screens" | "reported" | "unread">;
/** Whether something that a file said is gone from what was read of it, or says something else now. What this version adds is no loss. */
function saysLess(old: unknown, now: unknown): boolean {
  if (old === null || old === undefined || old === "") return false;
  if (Array.isArray(old)) return old.length > 0 && !(Array.isArray(now) && now.length === old.length && old.every((x, i) => !saysLess(x, now[i])));
  if (!isObject(old)) return !Object.is(old, now);
  return Object.entries(old).some(([key, x]) => saysLess(x, isObject(now) ? now[key] : undefined));
}

/** The list in a file or in the automatic saving; null when it is neither. One entry that cannot be shown leaves the others as they are. */
export function readOutputs(raw: unknown): SavedList | null {
  if (!isObject(raw) || !Array.isArray(raw.items)) return null;
  const known = raw.items.filter(isItem);
  const kept: unknown[] = Array.isArray(raw.screens) ? raw.screens : [];
  const later = kept.filter((s) => !isScreen(s));
  const said = unreadReported(raw.reported);
  const held: Unread = { items: raw.items.filter((i) => !isItem(i)), ...(later.length > 0 && { screens: later }), ...(Object.keys(said).length > 0 && { reported: said }), parts: Object.fromEntries(Object.entries(raw).filter(([part, x]) => !PARTS.includes(part) || (part === "screens" && !Array.isArray(x)))) };
  const ids = new Set<string>();
  // Two entries with one name would move and disappear together.
  const items = known.map((i) => (ids.has(i.id) ? { ...i, id: crypto.randomUUID() } : (ids.add(i.id), i))).map((i) =>
    i.kind === "analysis" ? { ...i, made: wholeMade(i.made), result: withPreparation(i.result), ...writerOf(i), ...(i.earlier !== undefined && { earlier: readEarlier(i.earlier) }) } : i,
  );
  const work = readSession(raw.work);
  const saved = readShelf(raw.data ?? raw.shelf, work);
  // In a file the open entry says the same as `work`. An older version changed only `work`, perhaps to another file.
  const shelf = raw.data && work ? withOpen(saved, work, entryFor(saved, work)) : saved;
  const workId = typeof raw.workId === "string" ? raw.workId : work && shelf.open;
  const read = { work, chapter: readChapter(raw.chapter), viva: readViva(raw.viva), papers: readPapers(raw.papers), comments: readDesk(raw.comments), prior: readBoard(raw.prior), words: readWords(raw.words), plans: readPlans(raw.plans) };
  const listed = raw.data ?? raw.shelf;
  const less = (Object.keys(read) as (keyof typeof read)[]).filter((part) => saysLess(raw[part], read[part]));
  const before = isObject(raw.damaged) ? raw.damaged : {};
  const unread: Unread = {
    ...held,
    ...joinDamaged(
      Object.fromEntries(DAMAGED_PARTS.flatMap((part) => (Array.isArray(before[part]) ? [[part, before[part]]] : []))),
      Object.fromEntries(less.map((part) => [part, [raw[part]]])),
      { results: known.filter((i, n) => i.kind === "analysis" && saysLess({ made: i.made, earlier: i.earlier }, items[n])), data: isObject(listed) && saysLess(listed.all, saved.all) ? [listed] : [] },
    ),
  };
  return { items, savedAt: typeof raw.savedAt === "string" ? raw.savedAt : null, ...read, workId, shelf, screens: joinScreens([], kept.filter(isScreen)), reported: readReported(raw.reported), unread };
}

/** Whether a list holds an entry or an analysis that only a later version knows. */
export function isFromNewerVersion(raw: unknown): boolean {
  if (!isObject(raw) || !Array.isArray(raw.items)) return false;
  // Data with a kind of analysis that is not known would be lost with the next saving.
  const entries = [raw.data, raw.shelf].flatMap((list) => (isObject(list) && Array.isArray(list.all) ? list.all : []));
  const waits = (e: unknown) => isObject(e) && isObject(e.work) && isObject(e.work.choices) && isText(e.work.choices.kind) && !KINDS.some((k) => k === (e.work as { choices: { kind: string } }).choices.kind);
  if ([{ work: raw.work }, ...entries].some(waits)) return true;
  return raw.items.some((x) => {
    if (!isObject(x) || !isText(x.kind)) return false;
    if (x.kind !== "analysis") return !["text", "script", "spss"].includes(x.kind);
    return isObject(x.result) && isText(x.result.analysis) && !KNOWN.includes(x.result.analysis);
  });
}

/** The person's own method behind the result of a script; null when there is none. */
export const usedOf = (item: ScriptItem): UsedScreen | null => readUsed(item.screen);

type OpenData = Pick<DatasetSummary, "fileName" | "sheet" | "sha256" | "contents"> | null;
/** Whether the open file is the one the result came from, but with other contents. */
export const isOutOfDate = (result: Pick<KeptScript, "fileName" | "sheet" | "fileSha256">, data: OpenData) =>
  data !== null && result.fileName === data.fileName && result.sheet === data.sheet && result.fileSha256 !== data.sha256;

type Entry = Pick<AnalysisItem, "result" | "earlier"> & Partial<Pick<AnalysisItem, "made">>;
/** The same for an entry of the list. Its own file on the disk decides, when the app can see it. Otherwise the open file does, unless the entry was repeated on newer answers since. */
export const isItemOutOfDate = (item: Entry, data: OpenData, files: FilesNow = NO_FILES) => {
  const now = item.made && files(item.made.work);
  if (now) return !sameContents(contentsOf(item), now);
  return data !== null && isOutOfDate(item.result, data) && !sameContents(contentsOf(item), data) && !item.earlier?.some((e) => e.result.fileSha256 === data.sha256);
};

/** What a result is about, whatever its numbers are. Two results with the same text answer the same question in the same way. */
export const questionOf = (r: DataAnalysisResult) =>
  JSON.stringify([
    r.analysis, r.method, r.outcome, r.group, r.robust === true, r.completeRows, r.model ?? null, r.structure ?? null, r.theories ?? [], r.question ?? null,
    Object.keys(r.details ?? {}).length > 0 ? r.details : null, r.factoring ? [r.factoring.count, r.factoring.rule ?? null, r.factoring.extraction, r.factoring.rotation] : null,
    r.map ? [r.map.nodes.map((n) => [n.name, n.hidden]), r.map.arrows, r.map.focal, r.map.outcome, r.map.held] : null,
    // Results of older versions have no dots.
    r.tables.filter((t) => t.id !== "group_dots").map((t) => [t.id, t.subject?.names ?? null, t.columns.map((c) => c.key), t.rows.map((row) => row.label.names)]),
  ]);

/** What a result is about: the analysis and its columns, without the options that only say how it was calculated. */
const aboutOf = ({ result: r, made }: Ran, columns = true): string => {
  if (!made) return JSON.stringify([r.analysis, r.outcome, r.group, r.tables.filter((t) => t.id !== "group_dots").map((t) => t.subject?.names ?? null)]);
  const { request, work } = made;
  // An axis that was made again can have the key of one that is gone.
  const axes = work.preparation?.axes ?? [];
  const behind = (key: string, depth = 0): unknown => (depth < 3 && axes.find((a) => a.key === key)?.items.map((item) => behind(item, depth + 1))) || key;
  const asked = [columns && request.variables, ...(["outcome", "group", "second", "event", "model", "structure", "theories", "map", "rating", "more"] as const).map((k) => request[k] ?? null), request.further.others];
  const known = JSON.stringify(asked);
  return JSON.stringify([r.analysis, asked, axes.filter((a) => known.includes(`"${a.key}"`)).map((a) => [a.key, behind(a.key)])], inOrder);
};

type Ran = Pick<AnalysisItem, "result" | "made">;
/** Whether two results are about the same columns in the same analysis, whatever choices they were calculated with. */
export const isOneQuestion = (a: Ran, b: Ran): boolean => aboutOf(a) === aboutOf(b) || questionOf(a.result) === questionOf(b.result);
/** Whether nothing is lost when the new result stands where the old one stood: only an option changed, and the entry keeps the numbers from before, or a table of separate columns got more of them. */
export function takesPlaceOf(next: Ran, old: Ran): boolean {
  if (aboutOf(next) === aboutOf(old)) return true;
  if (!next.made || !old.made || aboutOf(next, false) !== aboutOf(old, false)) return false;
  // With complete rows only, one more column can take people away from the numbers that were there.
  const separate = next.result.analysis === "descriptives" || (next.result.analysis === "correlation" && !next.made.request.completeRows);
  const { variables } = next.made.request;
  return separate && old.made.request.variables.every((v) => variables.includes(v));
}

/** A result without the time and the programs of its run, and without what only newer ones say about their names. */
export const withoutRun = ({ saidByOne: _, ...result }: DataAnalysisResult): DataAnalysisResult => ({ ...result, ranAt: "", appVersion: "", engine: 0 });
/** The entry that holds the result of the page. The list keeps the first of two runs that gave the same, so the time of the page can be a later one. Then `liveId` tells apart entries that differ only in what was asked. */
export function entryOf(items: OutputItem[], result: DataAnalysisResult | null, liveId: string | null): AnalysisItem | null {
  if (!result) return null;
  const same = items.filter((i): i is AnalysisItem => i.kind === "analysis" && i.result.analysis === result.analysis);
  const now = same.find((i) => i.result.ranAt === result.ranAt);
  if (now) return now;
  const said = (r: DataAnalysisResult) => JSON.stringify(withoutRun(r), inOrder);
  const alike = same.filter((i) => said(i.result) === said(result));
  return alike.find((i) => i.id === liveId) ?? alike[0] ?? null;
}
