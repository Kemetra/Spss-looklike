import type { ChapterWords } from "../i18n/chapter";
import { quoted } from "../i18n/mends";
import { sameContents } from "./analysisChoices";
import { isTold, type Chapter, type Linked } from "./chapter";
import { axesToday, changedSince, type AxisToday, type Changed } from "./decisions";
import { calledAs } from "./otherNames";
import type { AnalysisItem } from "./outputs";

/** Changes that the person made to the data after a result was there, by hand and not through a request that the chapter tells already. */

type What = Changed["what"] | "file";

/** What the changes that the chapter tells did to this result. */
function toldOf(chapter: Pick<Chapter, "changes">, id: string): Set<What> {
  const own = (chapter.changes ?? []).filter((c) => isTold(c) && c.again.includes(id));
  return new Set<What>(own.flatMap((c) => [...(c.out.length + c.back.length > 0 ? (["people"] as const) : []), ...(c.scales.length > 0 ? (["axis", "axis_gone"] as const) : []), ...(c.joined.length > 0 ? (["groups"] as const) : [])]));
}

/** What is different between the first numbers of a result and those of today. Numbers that were put back are the first ones again. */
function laterIn(item: AnalysisItem, told: Set<What>, d: ChapterWords, locale: "ar" | "en"): string[] {
  const ran = (x: Pick<AnalysisItem, "result">) => Date.parse(x.result.ranAt) || 0;
  const [first] = [item, ...(item.earlier ?? [])].sort((a, b) => ran(a) - ran(b));
  if (first.result === item.result || !first.made || !item.made) return [];
  const now = item.made.work;
  // A column with another name in a newer file is the same column.
  const names = (item.earlier ?? []).map((e) => e.names ?? {});
  const was = { ...first.made, work: names.reduce(calledAs, first.made.work) };
  const said = new Map<What, string[]>();
  // A version of the app that did not follow such an axis kept the questions of the model, so nothing of it changed.
  const constructs = item.made.request.structure?.constructs ?? [];
  const isKept = ({ at, items, range }: AxisToday) => {
    const own = at === null ? undefined : constructs[at];
    return String([...items].sort()) !== String([...(own?.items ?? [])].sort()) || (range !== undefined && String(range) !== String(own?.range ?? ""));
  };
  const kept = axesToday(was, now).flatMap((a) => (a.as !== undefined && isKept(a) ? [a.as] : []));
  // The reader sees the name that the model gives the axis.
  for (const { what, name, as } of changedSince(was, now)) if (!(as !== undefined && kept.includes(as)) && !told.has(what)) said.set(what, [...(said.get(what) ?? []), quoted(as ?? name, locale)]);
  return [
    ...(sameContents(first.made.work, now) ? [] : [d.laterFile(first.result.rowsTotal, item.result.rowsTotal)]),
    ...[...said].map(([what, names]) => d.laterWhat(what as Changed["what"], names.join(locale === "ar" ? "، " : ", "))),
  ];
}

/** The parts whose numbers were calculated again on data that had changed, each sentence once with all the parts that it is about. */
export function laterChanges(chapter: Pick<Chapter, "changes">, parts: { name: string; linked: Linked[] }[], d: ChapterWords, locale: "ar" | "en"): string[] {
  const about = new Map<string, string[]>();
  for (const { name, linked } of parts) {
    const what = [...new Set(linked.flatMap(({ item }) => laterIn(item, toldOf(chapter, item.id), d, locale)))].join(locale === "ar" ? "؛ " : "; ");
    if (what) about.set(what, [...(about.get(what) ?? []), name]);
  }
  return [...about].map(([what, names]) => d.laterAgain(names.join(locale === "ar" ? "، " : ", "), what));
}
