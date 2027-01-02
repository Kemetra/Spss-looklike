import type { DataAnalysisResult } from "../types/dataAnalysis";
import { ROW_GUESSES, rowsUnsaid, rulesOf } from "./engineRules";
import type { Finding } from "./findings";

/**
 * Whom a note about a limit reaches, and when it leaves a question open. Some notes say themselves that a number is no evidence for the
 * relationship that they name: the same answers stand in both columns, or one person alone decides. Then the answer is "not settled",
 * which is neither "supported" nor "not supported".
 */

export type Note = DataAnalysisResult["notes"][number];
/** What a note is held against: a finding, or a line of a table that is about the same. */
type About = Pick<Finding, "key" | "names">;
export type Reaches = (note: Note, f: About, result: DataAnalysisResult) => boolean;

/** The columns, scores and axes in a key: "factor:V2|V2=3" is about V2, and "V1|S1" about a column and a score. */
export const columnsIn = (key: string | null) => [...new Set((key ?? "").replace(/=[^|]*/g, "").match(/\b[A-Z]\d+(?:x\d+)?[a-z]?\b/g) ?? [])];
const sideOf = (key: string | null) => /\b(within|between)\b/.exec(key ?? "")?.[0];
export const sameSet = (a: string[], b: string[]) => a.length > 0 && new Set(a).size === new Set(b).size && a.every((x) => b.includes(x));

/** The whole result, and with it all that it found. */
export const all: Reaches = () => true;
/** The comparison of the curves in an analysis of waiting has no model, and the notes there are about the model. */
export const ofCurves = (f: About, { analysis }: DataAnalysisResult) => analysis === "waiting" && (f.key === "groups" || f.key.startsWith("pair:"));
/** Here the notes name an arrow, with the result that it leads to first, and not only a factor. */
const hasArrows = ({ analysis }: DataAnalysisResult) => analysis === "mediation" || analysis === "pair_links";
/** Where one answer of several is explained, a key begins with this answer of the outcome, which is no factor. */
const answerOf = /^((?:factor:|whole:)?)[A-Z]\d+[a-z]?=[^|]*\|/;
const inFactors = (key: string, { tables }: DataAnalysisResult) => (tables.some((t) => t.id === "unordered_coefficients") ? key.replace(answerOf, "$1") : key);
/** The test of a whole model that has only one factor is the test of this factor. */
function asFactor(f: About, result: DataAnalysisResult): About {
  if (f.key !== "model") return f;
  const rows = result.tables.find((t) => t.id === "coefficients" || t.id === "logit_coefficients")?.rows.filter((r) => r.label.key !== "constant") ?? [];
  const [only, ...more] = columnsIn(rows.map((r) => r.label.key).join("|"));
  if (!only || more.length > 0) return f;
  return { ...f, key: rows.length === 1 ? `factor:${rows[0].label.key}` : `whole:${only}` };
}
/**
 * Exactly what the finding relates. A note about one factor says nothing about another one, nor about all of them
 * together, and a note about one arrow nothing about a route through it.
 */
export const exactly: Reaches = ({ detail }, about, result) => {
  const f = asFactor(about, result);
  // The same factor can stand in a model twice: between the places and inside them.
  if (sideOf(detail.key) !== sideOf(f.key) || ofCurves(f, result)) return false;
  // What differs between two groups in an arrow is another number than the arrow.
  if (f.key.startsWith("group:")) return false;
  const [noted, found] = [columnsIn(detail.key), columnsIn(inFactors(f.key, result))];
  if (sameSet(noted, found)) return true;
  if (found.length > 0 && (hasArrows(result) || !noted.every((c) => found.includes(c)))) return false;
  // Some findings have no column in their key ("model", "direct_effect"), and some have the outcome beside the factor.
  const names = (all: string[]) => (hasArrows(result) ? all : all.filter((n) => n !== result.outcome));
  return sameSet(names(detail.names), names(f.names));
};
/** The same two columns, one of which can be the outcome. The number of a group has the name of the group, so there the column of the factor counts. */
export const bothOf: Reaches = ({ detail }, about, result) => {
  const f = asFactor(about, result);
  if (sameSet(columnsIn(detail.key), columnsIn(f.key)) || sameSet(detail.names, f.names)) return true;
  const noted = columnsIn(detail.key);
  if (!/^(?:factor|whole):/.test(f.key) || noted.length !== 2 || detail.names.length !== 2 || !result.outcome) return false;
  const at = detail.names.indexOf(result.outcome);
  // Two columns can have one name, and then nobody can say which of them is the outcome.
  return at >= 0 && detail.names[1 - at] !== result.outcome && sameSet([noted[1 - at]], columnsIn(inFactors(f.key, result)));
};
/**
 * A factor with more than two groups has a number for each of them, and so has every factor where one answer of several
 * is explained. The notes name the factor and never the group, which would be an answer of one person, so the words
 * cannot say more of a number than that.
 */
export const severalNumbers = ({ detail }: Note, { notes, tables }: DataAnalysisResult) => {
  const references = notes.filter((n) => n.code === "reference_group").map((n) => n.detail.key);
  const keys = tables.flatMap((t) => t.rows.flatMap((r) => r.label.key.split("|"))).filter((k) => !references.includes(k));
  const isGroups = (v: string) => references.some((k) => k.startsWith(`${v}=`)) && new Set(keys.filter((k) => k.startsWith(`${v}=`))).size > 1;
  return tables.some((t) => t.id === "unordered_coefficients") || columnsIn(detail.key).some(isGroups);
};

/** What differs between two groups or two people in a relationship is another number than the one of the note. */
const ownNumber = (reaches: Reaches): Reaches => (note, f, result) => !/^(?:group|difference):/.test(f.key) && reaches(note, f, result);
/**
 * One person is looked for in every number of a factor. A factor with several groups has a test for all of them too, and that is another
 * number. So is a step before the last one: the person was looked for in the whole model.
 */
const inItsNumber: Reaches = (note, about, result) => {
  const f = asFactor(about, result);
  if (!exactly(note, f, result)) return false;
  const step = /^step:(\d+)$/.exec(f.key)?.[1];
  if (step && Number(step) !== result.tables.find((t) => t.id === "block_steps")?.rows.length) return false;
  return !(/^(?:whole:|model$|step:|interaction$|moderation:)/.test(f.key) && severalNumbers(note, result));
};

/** The notes that leave the relationship open that they name. All others take weight from an answer and leave it as it is. */
const unsaid: Reaches = (_, __, result) => rowsUnsaid(result);
const LEAVE_OPEN: Record<string, Reaches> = {
  ...Object.fromEntries(ROW_GUESSES.map((code) => [code, unsaid])),
  part_of_whole: ownNumber(bothOf),
  same_answers: ownNumber(bothOf),
  one_person_holds: ownNumber(inItsNumber),
  one_person_turns: ownNumber(inItsNumber),
  curve_or_interaction: exactly,
  end_of_scale: exactly,
  arrow_from_weights: exactly,
  // What an assistant gets in the place of the two notes about one person, where they would say whose number that is.
  doubt_kept_here: ownNumber(inItsNumber),
};
export const LEAVES_OPEN: readonly string[] = Object.keys(LEAVE_OPEN);

export const leavesOpen: Reaches = (note, f, result) => LEAVE_OPEN[note.code]?.(note, f, result) ?? false;
/** Whether a note of a result leaves this finding open: "now" by the rules that the result itself has, "today" only by newer ones. */
export function openBy(result: DataAnalysisResult, f: About): "now" | "today" | null {
  const open = result.notes.filter((n) => leavesOpen(n, f, result));
  const rules = rulesOf(result);
  return open.length === 0 ? null : open.some((n) => rules >= (ROW_GUESSES.includes(n.code) ? 16 : 15)) ? "now" : "today";
}

/** Results by older rules keep the verdict that they had. */
export const byOpenRules = (result: Pick<DataAnalysisResult, "engine" | "joined">) => rulesOf(result) >= 15;
/** The same by the rules of the result itself: whether what it says of this is not settled. */
export const isUnsettled = (result: DataAnalysisResult, f: About): boolean => openBy(result, f) === "now";
