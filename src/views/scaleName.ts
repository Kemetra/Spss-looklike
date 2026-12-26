import type { DataAnalysisResult } from "../types/dataAnalysis";

/** Words that say nothing about which scale it is. */
const ANY_ITEM = /^(items?|questions?|statements?|no|number|الفقر[ةه]|فقر[ةه]|السؤال|سؤال|العبار[ةه]|عبار[ةه]|البند|بند|رقم)\.?$/i;

/** What stands before the number of an item: "Interaction" in "Interaction 2: I take part". */
const before = (item: string) => /^(.*?)[\s_.-]*[\d\u0660-\u0669]/.exec(item)?.[1].trim() ?? "";

export interface Scale {
  /** The axis with these items, or what the names of all its items start with. */
  name: string | null;
  items: number;
  first: string;
  last: string;
}

/** The scale that a check of reliability is about; null for every other result. */
export function scaleOf(result: DataAnalysisResult): Scale | null {
  const own = result.tables.find((t) => t.id === (result.analysis === "reliability" ? "reliability" : "omega"));
  const items = result.tables.find((t) => t.id === "items" || t.id === "omega_items");
  if (!["reliability", "steadiness"].includes(result.analysis) || !items || items.rows.length === 0) return null;
  const names = items.rows.map((r) => r.label.names.join(" - ") || r.label.key);
  const [start] = names.map(before);
  const shared = start.length > 2 && !ANY_ITEM.test(start) && names.every((n) => before(n) === start) ? start : null;
  return { name: own?.rows.find((r) => r.label.key === "scale")?.label.names[0] ?? shared, items: names.length, first: names[0], last: names.at(-1)! };
}

/** " for “Interaction” (4 items)", in English and in Arabic, to stand after the name of a coefficient. */
export function forScale(scale: Scale | null): readonly [en: string, ar: string] {
  if (!scale) return ["", ""];
  const { name, items, first, last } = scale;
  return name
    ? [` for “${name}” (${items} items)`, ` لـ«${name}» (عدد الفقرات ${items})`]
    : [` for the ${items} items from “${first}” to “${last}”`, ` للفقرات من «${first}» إلى «${last}» (عددها ${items})`];
}
