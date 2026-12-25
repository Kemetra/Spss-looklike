import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api/client";
import type { SavedSession } from "./analysisChoices";
import { readHistory, withStep, type HistoryStep, type Run } from "./history";

const SAVE_DELAY = 400;

/** Every step of the work on this computer, oldest first. Nothing here is ever replaced. */
export function useHistory() {
  const [steps, setSteps] = useState<HistoryStep[]>([]);
  const [loaded, setLoaded] = useState(false);

  const add = useCallback((what: HistoryStep["what"], work: SavedSession, run?: Run) => setSteps((all) => withStep(all, what, work, run)), []);
  const setReason = (id: string, reason: string) => setSteps((all) => all.map((s) => (s.id === id ? { ...s, reason: reason.trim() } : s)));
  const clear = () => setSteps([]);

  useEffect(() => {
    let current = true;
    api.loadAnalysisHistory().then(
      (raw) => {
        if (!current) return;
        setSteps((early) => [...readHistory(raw), ...early]);
        setLoaded(true);
      },
      // Saving stays off: it could replace steps that are only out of reach for now.
      () => {},
    );
    return () => {
      current = false;
    };
  }, []);

  // Writes follow one another, so an older list can never land after a newer one.
  const writes = useRef<Promise<unknown>>(Promise.resolve());
  useEffect(() => {
    if (!loaded) return;
    const timer = setTimeout(() => {
      writes.current = writes.current.then(() => api.saveAnalysisHistory(steps)).catch(() => {});
    }, SAVE_DELAY);
    return () => clearTimeout(timer);
  }, [loaded, steps]);

  return { steps, add, setReason, clear };
}
