import { createContext, useContext, useMemo } from "react";
import type { Chapter } from "./chapter";
import type { OutputItem } from "./outputs";
import { hasOldPlan, standingOf, type PlanRecord, type Standing } from "./planRecord";

/** What every page says about a result beside the plans of the thesis. */
export interface PlansNow {
  plans: PlanRecord[];
  /** Whether an older version left a plan whose time nobody can tell. */
  old: boolean;
  standing: (item: OutputItem) => Standing | null;
  /** Shows the plans; null where there is no page for them. */
  open: (() => void) | null;
}
export const NO_PLANS: PlansNow = { plans: [], old: false, standing: () => null, open: null };
export const PlansContext = createContext<PlansNow>(NO_PLANS);
export const usePlansNow = () => useContext(PlansContext);

/** Each result is compared once, and again only when it or a plan changes. */
export function usePlans(plans: PlanRecord[], items: OutputItem[], chapter: Chapter | null, open: () => void): PlansNow {
  const old = useMemo(() => hasOldPlan(plans, items, chapter), [plans, items, chapter]);
  const standing = useMemo(() => {
    const known = new WeakMap<OutputItem, { is: Standing | null }>();
    return (item: OutputItem) => {
      let found = known.get(item);
      if (!found) known.set(item, (found = { is: standingOf(item, plans, old) }));
      return found.is;
    };
  }, [plans, old]);
  return useMemo(() => ({ plans, old, standing, open }), [plans, old, standing, open]);
}
