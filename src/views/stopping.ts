import { useCallback, useRef } from "react";
import { api } from "../api/client";

/** Whether a calculation failed only because the person stopped it. */
export const isStopped = (error: unknown) => (error instanceof Error ? error.message : String(error)).startsWith("data_error|stopped|");

/** Names what is being calculated, so that one press ends it with everything that was to follow. */
export function useStopper() {
  const run = useRef<string | null>(null);
  /** The name of a new calculation, or of a whole series of them. */
  const begin = useCallback(() => (run.current = crypto.randomUUID()), []);
  const stop = useCallback(async () => {
    if (run.current) await api.stopAnalysis(run.current);
  }, []);
  /** How far it has come, for those that say it. */
  const progress = useCallback(async () => (run.current ? api.analysisProgress(run.current) : null), []);
  return { begin, stop, progress };
}
