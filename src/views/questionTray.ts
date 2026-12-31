import { documentText } from "../i18n/chapter";
import type { DatasetSummary } from "../types/dataAnalysis";
import { contentsOf, isSameData, sameContents, type Choices } from "./analysisChoices";
import { disagreements, type Chapter } from "./chapter";
import { disagreeing, leftOutLine, limitsOf, plannedFor, rereadOf, type Reread } from "./chapterCautions";
import type { ChapterEntry } from "./chapterEntries";
import { reasonsOf } from "./chapterReasons";
import { askedBy, canJudge, fitOf, isKept, type Fit } from "./hypothesisFit";
import type { FilesNow } from "./filesNow";
import { asksForNull } from "./hypothesisWords";
import type { AnalysisItem, OutputItem } from "./outputs";

/** What the panel of a hypothesis shows about what its answer rests on. It gathers what the checks of the app found, and checks nothing of its own. */

/** Whether the tray is open, and at which hypothesis. It is never saved: it only brings a person back to where they looked. */
export interface TrayAt {
  open: boolean;
  at: string | null;
}

/** Whether a result is from the data as they are now. */
export type DataState = "now" | "old" | "unknown";

/** One thing to look at, with all that its sentence needs. */
export type ToLook =
  | { kind: "gone"; count: number }
  /** `run`: the analyses that the words ask for, when a part of that is not linked. */
  | { kind: "fit"; strays: AnalysisItem[]; open: Fit["open"]; run: Choices[] | null }
  | { kind: "kept" | "old" | "asksForNull" }
  /** Saved results that are not linked and answer the other way. */
  | { kind: "others"; others: AnalysisItem[] }
  /** The whole sentences about what limits the results. */
  | { kind: "limits"; said: string[] }
  | { kind: "disagree" | "leftOut" | "reason" | "undecided"; said: string }
  | { kind: "planned"; names: string }
  | ({ kind: "reread" } & Reread);

export interface Tray {
  results: { id: string; data: DataState }[];
  /** Of two results or more: whether they are about the same people. "some": two of them are. "unsure" also when they are about different people of one file. */
  together: "same" | "some" | "different" | "unsure" | null;
  /** Linked results that are not in the list any more. */
  gone: number;
  look: ToLook[];
  /** What makes a clear result a small one. It stands beside the verdict and is no fault of it. */
  small: string[];
  /** Why the app could not say whether the results answer these words. */
  notJudged: "noData" | "words" | "results" | null;
}

export function questionTray({ entry, chapter, items, data, locale, stale, files, unsure }: {
  entry: ChapterEntry;
  chapter: Chapter;
  items: OutputItem[];
  data: DatasetSummary | null;
  locale: "ar" | "en";
  /** The results with old numbers. */
  stale: ReadonlySet<string>;
  files: FilesNow;
  /** Whether nobody can tell if a changed axis belongs in a result. */
  unsure: (item: AnalysisItem) => boolean;
}): Tray {
  const { h, linked, decision } = entry;
  const d = documentText(locale, chapter.feminine);
  const stateOf = (item: AnalysisItem): DataState => {
    if (stale.has(item.id)) return "old";
    const { made } = item;
    return made && !unsure(item) && (files(made.work) !== null || (data !== null && isSameData(made.work, data))) ? "now" : "unknown";
  };
  const results = linked.map(({ item }) => ({ id: item.id, data: stateOf(item) }));
  // One file can still give two results about different people: women in one, men in the other.
  const people = linked.map(({ item: { result, made } }) =>
    JSON.stringify([result.only ?? null, result.rowsTotal, result.preparation.excluded ?? null, made?.work.preparation?.excluded ?? null, result.preparation.joined?.unit ?? null, [...(made?.request.leaveOut ?? [])].sort((a, b) => a - b)]),
  );
  const contents = linked.map((l) => contentsOf(l.item));
  const pairs = contents.flatMap((a, i) =>
    contents.slice(i + 1).map((b, k) => {
      if (sameContents(a, b)) return people[i] === people[i + 1 + k] ? "same" : "unsure";
      // Two files are only known to differ when both tables were read.
      return a.contents && b.contents ? "different" : "unsure";
    }),
  );
  const all = (what: string) => pairs.every((x) => x === what);
  const together = pairs.length === 0 ? null : all("same") ? "same" : pairs.includes("same") ? "some" : all("different") ? "different" : "unsure";

  const gone = h.results.filter((l) => !items.some((i) => i.id === l.itemId)).length;
  const asked = data && askedBy(data, h);
  const fit = fitOf(asked, linked, data);
  const kept = isKept(h) && linked.length > 0;
  const reasons = reasonsOf(decision, linked, locale, d);
  const others = disagreements(linked, items, locale);
  // The short reasons of a decision leave some of these out, and there are none before a decision.
  const limits = [...new Set(linked.filter((l) => l.chosen.length > 0).flatMap((l) => limitsOf(l.item.result, locale)))];
  const narrowed = h.kind === "question" ? "" : leftOutLine(linked, h.text, d, locale);
  const again = rereadOf(h, chapter, items, locale);

  const look: ToLook[] = [
    ...(gone > 0 ? [{ kind: "gone" as const, count: gone }] : []),
    ...(fit && !kept ? [{ kind: "fit" as const, strays: fit.strays, open: fit.open, run: fit.open.length > 0 ? asked!.map((s) => s.choices) : null }] : []),
    ...(fit && kept ? [{ kind: "kept" as const }] : []),
    ...(results.some((r) => r.data === "old") ? [{ kind: "old" as const }] : []),
    ...disagreeing(linked, d, locale).map((said) => ({ kind: "disagree" as const, said })),
    ...(others.length > 0 ? [{ kind: "others" as const, others }] : []),
    ...(narrowed ? [{ kind: "leftOut" as const, said: narrowed }] : []),
    ...[...new Set(linked.map((l) => plannedFor(chapter, l.item, locale)).filter(Boolean))].map((names) => ({ kind: "planned" as const, names })),
    ...(asksForNull(h.kind, h.text) ? [{ kind: "asksForNull" as const }] : []),
    ...(limits.length > 0 && decision.kind !== "unsettled" ? [] : reasons.said.map((said) => ({ kind: "reason" as const, said }))),
    ...(limits.length > 0 ? [{ kind: "limits" as const, said: limits }] : []),
    ...(again ? [{ kind: "reread" as const, ...again }] : []),
    ...(decision.kind === "undecided" || decision.open ? [{ kind: "undecided" as const, said: d.short(decision) }] : []),
  ];
  const notJudged = linked.length === 0 ? null : !data ? "noData" : !asked ? "words" : !canJudge(linked, data) ? "results" : null;
  return { results, together, gone, look, small: reasons.small ?? [], notJudged };
}
