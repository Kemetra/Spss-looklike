import type { CommandForm, CommandOption, RCommand } from "../types/commands";
import type { DataColumn } from "../types/dataAnalysis";
import { mayBeCodes } from "./codedNumbers";

/** How the person fills one option. */
export const FIELD_MODES = ["column", "columns", "column_name", "formula", "data", "choice", "yes_no", "number", "text", "code"] as const;
export type FieldMode = (typeof FIELD_MODES)[number];

export interface FormulaTerm {
  column: string;
  /** Its numbers are names of groups, not amounts. */
  groups: boolean;
}

/** One filled option. Columns go by their name, so a saved screen works on the next file with the same questions. */
export interface FieldValue {
  mode: FieldMode;
  /** Text, number, choice, yes/no ("TRUE" or "FALSE") or R code. */
  text?: string;
  /** For `data`: whether the whole file is handed over. */
  all?: boolean;
  columns?: string[];
  groups?: boolean;
  outcome?: string;
  /** The result is a group rather than an amount, as in logistic regression. */
  outcomeGroups?: boolean;
  terms?: FormulaTerm[];
  /** Whether the effect of each column may depend on the others. */
  together?: boolean;
}

export type FormValues = Record<string, FieldValue>;

export interface ShowChoices {
  /** A tidy table of the numbers, made by the broom library for the kinds of result it knows. */
  table: boolean;
  result: boolean;
  summary: boolean;
  plot: boolean;
}

/** What the app knows about a common command beyond its help page. */
export interface CommandHint {
  modes?: Record<string, FieldMode>;
  /** Numbers in the columns that explain are group codes unless the person says otherwise. */
  groups?: boolean;
  /** The words an option accepts, where R's help does not list them. */
  choices?: Record<string, string[]>;
  /** Options worth showing without opening "more options". */
  first?: string[];
}

export const HINTS: Record<string, CommandHint> = {
  "stats::t.test": { groups: true, first: ["paired", "alternative", "mu"] },
  "stats::wilcox.test": { groups: true, first: ["paired", "alternative"] },
  "stats::kruskal.test": { modes: { x: "column", g: "column" }, groups: true },
  "stats::aov": { groups: true },
  "stats::oneway.test": { groups: true, first: ["var.equal"] },
  "stats::bartlett.test": { modes: { x: "column", g: "column" }, groups: true },
  "stats::fligner.test": { modes: { x: "column", g: "column" }, groups: true },
  "stats::chisq.test": { modes: { x: "column", y: "column" }, first: ["y", "correct"] },
  "stats::fisher.test": { modes: { x: "column", y: "column" }, first: ["y"] },
  "stats::cor.test": { modes: { x: "column", y: "column" }, first: ["method"] },
  "stats::cor": { modes: { x: "columns", y: "columns" }, first: ["method", "use"] },
  "stats::glm": { modes: { family: "choice" }, choices: { family: ["gaussian", "binomial", "poisson"] }, first: ["family"] },
  "base::table": { modes: { "...": "columns" } },
  "psych::describeBy": { modes: { x: "columns", group: "column" }, first: ["group"] },
  "psych::fa": { modes: { r: "columns" }, first: ["nfactors", "rotate", "fm"] },
  "psych::principal": { modes: { r: "columns" }, first: ["nfactors", "rotate"] },
  "psych::omega": { modes: { m: "columns" }, first: ["nfactors"] },
  "psych::KMO": { modes: { r: "columns" } },
  "psych::fa.parallel": { modes: { x: "columns" } },
  "car::leveneTest": { modes: { y: "column", group: "column" }, groups: true },
  "lavaan::cfa": { modes: { model: "text", data: "data" }, first: ["model", "data"] },
  "lavaan::sem": { modes: { model: "text", data: "data" }, first: ["model", "data"] },
};

export const commandId = (c: Pick<RCommand, "library" | "name">) => `${c.library}::${c.name}`;

/** Options that nearly every model accepts and few people need. */
const RARE = new Set(["subset", "weights", "na.action", "offset", "contrasts", "etastart", "mustart"]);

/** The likely way to fill an option. It is a guess from R's own help, so the person can change it. */
export function guessMode(option: CommandOption, form: CommandForm, hint: CommandHint = {}): FieldMode {
  const takesFormula = form.id === "formula" || form.options.some((o) => o.name === "formula" || o.name === "model");
  if (form.id === "formula" && option.name === form.options[0]?.name) return "formula";
  const known = hint.modes?.[option.name];
  if (known) return known;
  const { name, kind, about } = option;
  if (kind === "yes_no" || kind === "number" || kind === "choice" || kind === "code") return kind;
  if (kind === "text") return option.choices.length > 1 ? "choice" : "text";
  if (name === "...") return form.options[0]?.name === "..." ? "columns" : "code";
  if (name === "subset" || name === "na.action" || name === "contrasts") return "code";
  if (name === "formula" || /\bformula (object|of the form|describing)|^an? (\S+ )?formula\b/i.test(about)) return "formula";
  const table = /data[ .-]?frame|matrix|tibble/i.test(about);
  if (/variable name|names? of (the|a|an) (\S+ )?(variable|column)/i.test(about) && !/^(a|an|the)? ?(numeric )?(data|matrix)/i.test(about)) return "column_name";
  if (/^\.?(data|df|dataset|newdata)$/.test(name)) return takesFormula ? "data" : "columns";
  if (/covariance matrix|weight matrix|\blist\b/i.test(about) && !/data[ .-]?frame/i.test(about)) return "code";
  if (table) return "columns";
  if (/\b(vector|factor|variable|grouping|sample)\b/i.test(about) && !/character (vector|string)/i.test(about)) return "column";
  if (/^(a )?(logical|if true|should )/i.test(about)) return "yes_no";
  if (/^(an? |the )?(number|integer|numeric)\b/i.test(about)) return "number";
  if (/character|string|text/i.test(about)) return "text";
  return "code";
}

/** The options that make the analysis, before those that adjust it. */
export function mainOptions(form: CommandForm, hint: CommandHint = {}): CommandOption[] {
  return form.options.filter((o, i) => {
    if (hint.first?.includes(o.name)) return true;
    if (RARE.has(o.name) || (o.name === "..." && i > 0)) return false;
    return i === 0 || o.kind === "none" || guessMode(o, form, hint) === "data";
  });
}

export function startingValues(form: CommandForm, hint: CommandHint = {}): FormValues {
  return Object.fromEntries(
    form.options.map((o) => {
      const mode = guessMode(o, form, hint);
      return [o.name, mode === "data" ? { mode, all: true } : { mode }];
    }),
  );
}

export const startingShow = (command: RCommand, hasBroom: boolean): ShowChoices => ({
  table: hasBroom && command.library !== "graphics",
  // These commands draw, and return numbers that nobody asked for.
  result: command.library !== "graphics",
  summary: command.library !== "graphics",
  plot: false,
});

const PLAIN = /^((([A-Za-z]|[.][._A-Za-z])[._A-Za-z0-9]*)|[.])$/;
const RESERVED = new Set(["if", "else", "repeat", "while", "function", "for", "next", "break", "in", "TRUE", "FALSE", "NULL", "Inf", "NaN", "NA", "NA_integer_", "NA_real_", "NA_character_"]);

/** A name as R code. */
export const rName = (name: string) => (PLAIN.test(name) && !RESERVED.has(name) ? name : `\`${name.replace(/[\\`]/g, "\\$&")}\``);
/** A text as R code. */
export const rText = (text: string) =>
  `"${text.replace(/[\\"]/g, "\\$&").replace(/\r?\n/g, "\\n").replace(/\t/g, "\\t").replace(/\r/g, "\\r")}"`;

const asGroups = (code: string, groups?: boolean) => (groups ? `factor(${code})` : code);

/** Whether to start with "these are group codes": never for the numbers being measured. */
export const startAsGroups = (column: DataColumn | undefined, hint: CommandHint = {}, option?: string) =>
  Boolean(hint.groups && mayBeGroups(column) && (option === undefined || /^(g|by|groups?|blocks)$/.test(option)));

/** The R code for one option, or null when it is left as usual. */
export function fieldCode(value: FieldValue | undefined, option: CommandOption): string | null {
  if (!value) return null;
  const text = value.text?.trim() ?? "";
  const columns = value.columns ?? [];
  switch (value.mode) {
    case "data":
      return value.all ? "data" : null;
    case "columns":
      if (columns.length === 0) return null;
      if (option.name === "...") return columns.map((c) => asGroups(`data$${rName(c)}`, value.groups)).join(", ");
      // Some commands take a matrix and refuse a table; their help then names only the matrix.
      return /matrix/i.test(option.about) && !/data[ .-]?frame/i.test(option.about)
        ? `as.matrix(data[c(${columns.map(rText).join(", ")})])`
        : `data[c(${columns.map(rText).join(", ")})]`;
    case "column":
      return columns[0] ? asGroups(`data$${rName(columns[0])}`, value.groups) : null;
    case "column_name":
      return columns[0] ? rText(columns[0]) : null;
    case "formula": {
      const terms = (value.terms ?? []).map((x) => asGroups(rName(x.column), x.groups));
      if (terms.length === 0) return null;
      return `${value.outcome ? `${asGroups(rName(value.outcome), value.outcomeGroups)} ` : ""}~ ${terms.join(value.together ? " * " : " + ")}`;
    }
    case "yes_no":
      return text && text !== option.usual ? text : null;
    case "number":
      return text && text !== option.usual.replace(/L$/, "") ? text : null;
    case "choice": {
      const usual = option.kind === "choice" ? option.choices[0] : option.usual;
      return text && text !== usual ? rText(text) : null;
    }
    case "text":
      return text && value.text !== option.usual ? rText(value.text!) : null;
    case "code":
      return text || null;
  }
}

const NUMBER = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i;

/** Whether a typed number is one. Arabic digits and commas are turned into what R reads before this. */
export const isNumber = (text: string) => NUMBER.test(text.trim());
export const plainNumber = (text: string) =>
  text
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/٫/g, ".")
    // The minus sign of printed books.
    .replace(/[\u2212\u2013]/g, "-")
    .replace(/[٬\s]/g, "");

export function badNumbers(form: CommandForm, values: FormValues): string[] {
  return form.options.map((o) => o.name).filter((n) => values[n]?.mode === "number" && values[n].text?.trim() && !isNumber(values[n].text!));
}

/** The names of the columns a form uses, to compare a saved screen with the open file. */
export function usedColumns(values: FormValues): string[] {
  const all = Object.values(values).flatMap((v) => {
    if (v.mode === "formula") return [...(v.outcome ? [v.outcome] : []), ...(v.terms ?? []).map((x) => x.column)];
    return ["columns", "column", "column_name"].includes(v.mode) ? (v.columns ?? []) : [];
  });
  return [...new Set(all)];
}

/** Whether a form takes anything from the open file. R code typed by hand is not looked into. */
export const usesData = (values: FormValues) => usedColumns(values).length > 0 || Object.values(values).some((v) => v.mode === "data" && v.all);

/** Whether a column's numbers may be codes for groups: the question worth asking about it. */
export const mayBeGroups = (c: DataColumn | undefined) => c !== undefined && mayBeCodes(c);

/**
 * The script a filled form stands for: short, readable, and the same thing that runs.
 * null while the first option, which the command works on, is still empty.
 */
export function buildScript(command: RCommand, form: CommandForm, values: FormValues, show: ShowChoices, comment: string): string | null {
  const parts: string[] = [];
  form.options.forEach((option, i) => {
    const code = fieldCode(values[option.name], option);
    if (code === null) return;
    // R picks the version of a command from its first value, which therefore goes without a name.
    const bare = option.name === "..." || (i === 0 && parts.length === 0);
    parts.push(bare ? code : `${rName(option.name)} = ${code}`);
  });
  const first = form.options[0];
  // Without its first value a command has nothing to work on, unless R gives that value a usual one.
  if (first?.kind === "none" && fieldCode(values[first.name], first) === null) return null;
  const call = `${command.library}::${rName(command.name)}(${parts.join(", ")})`;
  const loads = command.library === "base" ? [] : [`suppressPackageStartupMessages(library(${command.library}))`];
  const lines = [`# ${comment}`, ...loads];
  if (!show.table && !show.result && !show.summary && !show.plot) return [...lines, `invisible(${call})`, ""].join("\n");
  lines.push(`result <- ${call}`);
  if (show.table) {
    lines.push(
      "# Its numbers as a table, when broom knows this kind of result",
      "if (is.object(result) && !is.data.frame(result)) tryCatch(broom::tidy(result), error = function(e) invisible())",
    );
  }
  if (show.result) lines.push("result");
  if (show.summary) {
    lines.push(
      "# A summary, when R has one for this kind of result",
      'if (isS4(result) || is.object(result) && !is.null(getS3method("summary", class(result)[1], optional = TRUE))) summary(result)',
    );
  }
  if (show.plot) lines.push("plot(result)");
  return [...lines, ""].join("\n");
}

/** Lower-case words without accents or the letters that Arabic typing often swaps. */
const plain = (text: string) =>
  text
    .toLowerCase()
    .replace(/[\u064b-\u0652]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه");

/** The best matches first. `names` adds the app's own names for common commands, in both languages. */
export function searchCommands(all: RCommand[], query: string, names: Record<string, string>, limit = 40): RCommand[] {
  const whole = plain(query.trim());
  const words = whole.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const scored: { command: RCommand; score: number }[] = [];
  for (const command of all) {
    const name = command.name.toLowerCase();
    const own = plain(names[commandId(command)] ?? "");
    const text = `${name} ${command.library.toLowerCase()} ${plain(command.title)} ${own} ${name.replace(/[._]/g, " ")}`;
    if (!words.every((w) => text.includes(w)) && commandId(command).toLowerCase() !== whole) continue;
    let score = 0;
    if (name === whole || commandId(command).toLowerCase() === whole) score += 100;
    else if (name.replace(/[._]/g, "") === whole.replace(/[\s._-]/g, "")) score += 90;
    else if (name.startsWith(whole)) score += 40;
    if (own && words.every((w) => own.includes(w))) score += 60;
    else if (own) score += 20;
    if (plain(command.title).includes(whole)) score += 15;
    if (["stats", "base", "psych"].includes(command.library)) score += 5;
    scored.push({ command, score });
  }
  return scored
    .sort((a, b) => b.score - a.score || a.command.name.length - b.command.name.length || a.command.name.localeCompare(b.command.name))
    .slice(0, limit)
    .map((s) => s.command);
}
