import { joinedText } from "../i18n/joined";
import type { AnalysisReport, DataAnalysisResult, JoinedRecord } from "../types/dataAnalysis";
import { peopleOf } from "./findings";
import { aboutAxes } from "./joinedAxes";
import { twoModels, type TwoModels } from "./joinedModels";
import { arrange, isOfAxes, type Arranged, type Build, type Source } from "./joinedTable";

type Locale = "ar" | "en";

export const isJoined = (r: DataAnalysisResult) => r.analysis === "joined";

const same = <T>(list: T[]) => new Set(list).size <= 1;
const COMMA = { ar: "، ", en: ", " };
const quote = (s: string, locale: Locale) => (locale === "ar" ? `«${s}»` : `“${s}”`);

/** The groups of one column, where every result is about another one of them. */
function groupsIn(results: DataAnalysisResult[]): { column: string; groups: string[] } | null {
  const column = results[0].only?.column;
  const groups = results.flatMap((r) => (r.only && r.only.column === column ? [r.only.text] : []));
  return column && groups.length === results.length && new Set(groups).size === groups.length ? { column, groups } : null;
}

/** What the table calls each result: the person's name for it, or what tells it from the others. */
function namesFor(sources: JoinedRecord["sources"], reports: AnalysisReport[], locale: Locale): string[] {
  const results = sources.map((s) => s.result);
  const t = joinedText[locale];
  const { outcome, group } = results[0];
  const only = (pick: (r: DataAnalysisResult) => string | null) => (results.every((r) => pick(r)) ? results.map((r) => pick(r)!) : null);
  const about =
    (outcome && group && results.every((r) => r.group === group) && only((r) => r.outcome)) ||
    (outcome && group && results.every((r) => r.outcome === outcome) && only((r) => r.group)) ||
    reports.map((r) => r.heading?.about ?? r.title);
  // Several models of one outcome all have its name, and a model of many axes has a long list of them.
  const models = results.every((r) => r.structure?.paths.length) || (same(about) && reports[0].heading && outcome && results[0].tables.some((x) => COEFFICIENTS.test(x.id)));
  const own = groupsIn(results)?.groups ?? (models ? about.map((_, i) => t.model(i + 1)) : same(about) ? about.map((_, i) => t.result(i + 1)) : about);
  const names = sources.map((s, i) => s.name?.trim() || own[i]);
  return names.map((name, i) => (names.indexOf(name) === i ? name : `${name} (${names.slice(0, i + 1).filter((n) => n === name).length})`));
}

/** The results of a joined table with their names and reports, in the order of the table. */
export function sourcesOfTable({ sources, digits }: Pick<JoinedRecord, "sources" | "digits">, locale: Locale, build: Build): Source[] {
  const reports = sources.map((s) => build(s.result, locale, false, digits));
  const names = namesFor(sources, reports, locale);
  return sources.map((s, i) => ({ id: s.id, name: names[i], result: s.result, report: reports[i], ...(s.axes && { axes: s.axes }) }));
}

/** The title that the table gets when the person writes none. */
export function usualTitle(sources: Source[], locale: Locale): string {
  const [{ report, result }] = sources;
  const t = joinedText[locale];
  const what = report.heading?.name ?? report.title;
  const alike = (of: (r: DataAnalysisResult) => string | null) => Boolean(of(result)) && sources.every((s) => of(s.result) === of(result));
  const apart = groupsIn(sources.map((s) => s.result));
  // Of several groups the results are all about one thing, and the title says about which.
  const outcome = alike((r) => r.outcome) ? `${what}: ${result.outcome}` : what;
  const title = alike((r) => r.group) ? t.by(apart ? outcome : what, result.group!) : outcome;
  return apart ? t.eachGroup(title, apart.column) : title;
}

const isP = (kind: string) => /^p(_(two|exact|approx|plain|nested|change|partial))?$/.test(kind);
const isAdjusted = (kind: string) => kind === "p_holm" || kind === "p_bonferroni";
/** Numbers whose sign says which of two groups is higher. */
const SIGNED = ["diff", "t", "z", "u", "cohen_d", "value"];
const GAPS = ["t_test", "mann_whitney", "effect_size", "test_effect_size"];
const COEFFICIENTS = /coefficients|_paths$/;

/** The two groups whose difference a result is about. */
export const twoGroups = (r: DataAnalysisResult): [string, string] | null => {
  const rows = r.tables.find((t) => t.id === "group_stats" || t.id === "group_ranks")?.rows ?? [];
  return rows.length === 2 ? [rows[0].label.names.join(" "), rows[1].label.names.join(" ")] : null;
};

/** What a reader has to know before comparing the rows. Each is a fact about the results, and none is a judgement of them. */
function notesOn(sources: Source[], arranged: Arranged, told: string[], locale: Locale): string[] {
  const { cells, kindOf, columnOf, ways } = arranged;
  const t = joinedText[locale];
  const each = (of: (s: Source) => string) => sources.map((s) => `${quote(s.name, locale)} ${of(s)}`).join(COMMA[locale]);
  // The name of a file stays apart from the words around it, whichever language it has.
  const mark = locale === "ar" ? "\u200f" : "\u200e";
  const results = sources.map((s) => s.result);
  const all = cells.flat().filter((c) => c !== null);
  const idOf = (c: (typeof all)[number]) => sources[c.source].report.tables[c.table].of!.id;
  const rowOf = (c: (typeof all)[number]) => sources[c.source].report.tables[c.table].of!.rows[c.row];

  const people = results.map((r) => JSON.stringify([peopleOf(r, locale), r.leftOut ?? [], r.preparation.excluded ?? null]));
  const files = results.map((r) => [r.fileName, r.sheet, r.fileSha256].join("|"));
  // Levene's test is not what the table is about, and the constant of a model is no question.
  const tests = new Set(all.filter((c) => isP(kindOf(c)) && !columnOf(c).startsWith("levene") && rowOf(c) !== "constant").map((c) => [c.source, c.table, c.row].join("|")));
  const signs = all.some((c) => GAPS.includes(idOf(c)) && SIGNED.includes(columnOf(c)) && twoGroups(results[c.source]));
  const pairs = results.map(twoGroups);
  const minus = (p: [string, string]) => t.minus(...p);
  const models = all.filter((c) => COEFFICIENTS.test(idOf(c)) && rowOf(c) !== "constant");
  const factors = sources.map((s, i) => [...new Set(models.filter((c) => c.source === i).map((c) => s.report.tables[c.table].rows[c.row][0]))].sort().join("|"));
  const inUnits = all.some((c) => kindOf(c) === "b" || columnOf(c) === "diff" || columnOf(c) === "mean");

  const apart = groupsIn(results);
  return [
    apart ? t.groups(quote(apart.column, locale), each((s) => `(n = ${peopleOf(s.result, locale)})`)) : "",
    !same(files)
      ? t.otherData(each((s) => t.from(`${mark}${quote([s.result.fileName, s.result.sheet].filter(Boolean).join(COMMA[locale]), locale)}${mark}`, peopleOf(s.result, locale))))
      : apart ? ""
      : !same(people)
        ? t.otherPeople(each((s) => `(n = ${peopleOf(s.result, locale)})`))
        : results[0].rowsUsed > 0 ? t.samePeople(peopleOf(results[0], locale)) : "",
    ...aboutAxes(sources, arranged, told, locale),
    signs && pairs.every((p) => p !== null) ? (same(pairs.map((p) => p.join("|"))) ? t.direction(minus(pairs[0])) : t.directions(sources.map((s, i) => `${quote(s.name, locale)}: ${minus(pairs[i])}`).join(COMMA[locale]))) : "",
    models.length > 0 && !same(factors) ? t.held : "",
    inUnits && !same(results.map((r) => r.outcome ?? "")) ? t.units : "",
    ...ways.map((w) => t.row(w.row, w.columns.join(COMMA[locale]))),
    tests.size > 1 ? t.tests(tests.size) : "",
    all.some((c) => isAdjusted(kindOf(c))) ? t.adjusted : "",
    cells.some((r) => r.some((c) => c === null || sources[c.source].report.tables[c.table].numbers![c.row][c.column] === null)) ? t.empty : "",
  ].filter(Boolean);
}

/** The sentence of a result that names its row; the joined table says this itself. */
const OF_SENTENCES = /^(The sentence uses the row|الجملة المكتوبة تعتمد على صف)/;

/** The notes of all results. One that they share is said once, and another one with the names of those that it belongs to. */
function notesTogether(sources: Source[], notes: (r: AnalysisReport) => string[], locale: Locale): string[] {
  const owners = new Map<string, string[]>();
  for (const s of sources) for (const note of new Set(notes(s.report))) if (!OF_SENTENCES.test(note)) owners.set(note, [...(owners.get(note) ?? []), s.name]);
  const said = [...owners].map(([note, names]) => (names.length === sources.length ? note : `${names.map((n) => quote(n, locale)).join(COMMA[locale])}: ${note}`));
  // The last lines of a report say where its numbers come from.
  return [...said.filter((n) => !n.includes("Thesis Studio")), ...said.filter((n) => n.includes("Thesis Studio"))];
}

/** The two axes of each row, where the rows of a table are the arrows of models, or go from an axis to those that it is made of. */
const arrowsIn = (sources: Source[], { cells }: Arranged) =>
  cells.map((line) => {
    const c = line.find((x) => x !== null);
    if (!c) return null;
    const { of, about, rows } = sources[c.source].report.tables[c.table];
    if (isOfAxes(sources[c.source].result, about)) return [about!, rows[c.row][0]];
    return of!.id === "pls_paths" || of!.id === "sem_paths" ? sources[c.source].result.tables.find((t) => t.id === of!.id)!.rows[c.row].label.names : null;
  });

/** The table of the arrows of two versions, with a mark at each row whose two numbers are not about the same thing. */
function withModels(sources: Source[], arranged: Arranged, locale: Locale): { rows: string[][]; models: TwoModels | null } {
  const { rows } = arranged.table;
  const arrows = arrowsIn(sources, arranged);
  const models = arrows.some(Boolean) ? twoModels(sources, locale) : null;
  return { models, rows: models ? rows.map((r, i) => (arrows[i] ? [models.marked(r[0], arrows[i]), ...r.slice(1)] : r)) : rows };
}

/** One table out of several results, as an entry of the list like any other. Two versions of one model come with their drawings. */
export function joinedReport(record: JoinedRecord, locale: Locale, build: Build): AnalysisReport {
  const t = joinedText[locale];
  const sources = sourcesOfTable(record, locale, build);
  const title = record.title.trim() || usualTitle(sources, locale);
  const arranged = arrange(sources, record.picked, title);
  const changed = sources.filter((s) => record.changed?.includes(s.id)).map((s) => quote(s.name, locale));
  const old = changed.length > 0 ? [t.changed(changed.join(COMMA[locale]))] : [];
  // The notes follow one another in one paragraph, so the person's own ends like a sentence.
  const written = record.note.trim().replace(/\s*\n\s*/g, " ");
  const own = written ? [t.own(/[.!?؟:]$/.test(written) ? written : `${written}.`)] : [];
  const cautions = [...old, ...notesTogether(sources, (r) => r.cautions ?? [], locale)];
  const { rows, models } = withModels(sources, arranged, locale);
  const table = { ...arranged.table, rows, note: [...own, ...old, ...(models?.apart ? [models.apart] : []), ...notesOn(sources, arranged, models ? sources.flatMap((s) => s.result.structure?.constructs.map((c) => c.name) ?? []) : [], locale)].join(" ") };
  const how = sources.map((s): [string, string] => [s.name, [s.report.title, `n = ${peopleOf(s.result, locale)}`, ...(s.report.facts ?? []).slice(-2).map(([, value]) => value)].join(COMMA[locale])]);
  return {
    locale,
    title: record.title.trim() || t.many(title, sources.length),
    paragraphs: [t.lead(sources.length), ...(models?.differences ?? []), ...cautions],
    ...(cautions.length > 0 ? { cautions } : {}),
    tables: [table],
    ...(models ? { figures: models.figures } : {}),
    footnotes: notesTogether(sources, (r) => r.footnotes, locale),
    facts: how,
    how,
  };
}
