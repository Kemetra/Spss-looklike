import type { Structure } from "../types/dataAnalysis";

/** The model as its arrows show it: an axis made of axes has them as its items, and they do not stand beside it. `keys`: how R names each axis. */
export function outerModel(structure: Structure) {
  const { constructs, paths } = structure;
  const inner = new Set(constructs.flatMap((c) => c.parts ?? []));
  const kept = constructs.flatMap((_, i) => (inner.has(i) ? [] : [i]));
  return {
    constructs: kept.map((i) => ({ ...constructs[i], items: constructs[i].parts?.map((p) => constructs[p].name) ?? constructs[i].items })),
    keys: kept.map((i) => `L${i + 1}`),
    paths: paths.map((p) => p.map((i) => kept.indexOf(i)) as [from: number, to: number]),
    moderations: (structure.moderations ?? []).map((m) => m.map((i) => kept.indexOf(i)) as [from: number, by: number, to: number]),
    rests: (structure.rests ?? []).map((p) => p.map((i) => kept.indexOf(i)) as [number, number]),
  };
}

/** The axes that are made of axes, each with the names of its parts. */
export const madeOfAxes = ({ constructs }: Structure) =>
  constructs.flatMap((c) => (c.parts?.length ? [{ name: c.name, formative: c.formative, parts: c.parts.map((p) => constructs[p].name) }] : []));
