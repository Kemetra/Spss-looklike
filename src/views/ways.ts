import { sayLabel, settingLabel } from "../i18n/ways";
import type { AnalysisItem, EarlierResult, OutputItem } from "./outputs";
import { inOrder, contentsOf, sameContents, type Made } from "./analysisChoices";
import { changedSince } from "./decisions";
import { settingsOf, type Setting } from "./planRecord";
import { titleOfResult } from "./outputExport";

type Locale = "ar" | "en";
type Ran = Pick<AnalysisItem, "result" | "made">;

const textOf = (v: unknown) => JSON.stringify(v ?? null, inOrder);
const ranAt = (x: Pick<AnalysisItem, "result">) => Date.parse(x.result.ranAt) || 0;

/** The choices that are not the same in all of these runs, in the order of the form. */
function differing(all: Made[]): { setting: Setting; values: unknown[] }[] {
  const settings = all.map(settingsOf);
  return [...new Set(settings.flatMap((s) => [...s.keys()]))]
    .map((setting) => ({ setting, values: settings.map((s) => s.get(setting)) }))
    .filter(({ values }) => new Set(values.map(textOf)).size > 1);
}

/** What tells each of these runs from the others, in words: its method, its confidence level. Empty where only choices differ that have no short words. */
function labelsOf(all: Made[], locale: Locale): string[] {
  const found = differing(all);
  return all.map((_, i) => sayLabel(found.flatMap(({ setting, values }) => settingLabel(setting, values[i], locale) ?? []), locale));
}

/** Whether an earlier run of an entry was on the same data, prepared in the same way as far as it uses them, with another choice. */
export function isOtherWay(earlier: Pick<EarlierResult, "result" | "made">, now: Ran): boolean {
  if (!earlier.made || !now.made || earlier.result.analysis !== now.result.analysis) return false;
  // What was decided about columns that neither of them uses changed nothing for them.
  const isAlike = changedSince(earlier.made, now.made.work).length === 0 && changedSince(now.made, earlier.made.work).length === 0;
  return sameContents(contentsOf(earlier), contentsOf(now)) && isAlike && differing([earlier.made, now.made]).length > 0;
}

/** The ways in which the numbers of one entry were calculated on the same data, the first one first. `count` is 1 when there was no other. A way without short words leaves `named` empty. */
export function waysOf(item: AnalysisItem, locale: Locale): { count: number; named: string[] } {
  const others = (item.earlier ?? []).filter((e) => isOtherWay(e, item));
  const all: (Ran & { made: Made })[] = [...others, item].sort((a, b) => ranAt(a) - ranAt(b)).flatMap((x) => (x.made ? [{ result: x.result, made: x.made }] : []));
  if (others.length === 0) return { count: 1, named: [] };
  const ways = [...new Map(all.map((x) => [textOf([...settingsOf(x.made)]), x])).values()];
  const named = labelsOf(ways.map((w) => w.made), locale);
  return { count: ways.length, named: named.every(Boolean) && new Set(named).size === named.length ? named : [] };
}

/** An earlier way and the one now, each in a few words; empty where their difference has no short words. */
export function wayBeside(earlier: Pick<EarlierResult, "made">, now: Pick<AnalysisItem, "made">, locale: Locale): [string, string] {
  if (!earlier.made || !now.made) return ["", ""];
  const [then, here] = labelsOf([earlier.made, now.made], locale);
  return [then, here];
}

/** What stands after the title of a result when another one in the list has the same title. An entry that the person named needs nothing. */
export function namesApart(items: OutputItem[], locale: Locale): Map<string, string> {
  const same = new Map<string, AnalysisItem[]>();
  for (const i of items) {
    if (i.kind !== "analysis" || i.title) continue;
    const title = titleOfResult(i.result, locale);
    same.set(title, [...(same.get(title) ?? []), i]);
  }
  const apart = new Map<string, string>();
  const said = new Map<string, number>();
  for (const group of same.values()) {
    if (group.length < 2) continue;
    const made = group.map((i) => i.made);
    const labels = made.every((m) => m !== null) ? labelsOf(made, locale) : group.map(() => "");
    const files = group.map(({ result }) => result.dataName ?? result.fileName);
    const isOfFiles = new Set(files).size > 1;
    const first = group.map((_, i) => sayLabel([labels[i], isOfFiles ? files[i] : ""].filter(Boolean), locale));
    group.forEach((item, i) => {
      // The same choices on data that were prepared in another way: only the time tells them apart.
      const isAlone = first[i] !== "" && first.filter((l) => l === first[i]).length === 1;
      const time = new Date(item.result.ranAt);
      const when = isAlone || Number.isNaN(time.getTime()) ? "" : `\u200e${time.toLocaleString("sv-SE")}\u200e`;
      const words = sayLabel([first[i], when].filter(Boolean), locale);
      const name = `${titleOfResult(item.result, locale)}|${words}`;
      const nth = (said.get(name) ?? 0) + 1;
      said.set(name, nth);
      // Two runs of the same choices can end in the same second.
      const label = nth === 1 ? words : sayLabel([words, String(nth)].filter(Boolean), locale);
      if (label) apart.set(item.id, label);
    });
  }
  return apart;
}
