import { useCallback, useRef, useState } from "react";
import { useOneSave } from "../oneSave";
import { api } from "../api/client";
import { keepPlace } from "../keepPlace";
import type { PlanLine, ThesisEdit, ThesisFile } from "../types/dataAnalysis";

/** The thesis that is open for checking. It lives only as long as the app is open. */
export function useThesis() {
  const [thesis, setThesis] = useState<ThesisFile | null>(null);
  /** The same file with its headings; null when its text could not be read. */
  const [lines, setLines] = useState<PlanLine[] | null>(null);
  const [path, setPath] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [copy, setCopy] = useState<{ path: string; count: number } | null>(null);
  useOneSave(() => setCopy(null));
  const reading = useRef(false);

  const read = useCallback(async (file: string) => {
    if (reading.current) return;
    reading.current = true;
    const back = keepPlace();
    setBusy(true);
    setError(null);
    try {
      const [read, text] = await Promise.all([api.readThesis(file), api.readPlan(file).catch(() => null)]);
      setThesis(read);
      setLines(text?.lines ?? null);
      setPath(file);
      setPicked(new Set());
      setCopy(null);
    } catch (e) {
      setError(e);
    } finally {
      reading.current = false;
      setBusy(false);
      back();
    }
  }, []);

  /** Ticks these changes, or takes their ticks away. */
  const pick = (ids: string[], on: boolean) => {
    setCopy(null);
    setPicked((all) => {
      const next = new Set(all);
      for (const id of ids) if (on) next.add(id);
        else next.delete(id);
      return next;
    });
  };

  const writeCopy = async (dest: string, edits: ThesisEdit[]) => {
    if (reading.current || !path || !thesis) return;
    reading.current = true;
    const back = keepPlace();
    setBusy(true);
    setError(null);
    setCopy(null);
    try {
      await api.writeThesisCopy(path, dest, thesis.sha256, edits);
      setCopy({ path: dest, count: edits.length });
    } catch (e) {
      setError(e);
    } finally {
      reading.current = false;
      setBusy(false);
      back();
    }
  };

  const close = () => {
    setThesis(null);
    setLines(null);
    setPath(null);
    setPicked(new Set());
    setCopy(null);
    setError(null);
  };

  return { close, thesis, lines, path, busy, error, read, picked, pick, copy, writeCopy };
}
