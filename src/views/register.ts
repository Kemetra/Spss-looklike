import list from "../../src-tauri/resources/analyses/needs.json";
import type { AnalysisKind } from "../types/dataAnalysis";

/** How many of something an analysis needs at least, and how many it takes at most. */
export interface Limits {
  least: number;
  most: number;
}
/**
 * What the limits are about. `columns` is the list that an analysis is about, and `others` its second list.
 * `together` counts both. The rest belongs to a few analyses: `steps` of blocks, `mediators` side by side or
 * in a `chain`, `axes` and `moderations` of a model, `places` of a drawing, `claims` of a theory, `kinds` of
 * people to look for, and `answers` of the result.
 */
type Part = "columns" | "others" | "together" | "steps" | "mediators" | "chain" | "axes" | "moderations" | "places" | "claims" | "kinds" | "answers";
type Takes = Partial<Record<Part, [number, number | null]>>;
/** The calculation and what the assistant may plan read the same list, so that no limit is written twice. */
const REGISTER = list as unknown as Record<AnalysisKind, { takes?: Takes; forms?: { task: string; takes?: Takes }[] }>;

/** The forms of an analysis; the first is the usual one. */
export const tasksOf = (kind: AnalysisKind): string[] => (REGISTER[kind].forms ?? []).map((f) => f.task);

export function takes(kind: AnalysisKind, part: Part, task = ""): Limits {
  const { takes: usual, forms = [] } = REGISTER[kind];
  const form = forms.find((f) => f.task === task) ?? forms[0];
  const [least, most] = form?.takes?.[part] ?? usual?.[part] ?? [0, null];
  return { least, most: most ?? Infinity };
}
