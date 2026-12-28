import type { CommandForm, RCommand } from "../types/commands";
import type { DataColumn } from "../types/dataAnalysis";
import type { RLibrary, ScriptResult } from "../types/scripts";
import { inOrder, isObject } from "./analysisChoices";
import { buildScript, commandId, fieldCode, isNumber, plainNumber, rText, type FieldMode, type FieldValue, type FormValues, type ShowChoices } from "./commandForm";

/** What a person writes down about a command that the app does not know: where it comes from, where it ends, and one case whose answer is known. */
export interface OwnMethod {
  does: string;
  reference: string;
  limits: string;
  test: TestCase | null;
}

export interface TestCase {
  /** The small table of the source, as it was typed or pasted. */
  table: string;
  /** How the screen is filled for that table. Every choice that is not here is the one of the screen. */
  values: FormValues;
  /** What the source prints, and where that number stands in the result of R. */
  expected: { place: string; says: string }[];
  ran: TestRun | null;
}

export interface TestRun {
  at: string;
  versions: Versions;
  /** The choices that it ran with. Another choice on the screen is not covered by it. */
  settings: Settings;
  /** Every number of the result with its place. Empty when R stopped at an error. */
  numbers: [place: string, value: string][];
  error?: string;
}
/** The version of the library of the command, and of R. */
export interface Versions {
  library: string;
  r: string;
}
export type Settings = Record<string, string>;

/** A command's screen with what the person chose in it. It holds column names, and no data of the study. */
export interface CommandScreen {
  command: RCommand;
  forms: CommandForm[];
  formId: CommandForm["id"];
  values: FormValues;
  show: ShowChoices;
  own?: OwnMethod;
  /** The name that it was saved under. */
  title?: string;
}
export interface SavedScreen extends CommandScreen {
  title: string;
}

/** The method behind a result, as it was when the result was calculated. */
export interface UsedScreen {
  title: string;
  command: string;
  settings: Settings;
  own: OwnMethod;
}

export const NO_METHOD: OwnMethod = { does: "", reference: "", limits: "", test: null };
export const NO_CASE: TestCase = { table: "", values: {}, expected: [], ran: null };
export const isDescribed = (own: OwnMethod | undefined): own is OwnMethod => own !== undefined && ([own.does, own.reference, own.limits].some((x) => x.trim() !== "") || own.test !== null);

const formOf = ({ forms, formId }: CommandScreen) => forms.find((f) => f.id === formId)!;

// The table of a source ------------------------------------------------------------------------------------------------

export interface TypedTable {
  columns: DataColumn[];
  /** One list for each column: numbers, or texts. An empty cell is null. */
  cells: (number | string | null)[][];
  rows: number;
}
export type TableProblem = "empty" | "uneven" | "names" | "large";
const MOST_ROWS = 500;
const MOST_COLUMNS = 40;
const MOST_LETTERS = 40_000;

const cellsOf = (line: string, mark: string) => line.split(mark).map((c) => c.trim().replace(/^"(.*)"$/, "$1").replace(/""/g, '"'));
const DECIMAL_COMMA = /^[+-]?\d+,\d+$/;

/** Reads a table that was pasted from a book, a page or Excel. The first line has the names of the columns. */
export function readTable(text: string): TypedTable | TableProblem {
  if (text.length > MOST_LETTERS) return "large";
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return "empty";
  const mark = ["\t", ";", ","].find((m) => lines[0].includes(m)) ?? "\t";
  const [names, ...rows] = lines.map((l) => cellsOf(l, mark));
  if (rows.length > MOST_ROWS || names.length > MOST_COLUMNS) return "large";
  if (names.some((n) => !n) || new Set(names).size < names.length) return "names";
  if (rows.some((r) => r.length !== names.length)) return "uneven";
  const cells = names.map((_, i) => {
    const all = rows.map((r) => (r[i] === "" || r[i] === "NA" ? null : r[i]));
    const plain = all.map((c) => c && plainNumber(mark !== "," && DECIMAL_COMMA.test(c) ? c.replace(",", ".") : c));
    return plain.every((c) => c === null || isNumber(c)) ? plain.map((c) => (c === null ? null : Number(c))) : all;
  });
  const columns = names.map((name, i): DataColumn => {
    const given = cells[i].filter((c) => c !== null);
    const distinct = new Set(given).size;
    const kind = given.every((c) => typeof c === "number") ? "numeric" : "text";
    const categorical = distinct <= 10 && given.every((c) => typeof c !== "number" || Number.isInteger(c));
    return { key: `T${i + 1}`, name, description: null, kind, valid: given.length, missing: rows.length - given.length, distinct, strayText: [], categorical, labelled: false, suspectCodes: [], answers: [], origin: null };
  });
  return { columns, cells, rows: rows.length };
}

const tableInR = ({ columns, cells }: TypedTable) => [
  "data <- list(",
  cells.map((c) => `  c(${c.map((x) => (x === null ? "NA" : typeof x === "number" ? String(x) : rText(x))).join(", ")})`).join(",\n"),
  ")",
  `data <- as.data.frame(data, col.names = c(${columns.map((c) => rText(c.name)).join(", ")}), check.names = FALSE, stringsAsFactors = FALSE)`,
];

// The test case --------------------------------------------------------------------------------------------------------

/** The ways to fill an option that take something from the table. */
const FROM_TABLE: ReadonlySet<FieldMode> = new Set<FieldMode>(["data", "columns", "column", "column_name", "formula"]);
export const takesTable = (mode: FieldMode) => FROM_TABLE.has(mode);

/** The screen as it is filled for the test case: the columns of its own table, and every other choice as on the screen. */
export function caseValues({ values, own }: Pick<CommandScreen, "values" | "own">): FormValues {
  const of = own?.test?.values ?? {};
  const empty = ({ mode }: FieldValue): FieldValue => (mode === "data" ? { mode, all: true } : { mode });
  return Object.fromEntries([...new Set([...Object.keys(values), ...Object.keys(of)])].map((name) => [name, of[name] ?? (takesTable(values[name].mode) ? empty(values[name]) : values[name])]));
}

/** What a person chose beside the columns, as R code. An option that is left as usual is not in it. */
export function settingsOf(form: CommandForm, values: FormValues): Settings {
  const said = form.options.flatMap((option) => {
    const value = values[option.name];
    const code = fieldCode(value, option);
    return code === null ? [] : [[option.name, takesTable(value.mode) ? `${value.mode}${value.together ? " *" : ""}` : code]];
  });
  return Object.fromEntries([...(form.id === "only" ? [] : [["", form.id]]), ...said]);
}

/** Gives every number of a result a place, such as "p.value" or "summary / coefficients / age / Estimate". */
const NUMBERS_IN_R = String.raw`# Every number of the result, with its place in it
numbers_in <- function(x, at = character(0)) {
  if (is.null(x) || length(at) > 5L) return(NULL)
  called <- function(n, size) {
    n <- if (is.null(n)) rep("", size) else as.character(n)
    ifelse(is.na(n) | trimws(n) == "", as.character(seq_len(size)), trimws(n))
  }
  if (is.data.frame(x) || is.matrix(x)) {
    rows <- if (is.data.frame(x) && is.character(x[["term"]])) x[["term"]] else rownames(x)
    heads <- called(colnames(x), ncol(x))
    return(do.call(rbind, lapply(seq_len(ncol(x)), function(i) {
      column <- if (is.data.frame(x)) x[[i]] else x[, i]
      if (!is.numeric(column) || length(column) > 50L) return(NULL)
      numbers_in(if (length(column) > 1L) stats::setNames(as.vector(column), called(rows, length(column))) else as.vector(column), c(at, heads[[i]]))
    })))
  }
  if (is.numeric(x)) {
    if (length(x) == 0L || length(x) > 50L) return(NULL)
    own <- if (length(x) > 1L || !is.null(names(x))) called(names(x), length(x)) else if (length(at) == 0L) "result"
    return(data.frame(place = vapply(seq_along(x), function(i) paste(c(at, own[i]), collapse = " / "), ""), value = as.vector(unclass(x))))
  }
  if (!is.list(x)) return(NULL)
  x <- unclass(x)
  heads <- called(names(x), length(x))
  skip <- c("residuals", "fitted.values", "effects", "qr", "model", "data", "call", "terms", "linear.predictors", "weights", "prior.weights", "x", "y")
  do.call(rbind, lapply(which(!heads %in% skip), function(i) numbers_in(x[[i]], c(at, heads[[i]]))))
}
quiet <- function(x) tryCatch(suppressWarnings(suppressMessages(x)), error = function(e) NULL)
more <- NULL
if (isS4(result) || is.object(result) && !is.null(getS3method("summary", class(result)[1], optional = TRUE))) invisible(utils::capture.output(more <- quiet(summary(result))))
found <- rbind(numbers_in(result), numbers_in(more, "summary"), if (isS4(result)) numbers_in(quiet(as.data.frame(broom::tidy(result))), "table"))
found <- utils::head(found[!is.na(found$value), ], 200L)
data.frame(place = make.unique(as.character(found$place), sep = " #"), value = trimws(formatC(found$value, digits = 15, format = "g")))`;

/** The script of the test case: its table, the command as the screen makes it, and every number that came out. null while something is still empty. */
export function caseScript(screen: CommandScreen): string | null {
  const table = readTable(screen.own?.test?.table ?? "");
  if (typeof table === "string") return null;
  const id = commandId(screen.command);
  const script = buildScript(screen.command, formOf(screen), caseValues(screen), { table: false, result: true, summary: false, plot: false }, `The screen of ${id}`);
  return script && ["# A test case with a known answer", ...tableInR(table), script.trimEnd(), "", NUMBERS_IN_R, ""].join("\n");
}

const SHIPS_WITH_R: ReadonlySet<string> = new Set(["base", "compiler", "datasets", "graphics", "grDevices", "grid", "methods", "parallel", "splines", "stats", "stats4", "tcltk", "tools", "utils"]);

/** The versions behind a result. A library that comes with R has the version of R. */
export function versionsIn(command: string, { rVersion, libraries }: Pick<ScriptResult, "rVersion" | "libraries">): Versions {
  const library = command.split("::")[0];
  return { library: libraries.find((l) => l.startsWith(`${library} `))?.slice(library.length + 1) ?? (SHIPS_WITH_R.has(library) ? rVersion : ""), r: rVersion };
}
/** The versions that this computer has now; null when that is not known. */
export function versionsHere({ library }: RCommand, libraries: RLibrary[] | null): Versions | null {
  const of = (name: string) => libraries?.find((l) => l.name === name)?.version;
  const r = of("base");
  return r === undefined ? null : { library: of(library) ?? "", r };
}

/** The list of all numbers at the end of a test case; null when it did not get that far. */
export function numbersOf({ status, blocks }: Pick<ScriptResult, "status" | "blocks">): TestRun["numbers"] | null {
  const last = blocks.at(-1);
  return status === "finished" && last?.type === "table" && last.headers[1] === "place" && last.headers[2] === "value" ? last.rows.map((r) => [r[1], r[2]]) : null;
}

/** What the run of a test case left behind; null when the person stopped it, which says nothing. */
export function runOf(screen: CommandScreen, result: ScriptResult): TestRun | null {
  if (result.status === "stopped") return null;
  const numbers = numbersOf(result);
  const wrong = result.blocks.find((b) => b.type === "error");
  return {
    at: result.ranAt,
    versions: versionsIn(commandId(screen.command), result),
    settings: settingsOf(formOf(screen), caseValues(screen)),
    numbers: numbers ?? [],
    ...(!numbers && { error: (wrong?.type === "error" ? wrong.text || (wrong.missingLibrary ?? "") : "").trim().slice(0, 500) }),
  };
}

const SAID = /^([<>]?)([+-]?(?:\d+\.?(\d*)|\.(\d+))(?:e([+-]?\d+))?)$/i;
/** Whether a text is a number as a source prints it, such as 3.83, .05 or < .001. */
export const isPrinted = (says: string) => SAID.test(plainNumber(says));
/** Whether R's number is the printed one when it is rounded to as many decimals. */
export function agrees(says: string, got: string): boolean {
  const parts = SAID.exec(plainNumber(says));
  const value = Number(got);
  if (!parts || got.trim() === "" || Number.isNaN(value)) return false;
  const printed = Number(parts[2]);
  if (parts[1]) return parts[1] === "<" ? value < printed : value > printed;
  const half = 0.5 * 10 ** (Number(parts[5] ?? 0) - (parts[3] ?? parts[4] ?? "").length);
  return Math.abs(value - printed) <= half + 1e-9 * Math.max(half, Math.abs(printed));
}

export interface CaseStanding {
  /** none: no case, or no number from the source. waits: it never ran. */
  state: "none" | "waits" | "agrees" | "differs";
  /** `got` is null when R gave no number at that place. */
  numbers: { place: string; says: string; got: string | null; fits: boolean }[];
  /** What R said when it stopped. */
  error: string | null;
  /** Choices that are other ones now. "" stands for how the data are arranged. */
  settings: string[];
  /** The versions then and now, when they are not the same. */
  versions: { was: Versions; now: Versions } | null;
}

/** What a test case says about a screen or a result, worked out each time and never saved. */
export function standingOfCase(own: OwnMethod, now: { settings: Settings; versions: Versions | null }): CaseStanding {
  const asked = (own.test?.expected ?? []).filter((e) => e.place && isPrinted(e.says));
  const ran = own.test?.ran ?? null;
  const nothing = { numbers: [], error: null, settings: [], versions: null };
  if (!ran) return { ...nothing, state: own.test && readTable(own.test.table) instanceof Object ? "waits" : "none" };
  const settings = [...new Set([...Object.keys(ran.settings), ...Object.keys(now.settings)])].filter((name) => ran.settings[name] !== now.settings[name]);
  const versions = now.versions && (now.versions.library !== ran.versions.library || now.versions.r !== ran.versions.r) ? { was: ran.versions, now: now.versions } : null;
  if (ran.error !== undefined) return { state: "differs", numbers: [], error: ran.error, settings, versions };
  if (asked.length === 0) return { ...nothing, state: "none" };
  const numbers = asked.map(({ place, says }) => {
    const got = ran.numbers.find(([p]) => p === place)?.[1] ?? null;
    return { place, says, got, fits: got !== null && agrees(says, got) };
  });
  return { state: numbers.every((n) => n.fits) ? "agrees" : "differs", numbers, error: null, settings, versions };
}

export function screenStanding(screen: CommandScreen, libraries: RLibrary[] | null) {
  const { values, command, own } = screen;
  const form = formOf(screen);
  // Columns that are not chosen yet are no other choice.
  const open = form.options.filter((o) => values[o.name] && takesTable(values[o.name].mode) && fieldCode(values[o.name], o) === null).map((o) => o.name);
  const then = Object.entries(own?.test?.ran?.settings ?? {}).filter(([name]) => open.includes(name));
  return standingOfCase(own ?? NO_METHOD, { settings: { ...settingsOf(form, values), ...Object.fromEntries(then) }, versions: versionsHere(command, libraries) });
}
export const resultStanding = ({ own, settings, command }: UsedScreen, result: Pick<ScriptResult, "rVersion" | "libraries">) => standingOfCase(own, { settings, versions: versionsIn(command, result) });

/** What a result keeps of the screen that made it; null when nobody wrote anything about the method. */
export const usedScreen = (screen: CommandScreen, name: string): UsedScreen | null =>
  isDescribed(screen.own) ? { title: screen.title ?? name, command: commandId(screen.command), settings: settingsOf(formOf(screen), screen.values), own: screen.own } : null;

/** Whether two screens would run the same code, also in their test cases. What was written about them does not run. */
export function runsTheSame(a: CommandScreen, b: CommandScreen): boolean {
  const runs = ({ command, forms, formId, values, show, own }: CommandScreen) => JSON.stringify([commandId(command), forms, formId, values, show, own?.test?.table ?? "", own?.test?.values ?? {}], inOrder);
  return runs(a) === runs(b);
}

// Reading what was saved -----------------------------------------------------------------------------------------------

const isText = (x: unknown): x is string => typeof x === "string";
const isPairs = (x: unknown): x is Record<string, string> => isObject(x) && Object.values(x).every(isText);
const areValues = (x: unknown): x is FormValues =>
  isObject(x) &&
  Object.values(x).every(
    (v) =>
      isObject(v) && isText(v.mode) &&
      [v.text, v.outcome].every((t) => t === undefined || isText(t)) &&
      (v.columns === undefined || (Array.isArray(v.columns) && v.columns.every(isText))) &&
      (v.terms === undefined || (Array.isArray(v.terms) && v.terms.every((t) => isObject(t) && isText(t.column)))),
  );
const isForm = (x: unknown): x is CommandForm =>
  isObject(x) && isText(x.id) && Array.isArray(x.options) &&
  x.options.every((o) => isObject(o) && [o.name, o.kind, o.usual, o.about].every(isText) && Array.isArray(o.choices) && o.choices.every(isText));

const isRun = (x: unknown): x is TestRun =>
  isObject(x) && isText(x.at) && isObject(x.versions) && isText(x.versions.library) && isText(x.versions.r) && isPairs(x.settings) &&
  Array.isArray(x.numbers) && x.numbers.every((n) => Array.isArray(n) && n.length === 2 && n.every(isText)) && (x.error === undefined || isText(x.error));
const isCase = (x: unknown): x is TestCase =>
  isObject(x) && isText(x.table) && areValues(x.values) && Array.isArray(x.expected) && x.expected.every((e) => isObject(e) && isText(e.place) && isText(e.says)) && (x.ran === null || isRun(x.ran));
const isMethod = (x: unknown): x is OwnMethod => isObject(x) && [x.does, x.reference, x.limits].every(isText) && (x.test === null || isCase(x.test));

/** The same names as in the engine: letters, digits and points. */
const LIBRARY = /^[A-Za-z][A-Za-z0-9.]*[A-Za-z0-9]$/;
export const isScreen = (x: unknown): x is SavedScreen =>
  isObject(x) && isText(x.title) && x.title !== "" &&
  isObject(x.command) && isText(x.command.library) && LIBRARY.test(x.command.library) && isText(x.command.name) && x.command.name !== "" && isText(x.command.title) &&
  Array.isArray(x.forms) && x.forms.every(isForm) && x.forms.some((f) => f.id === x.formId) &&
  areValues(x.values) && isObject(x.show) && (x.own === undefined || isMethod(x.own));

/** The method that a result names; null when there is none, or none that this version can read. */
export const readUsed = (x: unknown): UsedScreen | null => (isObject(x) && isText(x.title) && isText(x.command) && isPairs(x.settings) && isMethod(x.own) ? (x as unknown as UsedScreen) : null);
