import type { ChanceRecord, DataAnalysisResult, Design, DesignRecord } from "../types/dataAnalysis";
import { NO_PREPARATION, type Made, type SavedSession } from "./analysisChoices";
import type { OutputItem } from "./outputs";
import { isStep, keysOf, numberOf, withKeys, type Step } from "./repeat";
import { GUESSES, NEEDS, NONE_OF_THESE, ROW_NOTES } from "./studyDesign";

type Notes = DataAnalysisResult["notes"];

const nameOf = ({ columns }: SavedSession, key: string) => columns[Number(numberOf(key)) - 1];
/** The same column has another number in another version of the file: "C4" becomes "C“Type”". */
const formOf = (work: SavedSession, key: string) => {
  const number = numberOf(key);
  return number ? key.replace(number, `“${nameOf(work, key)}”`) : key;
};
const text = (work: SavedSession) => {
  const { design, joined } = work.preparation ?? {};
  // People from places can be pairs too, and only putting them in one row says so.
  const pair = design?.rows === "places" && joined ? nameOf(work, joined.unit) : null;
  return design && JSON.stringify([design.rows, design.unit && nameOf(work, design.unit), pair]);
};

/** What a result calls the columns of its request. A file of SPSS can give its questions as names, and `columns` has the short ones. */
function calledIn({ outcome, group, second, model, structure, tables }: DataAnalysisResult, { request }: Made): Map<string, string> {
  const names = new Map<string, string>();
  const put = (key?: string | null, name?: string | null) => void (key && name && names.set(key, name));
  for (const { label } of tables.flatMap((t) => t.rows)) {
    // "step2|V5|V5=2" has the names of the column and of its answer.
    const parts = label.key.split("|").filter((part) => /^[A-Z]\d/.test(part));
    if (parts.length === label.names.length) parts.forEach((part, i) => put(part, label.names[i]));
  }
  request.structure?.constructs.forEach((c, i) => c.items.forEach((key, j) => put(key, structure?.constructs[i]?.items[j])));
  request.model?.mediators.forEach((key, i) => put(key, model?.mediators[i]));
  put(request.model?.focal, model?.focal);
  put(request.model?.moderator, model?.moderator);
  put(request.outcome, outcome);
  put(request.group, group);
  put(request.second, second);
  return names;
}

/** The columns that the question of a request is about. */
function askedIn({ request }: Made): string[] {
  const asked = new Set<string>();
  // Which people take part, what counts as no answer and the shares to weigh by are no part of the question.
  withKeys({ ...request, only: undefined, more: undefined, missingCodes: [] }, (key) => (asked.add(key), key));
  return [...asked];
}

/** What the person says today of chance and the groups, and what this result calls the columns that chance filled. Null where nobody can tell for this result. */
function chanceIn(result: DataAnalysisResult, made: Made, now: SavedSession): ChanceRecord | null {
  const chance = now.preparation?.design?.chance;
  if (!chance) return null;
  const groups = chance.groups && [...new Set(chance.groups.map((key) => nameOf(now, key)).filter(Boolean))];
  const asked = askedIn(made);
  // Columns are known by their names. One that the file no longer has can be a column of the groups under its old name.
  if (groups && asked.some((key) => nameOf(made.work, key) && !now.columns.includes(nameOf(made.work, key)))) return null;
  const called = calledIn(result, made);
  const isOne = (key: string) => groups?.includes(nameOf(made.work, key)) ?? false;
  const keys = Object.fromEntries(asked.filter(isOne).map((key) => [key, called.get(key) ?? nameOf(made.work, key)]));
  const constructs = made.request.structure?.constructs.filter((c) => c.items.every(isOne)).map((c) => c.name) ?? [];
  return { decided: chance.decided, groups, here: [...new Set([...Object.values(keys), ...constructs])], keys };
}

/**
 * The columns of a request that say the same about everybody in a place. A score does when all of its items do, and every
 * form of a column does when the column itself does. A form alone, such as one of its choices, says nothing of the others.
 */
function samePlaces(result: DataAnalysisResult, made: Made, now: SavedSession, same: string[]): [string, string][] {
  const { work } = made;
  const called = calledIn(result, made);
  const forms = new Set(same.map((key) => formOf(now, key)));
  const axisOf = (key: string) => work.preparation?.axes.find((a) => a.key === key.replace(/[abdg]$/, ""));
  const isSame = (key: string): boolean => axisOf(key)?.items.every(isSame) ?? (forms.has(formOf(work, key)) || forms.has(`V“${nameOf(work, key)}”`));
  return askedIn(made).filter(isSame).map((key) => [key, axisOf(key)?.name ?? called.get(key) ?? nameOf(work, key)]);
}

/** What the engine would say of the rows of this result, had it known the answer; null where only a new calculation can tell. */
function toldOf(result: DataAnalysisResult, made: Made, now: SavedSession): { design: DesignRecord; notes: Notes } | null {
  const { request, work } = made;
  const { design: answer, joined } = now.preparation ?? {};
  // Two people in one row were one row of these data already.
  if (!answer || work.preparation?.joined) return null;
  const { rows, level } = NEEDS[request.analysis];
  const used = new Set([...keysOf(request, work.preparation ?? NO_PREPARATION)].map((k) => nameOf(work, k)));
  // Whoever has put two people of a school in one row says with it that the separate rows of this result were pairs.
  const wasPairs = answer.rows === "places" && joined && !used.has(nameOf(now, joined.unit));
  const design: Design = wasPairs ? { rows: "pairs", unit: joined.unit } : answer;
  const unit = design.unit && nameOf(now, design.unit);
  const { units = 0, shared = 0, same } = (!wasPairs && now.together) || {};
  const told = (...notes: [string, string[], string[]][]) => ({
    design: { rows: design.rows, unit: unit || null, units, shared, later: true as const },
    notes: notes.map(([code, keys, names]) => ({ code, detail: { key: keys.join("|"), names } })) as Notes,
  });
  if (design.rows === "apart" || rows === "own") return told();
  // A result that names the pairs or the places can already allow for them.
  if (unit && used.has(unit)) return null;
  // Whoever has put the two people in one row since then has no rows left that share a unit. This result still has them.
  const isCounted = now.together !== undefined && !joined;
  if (isCounted && shared === 0) return told();
  const isFew = isCounted && shared * 20 < (now.rows ?? 0);
  const by = (code: string): [string, string[], string[]] => [code, design.unit ? [design.unit] : [], unit ? [unit] : []];
  const isApart = rows !== "counted" || Boolean(request.group);
  if (design.rows !== "places") {
    if (!isApart) return isFew || request.only ? told() : told(by("rows_counted"));
    // One group of the file may hold one row of each pair, such as the managers alone.
    if (request.only && !isFew) return told(["rows_may_share", [], []]);
    return told(by(isFew ? "rows_may_share" : "rows_not_apart"));
  }
  if (!isApart) return level ? told(by("places_ignored")) : told();
  const about = same && samePlaces(result, made, now, same);
  // Without the list of such columns, what the engine found before still stands.
  const kept = about ? [] : result.notes.filter((n) => n.code === NONE_OF_THESE);
  const read = about?.length ? told([NONE_OF_THESE, about.map(([key]) => key), about.map(([, name]) => name)], by("places_ignored")) : told(by("places_ignored"));
  return { ...read, notes: [...kept, ...read.notes] };
}

/** Kept, so that a page does not read every result again each time that something else changes. */
const known = new WeakMap<DataAnalysisResult, { said: string; result: DataAnalysisResult }>();

/**
 * A result as it has to be read since the person said how the answers were collected, when it was calculated before that.
 * No number changes, and the list keeps the result as it was: once it is calculated again, the engine says the same itself.
 * What was said of chance and the groups is only ever read here, because it changes nothing that the engine says.
 */
export function readToday(item: Step, now: SavedSession | null): Step {
  const told = now && text(now) && text(now) !== text(item.made.work) ? toldOf(item.result, item.made, now) : null;
  const chance = chanceIn(item.result, item.made, now ?? item.made.work);
  if (!told && !chance) return item;
  const said = JSON.stringify([told, chance]);
  const before = known.get(item.result);
  if (before?.said === said) return { ...item, result: before.result };
  const others = item.result.notes.filter((n) => !ROW_NOTES.includes(n.code) && !GUESSES.includes(n.code));
  const preparation = { ...item.result.preparation, ...(told && { design: told.design }), ...(chance && { chance }) };
  const result = { ...item.result, preparation, notes: told ? [...told.notes, ...others] : item.result.notes };
  known.set(item.result, { said, result });
  return { ...item, result };
}

export const allToday = (items: OutputItem[], preparedNow: (made: Made) => SavedSession | null): OutputItem[] => {
  const read = items.map((i) => (isStep(i) ? readToday(i, preparedNow(i.made)) : i));
  // The same list stays the same, so that no page works again for nothing.
  return read.some((r, i) => r !== items[i]) ? read : items;
};
