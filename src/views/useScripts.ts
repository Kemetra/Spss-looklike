import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api/client";
import type { LibraryAction, LibraryResult, RJob, RLibrary, ScriptResult } from "../types/scripts";
import type { UsedScreen } from "./ownMethod";
import { useCommands, type ThesisScreens } from "./useCommands";

const DRAFT_KEY = "thesis-studio-script";
/** What runs now, for a page that is loaded again before it ends. It is gone when the window is closed, and so is the run. */
const STARTED_KEY = "thesis-studio-script-started";
const POLL_MS = 500;

function savedDraft(): string | null {
  try {
    return localStorage.getItem(DRAFT_KEY);
  } catch {
    return null;
  }
}

/** Which script and which open file a result belongs to. */
export interface ShownScript {
  jobId: string;
  code: string | null;
  token: string | null;
  result: ScriptResult;
  /** The test case of a screen: it is about no data of the study, so it is no result of the thesis. */
  isCase: boolean;
}

interface Started {
  code: string;
  token: string | null;
  /** The person's own method that runs. */
  screen?: UsedScreen | null;
  isCase?: boolean;
}

function readStarted(): Started | null {
  try {
    const was = JSON.parse(sessionStorage.getItem(STARTED_KEY) ?? "null") as Started | null;
    return typeof was?.code === "string" ? was : null;
  } catch {
    return null;
  }
}
function keepStarted(next: Started) {
  try {
    // An older one would name the wrong run, so it goes even when there is no room for this one.
    sessionStorage.removeItem(STARTED_KEY);
    sessionStorage.setItem(STARTED_KEY, JSON.stringify(next));
  } catch {
    // Private storage unavailable: a page that is loaded again does not know what ran.
  }
}

/** Lives in the app, not in the page, so a running script and its result survive a visit to another section. */
export function useScripts({ onResult, thesis }: { onResult?: (code: string | null, result: ScriptResult, screen: UsedScreen | null) => void; thesis?: ThesisScreens } = {}) {
  const finished = useRef(onResult);
  useEffect(() => {
    finished.current = onResult;
  });
  /** null until the person writes something; the page then shows its starting text. */
  const [code, setCodeState] = useState<string | null>(savedDraft);
  /** The text as it is in the file, to know whether anything would be lost. */
  const [savedCode, setSavedCode] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [tab, setTab] = useState<"script" | "commands" | "libraries">("script");
  const [job, setJob] = useState<RJob | null>(null);
  const [watching, setWatching] = useState(false);
  const [started, setStarted] = useState<Started | null>(readStarted);
  const [shown, setShown] = useState<ShownScript | null>(null);
  const [libraryResult, setLibraryResult] = useState<LibraryResult | null>(null);
  const [libraries, setLibraries] = useState<RLibrary[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const commands = useCommands(setError, thesis);
  const { forget: forgetCommands, caseRan } = commands;

  /** Puts text in the editor. It never runs it. */
  const setCode = useCallback((next: string) => {
    setCodeState(next);
    try {
      localStorage.setItem(DRAFT_KEY, next);
    } catch {
      // Private storage unavailable: the text lasts for this session only.
    }
  }, []);

  const loadLibraries = useCallback(() => {
    api.listLibraries().then(setLibraries).catch(setError);
  }, []);

  useEffect(() => {
    if (!watching) return;
    let live = true;
    const ask = async () => {
      const now = await api.getRJob().catch(() => undefined);
      if (!live || now === undefined) return;
      setJob(now);
      if (now && !now.outcome) return;
      live = false;
      setWatching(false);
      const outcome = now?.outcome;
      if (outcome?.type === "script") {
        setShown({ jobId: now!.id, code: started?.code ?? null, token: started?.token ?? null, result: outcome.value, isCase: started?.isCase === true });
        if (started?.isCase) caseRan(started.code, outcome.value);
        else finished.current?.(started?.code ?? null, outcome.value, started?.screen ?? null);
      } else if (outcome?.type === "libraries") {
        setLibraryResult(outcome.value);
        loadLibraries();
        forgetCommands();
      } else if (outcome) {
        setError(outcome.value);
      }
    };
    ask();
    const timer = setInterval(ask, POLL_MS);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [watching, started, loadLibraries, forgetCommands, caseRan]);

  const start = async (begin: () => Promise<unknown>) => {
    setError(null);
    setJob(null);
    try {
      await begin();
      setWatching(true);
    } catch (e) {
      setError(e);
      // A job this page did not know about: show it, so that it can be stopped.
      if (String(e).includes("|r_busy|")) setWatching(true);
    }
  };

  const begin = (next: Started) =>
    start(async () => {
      await api.startScript(next.code, next.token);
      setStarted(next);
      keepStarted(next);
      setShown(null);
    });
  const run = (code: string, token: string | null, screen: UsedScreen | null = null) => begin({ code, token, screen });
  /** Runs the test case of a screen, which brings its own table. */
  const runCase = (code: string) => begin({ code, token: null, isCase: true });

  const changeLibraries = (action: LibraryAction, names: string[]) =>
    start(async () => {
      await api.startLibraryJob(action, names);
      setLibraryResult(null);
    });

  return {
    code, setCode, savedCode, setSavedCode, fileName, setFileName, tab, setTab, job, running: watching,
    shown, libraryResult, libraries, loadLibraries, error, setError, run, runCase, changeLibraries, commands,
  };
}

export type ScriptSession = ReturnType<typeof useScripts>;
