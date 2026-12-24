import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api/client";
import type { DataAnalysisRequest, DataAnalysisResult, DatasetSummary } from "../types/dataAnalysis";
import {
  NO_CHOICES,
  isSameData,
  moveChoices,
  readChoices,
  readSession,
  type Choices,
  type DataSource,
  type SavedSession,
} from "./analysisChoices";

/** Long enough to tick several boxes, short enough to feel immediate. */
const UPDATE_DELAY = 600;
const SAVE_DELAY = 400;

const keyOf = (request: DataAnalysisRequest | null) => (request ? JSON.stringify(request) : null);

/** Where finished results go. An update belongs to the result before it; a new one stands beside it. */
export interface ResultSink {
  onResult: (result: DataAnalysisResult, how: "new" | "update") => void;
  onDraft: (text: string | null) => void;
}

/** Lives in the app, not in the page, so an open file and its result survive a visit to another section. */
export function useDataAnalysis(outputs?: ResultSink) {
  const [data, setData] = useState<DatasetSummary | null>(null);
  const [source, setSource] = useState<DataSource | null>(null);
  /** A file being looked at before it is opened. */
  const [look, setLook] = useState<{ path: string; summary: DatasetSummary } | null>(null);
  const [choices, setChoices] = useState<Choices>(NO_CHOICES);
  /** The latest result and the exact request that produced it. */
  const [shown, setShown] = useState<{ key: string; result: DataAnalysisResult } | null>(null);
  /** The request that last failed. It is not tried again until something changes. */
  const [failed, setFailed] = useState<string | null>(null);
  /** On after the person has run an analysis themselves; a new kind of analysis starts with Run again. */
  const [live, setLive] = useState(false);
  const [autoUpdate, setAutoUpdate] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState<"open" | "run" | "save" | null>(null);
  const [saved, setSaved] = useState(false);
  /** An AI draft that the person chose to put in the Word file. */
  const [aiDraft, setAiDraft] = useState<string | null>(null);

  /** Work from last time, waiting for the person to continue or delete it. `undefined` until it was looked up. */
  const [offer, setOffer] = useState<SavedSession | null | undefined>(undefined);
  /** The file is not the one the saved choices were made for. */
  const [fileChanged, setFileChanged] = useState(false);
  const [autosaved, setAutosaved] = useState(false);

  const form = useMemo(() => (data ? readChoices(data, choices) : null), [data, choices]);
  const key = keyOf(form?.request ?? null);
  const fresh = shown !== null && shown.key === key;
  const updating = live && autoUpdate && key !== null && !fresh && key !== failed;

  const latestKey = useRef(key);
  latestKey.current = key;
  // Goes up when results asked for earlier no longer belong on the page.
  const round = useRef(0);
  const sink = useRef(outputs);
  sink.current = outputs;

  const startOver = () => {
    round.current += 1;
    setShown(null);
    setLive(false);
  };

  const change = (patch: Partial<Choices>) => {
    if (patch.kind && patch.kind !== choices.kind) startOver();
    setChoices((prev) => ({ ...prev, ...patch }));
    setAiDraft(null);
    setError(null);
    setFailed(null);
    setSaved(false);
  };

  const execute = useCallback(async (request: DataAnalysisRequest, how: "new" | "update") => {
    const asked = keyOf(request)!;
    const mine = round.current;
    setBusy("run");
    setError(null);
    setAiDraft(null);
    setSaved(false);
    try {
      const result = await api.runDataAnalysis(request);
      if (mine !== round.current) return;
      setShown({ key: asked, result });
      setLive(true);
      sink.current?.onResult(result, how);
    } catch (e) {
      // A failure belongs to its own choices only.
      if (mine !== round.current || latestKey.current !== asked) return;
      setFailed(asked);
      setError(e);
    } finally {
      setBusy(null);
    }
  }, []);

  const request = form?.request ?? null;
  /** The same choices give the same numbers, so pressing Run again does not make a second result. */
  const run = () => (request ? execute(request, fresh ? "update" : "new") : undefined);

  useEffect(() => {
    if (!updating || !request || busy !== null) return;
    const timer = setTimeout(() => execute(request, "update"), UPDATE_DELAY);
    return () => clearTimeout(timer);
  }, [updating, request, busy, execute]);

  const adopt = (opened: DatasetSummary, from: DataSource, next: Choices = NO_CHOICES) => {
    startOver();
    setData(opened);
    setSource(from);
    setChoices(next);
    setLook(null);
    setOffer(null);
    setFileChanged(false);
    setFailed(null);
    setAiDraft(null);
    setSaved(false);
  };

  const opening = async (work: () => Promise<void>) => {
    setBusy("open");
    setError(null);
    try {
      await work();
      return true;
    } catch (e) {
      setError(e);
      return false;
    } finally {
      setBusy(null);
    }
  };

  const lookAt = (path: string, sheet?: string | null, encoding?: string | null) =>
    opening(async () => setLook({ path, summary: await api.previewDataset(path, sheet, encoding) }));

  const openLooked = () =>
    opening(async () => {
      if (look) adopt(await api.openPreviewedDataset(look.summary.token), { type: "file", path: look.path });
    });

  const cancelLook = () => {
    setLook(null);
    setError(null);
  };

  const openSheet = (sheet: string) =>
    opening(async () => {
      if (source?.type === "file") adopt(await api.openDataset(source.path, sheet), source);
    });

  const openSample = (locale: "ar" | "en") =>
    opening(async () => adopt(await api.openSampleDataset(locale), { type: "sample", locale }));

  /** Fills the form with a complete example and runs it, as one press of a button. */
  const runExample = (example: Choices) => {
    if (!data) return;
    startOver();
    change(example);
    const next = readChoices(data, example).request;
    if (next) execute(next, "new");
  };

  /** Continues the saved work, optionally with the file at another place. */
  const restore = (path?: string) =>
    opening(async () => {
      if (offer) await resume(offer, path);
    });

  const resume = async (saved: SavedSession, path?: string) => {
    const from: DataSource = path ? { type: "file", path } : saved.source;
    const opened =
      from.type === "file" ? await api.openDataset(from.path, saved.sheet, saved.encoding) : await api.openSampleDataset(from.locale);
    const same = isSameData(saved, opened);
    const next = same ? saved.choices : moveChoices(saved, opened);
    adopt(opened, from, next);
    setAutoUpdate(saved.autoUpdate);
    setFileChanged(!same);
    // The person had already run exactly this on exactly this file.
    const again = same && saved.showResult ? readChoices(opened, next).request : null;
    if (again) await execute(again, "update");
  };

  /** Opens the data that an output file belongs to. Its results are in the list already, so nothing runs. */
  const continueWith = (saved: SavedSession) => {
    const work = { ...saved, showResult: false };
    // If the file cannot be found, the page asks where it is.
    setData(null);
    setOffer(work);
    return opening(() => resume(work));
  };

  // Writes follow one another, so an older state can never land after a newer one.
  const writes = useRef<Promise<unknown>>(Promise.resolve());
  const write = useCallback((session: SavedSession | null) => {
    const done = writes.current.then(() => api.saveAnalysisSession(session));
    writes.current = done.catch(() => {});
    return done;
  }, []);

  const forget = () => {
    setOffer(null);
    setError(null);
    write(null).catch(setError);
  };

  useEffect(() => {
    api
      .loadAnalysisSession()
      .then((raw) => setOffer((known) => (known === undefined ? readSession(raw) : known)))
      .catch(() => setOffer((known) => known ?? null));
  }, []);

  const showResult = fresh || updating;
  /** The open file and the choices, without any rows. */
  const snapshot = useCallback(
    (): SavedSession | null =>
      data && source
        ? {
            v: 1,
            source,
            fileName: data.fileName,
            sheet: data.sheet,
            encoding: data.encoding,
            sha256: data.sha256,
            columns: data.columns.map((c) => c.name),
            choices,
            showResult,
            autoUpdate,
            savedAt: new Date().toISOString(),
          }
        : null,
    [data, source, choices, showResult, autoUpdate],
  );

  useEffect(() => {
    const session = snapshot();
    if (!session || offer !== null) return;
    setAutosaved(false);
    const timer = setTimeout(() => {
      write(session).then(
        () => setAutosaved(true),
        () => setAutosaved(false),
      );
    }, SAVE_DELAY);
    return () => clearTimeout(timer);
  }, [snapshot, offer, write]);

  const acceptDraft = (text: string | null) => {
    setAiDraft(text);
    sink.current?.onDraft(text);
  };

  return {
    data,
    /** Where the open file is; empty for the sample, which is not a file on this computer. */
    path: source?.type === "file" ? source.path : "",
    source, look, form, choices, change, error, setError, busy, setBusy, saved, setSaved, aiDraft, setAiDraft: acceptDraft,
    result: showResult ? (shown?.result ?? null) : null, fresh, updating, autoUpdate, setAutoUpdate, run, runExample, startOver,
    lookAt, openLooked, cancelLook, openSheet, openSample, offer: offer ?? null, restore, continueWith, snapshot, forget, fileChanged, autosaved,
  };
}
