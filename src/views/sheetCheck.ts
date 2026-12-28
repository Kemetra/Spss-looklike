import { answerSheetText } from "../i18n/answerSheet";
import { quoted } from "../i18n/mends";
import type { SheetCheck } from "../types/answerSheet";
import { suggestRenames } from "./repeat";

const SHOWN = 6;
/** Above this many pairs of names the page would stand still while it looks for alike ones. */
const MOST_LIKENESS = 40_000;

/** What a filled sheet says beside its study: what has to be looked at, and what is only good to know. Codes and rows are named, never a person. */
export function sheetFindings(check: SheetCheck, locale: "ar" | "en"): { mend: string[]; know: string[] } {
  const t = answerSheetText[locale].check;
  const comma = locale === "ar" ? "، " : ", ";
  const name = (text: string) => quoted(text, locale);
  /** `all`: how many there are, when only the first ones came along. */
  const list = (texts: string[], all = texts.length) => {
    const shown = texts.slice(0, SHOWN);
    return [...shown, ...(all > shown.length ? [t.more(all - shown.length)] : [])].join(comma);
  };
  const at = (text: string, rows: number[], all = rows.length) => (all === 1 ? t.where : t.whereMany)(name(text), list(rows.map(String), all));
  // Nothing else can be said about a table that is another one, or that nobody filled.
  const alike = check.missing.length * check.extra.length > MOST_LIKENESS ? {} : suggestRenames(check.missing, check.extra);
  if (check.isOther && !Object.values(alike).some(Boolean)) return { mend: [t.isOther], know: [] };
  if (check.rows === 0) return { mend: [t.nobody(check.waiting)], know: [] };
  const [renamed, gone] = [check.missing.filter((m) => alike[m]), check.missing.filter((m) => !alike[m])];
  const extra = check.extra.filter((e) => !Object.values(alike).includes(e));
  const pairs = (problem: SheetCheck["pairProblems"][number]["problem"], say: (pairs: string, all: number) => string) => {
    const found = check.pairProblems.find((p) => p.problem === problem);
    return found ? [say(list(found.pairs.map((p) => at(p.text, p.rows, p.count)), found.total), found.total)] : [];
  };
  // Those that differ only in capital letters have a sentence of their own.
  const unknown = check.columns
    .map((c) => ({ ...c, unknown: c.unknown.filter((u) => !c.spelled.some(([is]) => is === u.text)), unknownTotal: c.unknownTotal - c.spelled.length }))
    .filter((c) => c.unknown.length > 0);
  const nobody = check.columns.filter((c) => c.empty === check.rows);
  const open = check.columns.filter((c) => c.empty + c.noAnswer > 0 && !nobody.includes(c));
  const spelledIn = (c: SheetCheck["columns"][number]) => c.spelled.map(([is, known]) => {
    const u = c.unknown.find((x) => x.text === is);
    return t.instead(u ? at(is, u.rows, u.count) : name(is), name(known));
  });
  return {
    mend: [
      ...(gone.length > 0 ? [t.missing(list(gone.map(name)))] : []),
      ...renamed.map((m) => t.renamed(name(m), name(alike[m]))),
      ...unknown.map((c) => t.unknown(name(c.name), list(c.unknown.map((u) => at(u.text, u.rows, u.count)), c.unknownTotal))),
      ...check.columns.filter((c) => c.spelled.length > 0).map((c) => t.spelled(name(c.name), list(spelledIn(c)))),
      ...(check.doubled.length > 0 ? [t.doubled(list(check.doubled.map(name)))] : []),
      ...(nobody.length > 0 ? [t.empty(list(nobody.map((c) => name(c.name))), true)] : []),
      ...(check.noResult.length > 0 ? [t.noResult(list(check.noResult.map(name)), check.noResultTotal)] : []),
      ...(check.merged.length > 0 ? [t.merged(list(check.merged.map(String)))] : []),
      ...check.columns.filter((c) => c.mixed).map((c) => t.mixed(name(c.name))),
      ...(check.peopleTwice.length > 0 ? [t.twice(list(check.peopleTwice.map((p) => at(p.text, p.rows, p.count)), check.peopleTwiceTotal), check.peopleTwiceTotal)] : []),
      ...(check.peopleUnnamed.length > 0 ? [t.unnamed(list(check.peopleUnnamed.map(String)))] : []),
      ...(check.pairsUnnamed.length > 0 ? [t.pairsUnnamed(list(check.pairsUnnamed.map(String)))] : []),
      ...(check.placesUnnamed.length > 0 ? [t.placesUnnamed(list(check.placesUnnamed.map(String)))] : []),
      ...pairs("twice", t.twicePair),
      ...pairs("no_role", t.noRole),
      ...check.alike.map((a) => t.alike(name(a.column), a.names.map(name).join(comma))),
    ],
    know: [
      ...(check.waiting > 0 ? [t.waiting(check.waiting)] : []),
      ...pairs("half", t.half),
      ...pairs("two_places", t.twoPlaces),
      ...(extra.length > 0 ? [t.extra(list(extra.map(name)))] : []),
      ...(open.length > 0 ? [t.empty(list(open.map((c) => t.cells(name(c.name), c.empty, c.noAnswer))), false)] : []),
    ],
  };
}
