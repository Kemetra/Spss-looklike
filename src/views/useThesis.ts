import { useCallback, useRef, useState } from "react";
import { api } from "../api/client";
import type { ThesisFile } from "../types/dataAnalysis";

/** The thesis that is open for checking. It lives only as long as the app is open. */
export function useThesis() {
  const [thesis, setThesis] = useState<ThesisFile | null>(null);
  const [path, setPath] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const reading = useRef(false);

  const read = useCallback(async (file: string) => {
    if (reading.current) return;
    reading.current = true;
    setBusy(true);
    setError(null);
    try {
      setThesis(await api.readThesis(file));
      setPath(file);
    } catch (e) {
      setError(e);
    } finally {
      reading.current = false;
      setBusy(false);
    }
  }, []);

  return { thesis, path, busy, error, read };
}
