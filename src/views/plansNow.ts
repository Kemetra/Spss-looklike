import { createContext, useContext, useEffect, useMemo, useState } from "react";
import type { Chapter } from "./chapter";
import type { OutputItem } from "./outputs";
import { fingerprintOf, hasOldPlan, standingOf, type PlanRecord, type Standing } from "./planRecord";

/** What every page says about a result beside the plans of the thesis. */
export interface PlansNow {
  plans: PlanRecord[];
  /** Whether an older version left a plan whose time nobody can tell. */
  old: boolean;
  standing: (item: OutputItem) => Standing | null;
  /** The ids of the plans whose text does not fit its fingerprint any more. `standing` allows for them. */
  broken: ReadonlySet<string>;
  /** The list that the results stand in, for a table that holds several of them. */
  items?: OutputItem[];
  /** Shows the plans; null where there is no page for them. */
  open: (() => void) | null;
}
export const NO_PLANS: PlansNow = { plans: [], old: false, standing: () => null, broken: new Set(), open: null };
export const PlansContext = createContext<PlansNow>(NO_PLANS);
export const usePlansNow = () => useContext(PlansContext);

/** Each result is compared once, and again only when it or a plan changes. */
export function usePlans(plans: PlanRecord[], items: OutputItem[], chapter: Chapter | null, open: () => void): PlansNow {
  const old = useMemo(() => hasOldPlan(plans, items, chapter), [plans, items, chapter]);
  const [broken, setBroken] = useState(NO_PLANS.broken);
  const standing = useMemo(() => {
    const known = new WeakMap<OutputItem, { is: Standing | null }>();
    return (item: OutputItem) => {
      let found = known.get(item);
      if (!found) known.set(item, (found = { is: standingOf(item, plans, old, broken) }));
      return found.is;
    };
  }, [plans, old, broken]);
  useEffect(() => {
    let live = true;
    void Promise.all(plans.map(({ text }) => fingerprintOf(text))).then((prints) => {
      const found = plans.flatMap(({ id, fingerprint }, i) => (prints[i] === fingerprint ? [] : [id]));
      if (live) setBroken((was) => (found.length + was.size === 0 ? was : new Set(found)));
    });
    return () => void (live = false);
  }, [plans]);
  return useMemo(() => ({ plans, old, standing, broken, items, open }), [plans, old, standing, broken, items, open]);
}
