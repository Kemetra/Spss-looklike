import { api } from "../api/client";
import type { DatasetSummary, Mend, Preparation } from "../types/dataAnalysis";
import { isTotal } from "./analysisChoices";

/** One saved decision about the answers, and what it is about, so that one that no longer fits can be named. */
export interface Decided {
  what: "words" | "names" | "ways" | "group" | "order" | "rows" | "answer" | "range" | "missing" | "numbers" | "written" | "axis" | "pairs" | "design" | "meaning";
  /** Names of columns, or of an axis. */
  names: string[];
  /** The answer or the value, where one is meant. */
  detail?: string;
  mend?: Mend;
  put: (p: Preparation) => Preparation;
  /** Why it could not be applied. */
  why?: unknown;
  /** The person has decided about the same thing since. */
  isSettled: (p: Preparation) => boolean;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** The decisions of a preparation, one by one, in the order in which they can be applied. */
export function decisionsIn(wanted: Preparation, data: DatasetSummary): Decided[] {
  /** "C4" holds the numbers of the answers in "V4". */
  const nameOf = (key: string) => data.columns.find((c) => c.key === key.replace(/^C/, "V"))?.name ?? key;
  return [
    ...(wanted.mends ?? []).map((mend): Decided => ({
      what: mend.type === "numbers" ? "words" : mend.type === "names" ? "names" : mend.grouped ? "group" : "ways",
      names: [nameOf(mend.column)],
      ...(mend.type === "same" && { detail: mend.to }),
      mend,
      put: (p) => ({ ...p, mends: [...(p.mends ?? []), mend] }),
      isSettled: (p) => (p.mends ?? []).some((m) => (mend.type !== "same" ? m.type === mend.type && m.column === mend.column : same(m, mend))),
    })),
    ...(wanted.orders ?? []).map((o): Decided => ({
      what: "order",
      names: [nameOf(o.column)],
      put: (p) => ({ ...p, orders: [...(p.orders ?? []), o] }),
      isSettled: (p) => (p.orders ?? []).some((x) => x.column === o.column),
    })),
    ...(wanted.excluded ?? []).map((e): Decided => ({
      what: e.type,
      names: e.type === "rows" ? [] : [nameOf(e.column)],
      ...(e.type === "answer" && { detail: e.text }),
      ...(e.type === "rows" && { detail: e.rows.join("، ") }),
      put: (p) => ({ ...p, excluded: [...(p.excluded ?? []), e] }),
      // Rows of an older file have no numbers here. They wait until the person names rows again.
      isSettled: (p) => (p.excluded ?? []).some((x) => same(x, e) || (e.type === "rows" && e.rows.length === 0 && x.type === "rows")),
    })),
    ...wanted.missing.map((m): Decided => ({
      what: "missing",
      names: [nameOf(m.column)],
      detail: String(m.value),
      put: (p) => ({ ...p, missing: [...p.missing, m] }),
      isSettled: (p) => p.missing.some((x) => same(x, m)),
    })),
    ...wanted.codings.map((c): Decided => ({
      what: "numbers",
      names: c.columns.map(nameOf),
      put: (p) => ({ ...p, codings: [...p.codings, c] }),
      isSettled: (p) => c.columns.some((column) => p.codings.some((x) => x.columns.includes(column))),
    })),
    ...(wanted.themes ?? []).map((s): Decided => ({
      what: "written",
      names: [nameOf(s.column)],
      put: (p) => ({ ...p, themes: [...(p.themes ?? []), s] }),
      isSettled: (p) => (p.themes ?? []).some((x) => x.column === s.column),
    })),
    // A total needs its axes first.
    ...[...wanted.axes].sort((a, b) => Number(isTotal(a)) - Number(isTotal(b))).map((a): Decided => ({
      what: "axis",
      names: [a.name],
      put: (p) => ({ ...p, axes: [...p.axes, a] }),
      isSettled: (p) => p.axes.some((x) => x.key === a.key || x.name === a.name),
    })),
    ...(wanted.joined ? [{ what: "pairs" as const, names: [], put: (p: Preparation) => ({ ...p, joined: wanted.joined }), isSettled: (p: Preparation) => Boolean(p.joined) }] : []),
    ...(wanted.design ? [{ what: "design" as const, names: wanted.design.unit ? [nameOf(wanted.design.unit)] : [], put: (p: Preparation) => ({ ...p, design: wanted.design }), isSettled: (p: Preparation) => Boolean(p.design) }] : []),
    // Many columns can have one, so all that fit are one step, and those of columns that are gone another.
    ...[true, false].flatMap((isThere): Decided[] => {
      const about = (wanted.meanings ?? []).filter((m) => data.columns.some((c) => c.key === m.column) === isThere);
      const others = (p: Preparation) => about.filter((m) => !(p.meanings ?? []).some((x) => x.column === m.column));
      return about.length > 0 ? [{ what: "meaning", names: about.map((m) => nameOf(m.column)), put: (p) => ({ ...p, meanings: [...(p.meanings ?? []), ...others(p)] }), isSettled: (p) => others(p).length === 0 }] : [];
    }),
  ];
}

/** Applies decisions one after another, so that one that no longer fits does not take the others with it. */
export async function applyEach(opened: DatasetSummary, start: Preparation, steps: Decided[]) {
  let [data, preparation] = [opened, start];
  const lost: Decided[] = [];
  for (const step of steps) {
    try {
      data = await api.prepareDataset(data.token, step.put(preparation));
      preparation = step.put(preparation);
    } catch (why) {
      lost.push({ ...step, why });
    }
  }
  return { data, preparation, lost };
}

/** Replays saved decisions on a file that was just opened. */
export async function replay(opened: DatasetSummary, wanted: Preparation) {
  const steps = decisionsIn(wanted, opened);
  if (steps.length === 0) return { data: opened, preparation: wanted, lost: [] };
  try {
    return { data: await api.prepareDataset(opened.token, wanted), preparation: wanted, lost: [] };
  } catch {
    return applyEach(opened, { ...wanted, mends: [], orders: [], excluded: [], missing: [], codings: [], themes: [], axes: [], joined: null, design: undefined, meanings: [] }, steps);
  }
}
