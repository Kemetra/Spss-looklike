import { useCallback, useEffect, useState } from "react";
import { api } from "../api/client";
import { useKeeper } from "../keep";
import type { SavedSession } from "./analysisChoices";
import type { EntryName } from "./dataShelf";
import { readHistory, withStep, type HistoryStep, type Run } from "./history";

/** Every step of the work on this computer, oldest first. Nothing here is ever replaced. */
export function useHistory() {
  const [steps, setSteps] = useState<HistoryStep[]>([]);
  const [loaded, setLoaded] = useState(false);

  const add = useCallback((what: HistoryStep["what"], work: SavedSession, run?: Run, entry?: EntryName) => setSteps((all) => withStep(all, what, work, run, entry)), []);
  const setReason = (id: string, reason: string) => setSteps((all) => all.map((s) => (s.id === id ? { ...s, reason: reason.trim() } : s)));
  const clear = () => setSteps([]);

  const { keep, stop } = useKeeper(api.saveAnalysisHistory);
  useEffect(() => {
    let current = true;
    api.loadAnalysisHistory().then(
      (raw) => {
        if (!current) return;
        setSteps((early) => [...readHistory(raw), ...early]);
        setLoaded(true);
      },
      // Saving stays off: it could replace steps that are only out of reach for now.
      () => current && stop(),
    );
    return () => {
      current = false;
    };
  }, [stop]);

  useEffect(() => {
    if (loaded) keep(steps);
  }, [loaded, steps, keep]);

  return { steps, add, setReason, clear };
}
