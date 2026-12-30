import { dataAnalysisText } from "../i18n/dataAnalysis";
import { joinedText } from "../i18n/joined";
import type { DataAnalysisResult, JoinedPick, JoinedRecord, ResultTable } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import { isRobust, testKey, testName } from "./findings";
import { axesOf, whyApart } from "./joinedAxes";
import { areVersions } from "./joinedModels";
import { isJoined, sourcesOfTable, twoGroups } from "./joinedReport";
import { carried, offered, tablesShared, type Choice, type Source } from "./joinedTable";
import { questionOf, type AnalysisItem, type OutputItem } from "./outputs";
import { sameNumbers } from "./repeat";
import { namesOf } from "./papers";

type Locale = "ar" | "en";

export const isTable = (i: OutputItem): i is AnalysisItem & { result: { joined: JoinedRecord } } => i.kind === "analysis" && isJoined(i.result) && Boolean(i.result.joined);

const eventOf = (r: DataAnalysisResult) => r.notes.find((n) => n.code === "event")?.detail.names.join(" ");
/** One factor or several, it is the same regression. */
const testOf = (r: DataAnalysisResult) => {
  const key = testKey(r);
  return key === "simple" || key === "multiple" ? "regression" : key;
};

const kindName = (r: DataAnalysisResult, locale: Locale) => dataAnalysisText[locale].kinds[r.analysis]?.[0] ?? r.analysis;

/** Why a result cannot stand in one table with another; null when it can. */
export function whyNot(first: DataAnalysisResult, other: DataAnalysisResult, locale: Locale): string | null {
  const t = joinedText[locale].not;
  if (isJoined(other)) return t.joined;
  if (first.analysis !== other.analysis) return t.kind(kindName(first, locale));
  if (testOf(first) !== testOf(other) || isRobust(first) !== isRobust(other)) {
    const name = (r: DataAnalysisResult) => testName(r, locale) ?? kindName(r, locale);
    return t.test(name(first), name(other));
  }
  const [a, b] = [twoGroups(first), twoGroups(other)];
  const minus = joinedText[locale].minus;
  if (a && b && first.group === other.group && a[0] === b[1] && a[1] === b[0]) return t.order(minus(...a), minus(...b));
  const [e, f] = [eventOf(first), eventOf(other)];
  if (e && f && e !== f && first.outcome === other.outcome) return t.event(e, f);
  const reversed = (r: DataAnalysisResult) => new Set(r.preparation.reversed.map((x) => x.name));
  const [mine, theirs] = [reversed(first), reversed(other)];
  const [inFirst, inOther] = [new Set(namesOf(first)), new Set(namesOf(other))];
  const turned = [...mine].find((n) => !theirs.has(n) && inOther.has(n)) ?? [...theirs].find((n) => !mine.has(n) && inFirst.has(n));
  return turned ? t.turned(turned) : null;
}

/** A model of the list with its newest other version, in the order of the list; null when there is none. */
export function versionsOf(item: AnalysisItem, items: OutputItem[]): string[] | null {
  const other = items.filter((i): i is AnalysisItem => i.kind === "analysis" && i.id !== item.id && areVersions(item.result, i.result) && !whyOut(sourceOf(item), i, "en")).at(-1);
  return other ? items.filter((i) => i === other || i.id === item.id).map((i) => i.id) : null;
}

/** An analysis or a page that gives such a table by itself. */
export function readyWay(results: DataAnalysisResult[], locale: Locale): string | null {
  const t = joinedText[locale];
  const name = (kind: "outcomes" | "blocks") => dataAnalysisText[locale].kinds[kind][0];
  const [first] = results;
  if (results.length < 2) return null;
  const different = (of: (r: DataAnalysisResult) => string | null) => new Set(results.map(of)).size === results.length;
  const alike = (of: (r: DataAnalysisResult) => string | null) => new Set(results.map(of)).size === 1;
  // An analysis takes one group of people at a time, and none of these puts several of them in one table.
  if (!alike((r) => JSON.stringify([r.only?.column, r.only?.text]))) return null;
  if (first.analysis === "reliability") return t.chapter;
  if (first.analysis === "compare_groups" && ["welch", "welch_anova"].includes(testKey(first) ?? "") && alike((r) => r.group) && different((r) => r.outcome)) return t.outcomes(name("outcomes"));
  if (first.analysis === "correlation" && first.method === "pearson") {
    const pairsOf = (r: DataAnalysisResult) => r.tables.find((x) => x.id === "correlation_pairs")?.rows.map((row) => row.label.names) ?? [];
    const pairs = results.map(pairsOf);
    // One column with another one each time: the same two again are no second outcome.
    const others = different((r) => pairsOf(r).map((p) => [...p].sort().join("\n")).join());
    if (others && pairs.every((p) => p.length === 1) && pairs[0][0].some((n) => pairs.every(([p]) => p.includes(n)))) return t.outcomes(name("outcomes"));
  }
  if (first.analysis === "regression" && alike((r) => r.outcome)) {
    const factors = results.map((r) => (r.factors ?? []).map((f) => f.name)).sort((a, b) => a.length - b.length);
    if (factors.every((f, i) => f.length > 0 && (i === 0 || (f.length > factors[i - 1].length && factors[i - 1].every((n) => f.includes(n)))))) return t.blocks(name("blocks"));
  }
  return null;
}

/** The tables whose rows are what a reader compares, with the columns that usually stand in a thesis. */
const BESIDE: Record<string, string[]> = {
  coefficients: ["b", "p"],
  logit_coefficients: ["odds", "p"],
  pls_paths: ["b", "p"],
  sem_paths: ["beta", "p"],
  nested_coefficients: ["b", "p"],
  nested_by_place: ["b", "p"],
};
const UNDER: Record<string, string[]> = {
  descriptives: ["n", "mean", "sd"],
  correlation_pairs: ["r", "p", "n"],
  axis_scores: ["mean", "sd", "weight", "level"],
  partial_pairs: ["r_partial", "p"],
};
/** One row for each result: the numbers that usually stand there, as table/row/columns. */
const LINES = [
  "group_stats/*/mean,sd", "group_ranks/*/median", "t_test/unequal/t,df,p", "welch_anova/*/f,df1,df2,p", "mann_whitney/*/u,z,p", "kruskal/*/h,df,p",
  "effect_size/*/value", "anova_effect_size/*/value", "chi_square/pearson_chi2/chi2,df,p", "wilcoxon/*/z,p", "friedman/*/chi2,df,p",
  "paired_test/*/diff,t,df,p", "repeated_anova/greenhouse_geisser/f,df1,df2,p", "test_effect_size/*/value",
  "reliability/scale/items,alpha,ci_low,ci_high", "omega/scale/items,omega,ci_low,ci_high",
  "model/model/r2,adj_r2,n", "robust_test/regression/f,p", "anova/regression/f,p",
  "omnibus/model/chi2,df,p", "logit_summary/model/nagelkerke,n", "sem_test/model/chi2,df,p", "sem_fit/cfi/value", "sem_fit/tli/value", "sem_fit/rmsea/value", "sem_fit/srmr/value",
];
const MOST_AT_FIRST = 6;

const usualColumns = (columns: Choice[], wanted: string[] = []) => {
  const found = wanted.filter((k) => columns.some((c) => c.key === k));
  return found.length > 0 ? found : columns.slice(0, MOST_AT_FIRST).map((c) => c.key);
};

/** The arrangement that a thesis usually has for these results. The person can change all of it. */
export function firstPick(sources: Source[]): JoinedPick {
  const tables = tablesShared(sources);
  const [first] = sources;
  const usual = (of: Record<string, string[]>) => tables.find((t) => t.key in of);
  const pick = (layout: JoinedPick["layout"], table: string, wanted?: string[]): JoinedPick => {
    const { columns, rows } = offered(sources, { layout, table });
    return { layout, table, columns: usualColumns(columns, wanted), rows: rows.map((r) => r.key) };
  };
  // Whoever asked for errors by place reads the result by them.
  const beside = tables.find((t) => t.key === "nested_by_place") ?? usual(BESIDE);
  if (beside && first.result.analysis !== "mediation") return pick("beside", beside.key, BESIDE[beside.key]);
  const under = usual(UNDER);
  if (under) return pick("under", under.key, UNDER[under.key]);
  const { columns } = offered(sources, { layout: "lines", table: "" });
  if (columns.length === 0) return tables.length > 0 ? pick("under", tables[0].key) : { layout: "lines", table: "", columns: [], rows: [] };
  const robust = columns.some((c) => c.key.startsWith("robust_test/"));
  const wanted = LINES.filter((l) => !(robust && l.startsWith("anova/"))).flatMap((l) => {
    const [table, row, names] = l.split("/");
    return names.split(",").flatMap((name) => columns.filter((c) => (row === "*" ? c.key.startsWith(`${table}/`) && c.key.endsWith(`/${name}`) : c.key === `${table}/${row}/${name}`)).map((c) => ({ key: c.key, row: c.key.split("/").slice(1, -1).join("/") })));
  });
  // Of two groups, the mean and the spread of the first stand before those of the second.
  const keys = [...new Set(wanted.map((w) => w.key))];
  const groups = keys.filter((k) => /^group_(stats|ranks)\//.test(k));
  const rowOf = (k: string) => k.split("/")[1];
  const ordered = [...new Set(groups.map(rowOf))].flatMap((r) => groups.filter((k) => rowOf(k) === r));
  return { layout: "lines", table: "", columns: keys.length > 0 ? [...ordered, ...keys.filter((k) => !groups.includes(k))] : columns.slice(0, MOST_AT_FIRST).map((c) => c.key), rows: [] };
}

/** The pick after results were added, taken out or put in another order. What they still share stays; without anything left, it begins again. */
export function keptPick(before: Source[], now: Source[], pick: JoinedPick): JoinedPick {
  const [old, next] = [offered(before, pick), offered(now, pick)];
  const table = pick.layout === "lines" ? "" : (next.tables.find((t) => t.title === old.tables.find((x) => x.key === pick.table)?.title)?.key ?? "");
  const found = offered(now, { layout: pick.layout, table });
  const columns = carried(old.columns, found.columns, pick.columns);
  if (columns.length === 0) return firstPick(now);
  const rows = carried(old.rows, found.rows, pick.rows);
  // Rows that came with a new result are shown: a factor that is in only one model belongs in the table.
  const added = found.rows.filter((r) => !old.rows.some((o) => o.text === r.text && o.group === r.group)).map((r) => r.key);
  return { ...pick, table, columns, rows: [...rows, ...added] };
}

/** The result without what a table never shows. */
function trimmed({ printout: _, ...result }: DataAnalysisResult): DataAnalysisResult {
  return result;
}
export const sourceOf = (item: AnalysisItem): JoinedRecord["sources"][number] => {
  const axes = axesOf(item);
  return { id: item.id, name: item.title, result: trimmed(item.result), ...(axes && { axes }) };
};
/** Why an entry of the list cannot stand in one table with a result that is in it; null when it can. */
export const whyOut = (first: JoinedRecord["sources"][number], item: AnalysisItem, locale: Locale): string | null => whyNot(first.result, item.result, locale) ?? whyApart(first, sourceOf(item), locale);

/** The entry that a joined table is in the list. It has no numbers of its own, so that nothing counts them twice. */
export function resultOf(record: JoinedRecord): DataAnalysisResult {
  const { rVersion, appVersion } = record.sources[0].result;
  return {
    analysis: "joined", method: "pearson", outcome: null, group: null,
    tables: [{ id: "joined", subject: null, columns: [], rows: [] } satisfies ResultTable],
    notes: [], completeRows: false, missingCodes: [], preparation: { codings: [], reversed: [], scores: [] },
    rowsUsed: 0, rowsTotal: 0, fileName: "", sheet: null, fileSha256: "", rVersion, appVersion, ranAt: new Date().toISOString(),
    joined: record,
  };
}

export type Moved = "new" | "gone" | "other";
/** What became of the results of a table since it was made. */
export function movedIn(record: JoinedRecord, items: OutputItem[]): Map<string, Moved> {
  return new Map(
    record.sources.flatMap((s): [string, Moved][] => {
      const item = items.find((i) => i.id === s.id);
      if (item?.kind !== "analysis") return [[s.id, "gone"]];
      if (item.result === s.result || sameNumbers(s.result, item.result)) return [];
      return [[s.id, whyOut(record.sources.find((x) => x.id !== s.id)!, item, "en") || !sameSubject(s.result, item.result) ? "other" : "new"]];
    }),
  );
}
/** The same analysis of the same things. Other options, such as another number of samples, are no other question. */
const sameSubject = (a: DataAnalysisResult, b: DataAnalysisResult) => questionOf(a) === questionOf(b) || (a.analysis === b.analysis && a.outcome === b.outcome && a.group === b.group);

/** The list with every joined table saying which of its results have other numbers now. The numbers in it stay. */
export function withChanges(items: OutputItem[]): OutputItem[] {
  if (!items.some(isTable)) return items;
  return items.map((i) => {
    if (!isTable(i)) return i;
    const { joined } = i.result;
    const moved = movedIn(joined, items);
    const changed = joined.sources.filter((s) => ["new", "other"].includes(moved.get(s.id) ?? "")).map((s) => s.id);
    // A result that gave the same numbers again has them by the rules of today, and so has the table, with what the app warns of by those rules.
    const sources = joined.sources.map((s) => {
      const now = moved.has(s.id) ? undefined : items.find((x) => x.id === s.id);
      return now?.kind === "analysis" && now.result.engine !== s.result.engine ? { ...s, result: { ...s.result, engine: now.result.engine, notes: now.result.notes } } : s;
    });
    if (changed.join("|") === (joined.changed ?? []).join("|") && sources.every((s, n) => s === joined.sources[n])) return i;
    return { ...i, result: { ...i.result, joined: { ...joined, sources, changed: changed.length > 0 ? changed : undefined } } };
  });
}

/** The table with the numbers that its results have now. */
export function withNewNumbers(record: JoinedRecord, items: OutputItem[]): JoinedRecord {
  const moved = movedIn(record, items);
  const sources = record.sources.map((s) => {
    const item = items.find((i) => i.id === s.id);
    return moved.get(s.id) === "new" && item?.kind === "analysis" ? { ...sourceOf(item), name: s.name } : s;
  });
  const read = (r: JoinedRecord["sources"]) => sourcesOfTable({ sources: r, digits: record.digits }, "en", buildReport);
  const left = sources.filter((s) => moved.get(s.id) === "other").map((s) => s.id);
  return { ...record, sources, picked: keptPick(read(record.sources), read(sources), record.picked), changed: left.length > 0 ? left : undefined };
}
