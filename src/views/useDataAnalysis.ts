import { forgetPlaces } from "./lastPlace";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api/client";
import { useKeeper } from "../keep";
import { keepPlace } from "../keepPlace";
import { analysisStart } from "../look";
import { samePlace } from "../recentTheses";
import type { AnalysisQuestion, DataAnalysisRequest, DataAnalysisResult, DatasetLook, DatasetSummary, FollowUpKind, Preparation, PublishedRequest, ReadAs, Reading, ShakeRecord, ThemeSet } from "../types/dataAnalysis";
import type { Combined, Combining, Time } from "../types/measurements";
import {
  NEW_FILE,
  asNew,
  NO_CHOICES,
  NO_PREPARATION,
  fileColumnNames,
  isSameData,
  keepKnown,
  keyMover,
  moveChoices,
  isBlank,
  movePreparation,
  LOST,
  readAsBefore,
  readChoices,
  readDetails,
  readSession,
  sameContents,
  sessionOf,
  type Choices,
  type DataSource,
  type Made,
  type SavedSession,
} from "./analysisChoices";
import { NO_PUBLISHED, type PublishedDraft } from "./publishedNumbers";

import { carry, keptOf, measuringOf, timeOf, type Left, type Measuring } from "./measurements";
import { insteadOf, lookForOlder, movedTo, readingOf, type Older } from "./newer";
import { calledAs, otherNames } from "./otherNames";
import type { AnalysisItem, DraftWriter } from "./outputs";
import { choicesAgain, isPreparedAlike } from "./choicesAgain";
import { canDiffer } from "./engineRules";
import { withoutToken, type Asked } from "./planRecord";
import type { Renames } from "./repeat";
import { NO_SHELF, entryFor, isFar, isPrepared, nameOf, openEntry as openOf, parked, readBefore, withCombined, withCopy, withOpen, withPlace, type DataEntry, type DataShelf, type EntryName } from "./dataShelf";
import { chosenWords, followWords, moveWords } from "./followWords";
import type { HistoryStep, Run, StepKind } from "./history";
import { placeSet } from "./openAnswers";
import { ofRun } from "./repeat";
import { applyEach, replay, type Decided } from "./replay";
import { isStopped, useStopper } from "./stopping";

/** Long enough to tick several boxes, short enough to feel immediate. */
const UPDATE_DELAY = 600;
/** How many results of earlier choices are kept until the app closes, for whoever goes back to them. */
const REMEMBERED = 20;
/** What was chosen for one question, so another analysis begins without it. */
const OF_ONE_QUESTION = { oneSided: NO_CHOICES.oneSided, corrected: NO_CHOICES.corrected, seed: NO_CHOICES.seed, factorScheme: NO_CHOICES.factorScheme, fillMeans: NO_CHOICES.fillMeans, ordered: NO_CHOICES.ordered, everyone: NO_CHOICES.everyone };

export type DataTab = "check" | "prepare" | "analyse" | "history";

/** Whether a new table needs no word from the person about how it is read. */
const isPlain = ({ noticed: { top, namesRow, startsWithPerson, withComma, onItsSide, withoutResult }, changes }: DatasetLook) =>
  namesRow === (top[0]?.number ?? null) && !startsWithPerson && !withComma && !onItsSide && !withoutResult?.length && !changes?.some((c) => LOST.includes(c.what));

/** Moving a box of a drawing changes no number, so it does not ask for a new calculation. */
const keyOf = (request: DataAnalysisRequest | null) => (request ? JSON.stringify(request, (k, v) => (k === "x" || k === "y" ? undefined : v)) : null);

interface FollowUp {
  /** The request of the result it is about. */
  about: string;
  key: string;
  result: DataAnalysisResult | null;
  error: unknown;
}

/** The person's last analysis other than the search for careless answers, to repeat without some people. */
interface MainRun {
  request: DataAnalysisRequest;
  result: DataAnalysisResult;
  work: SavedSession | null;
}

/** Where finished results go. An update belongs to the result before it; a new one stands beside it. "again": Run was pressed for the result that is there. */
export interface ResultSink {
  /** "beside": a new result that later updates do not belong to. An answer is the id of its entry. */
  onResult: (result: DataAnalysisResult, how: "new" | "again" | "update" | "beside", made: Made | null) => unknown;
  /** `id`: the entry that holds the result; without it, the one that updates belong to. */
  onDraft: (text: string | null, by?: DraftWriter, id?: string) => void;
  /** The person did something that they may want to return to. */
  onStep?: (what: StepKind, work: SavedSession, run?: Run) => void;
  /** Changes the list of the data files of the thesis, and gives the new one. */
  onShelf?: (change: (shelf: DataShelf) => DataShelf) => DataShelf;
  /** What the results in Output were calculated from. */
  ran?: Made[];
  /** An earlier result stands on the page again, so what is changed there belongs to it. */
  onShownAgain?: (id: string) => void;
  /** Whether a data file was opened from this place before, on this computer. */
  knows?: (path: string) => boolean;
  /** The file of the open thesis. Its data can stand beside it. */
  thesis?: string | null;
  /** The same data were found in another place, so what was made from them belongs to it there. */
  onMoved?: (from: string, to: string, sha256: string) => void;
  /** A newer file took the place of an older one. `move` gives what was made from the older one its new place. */
  onNewer?: (move: (work: SavedSession) => SavedSession, to: string) => void;
  /** Another table of the same file was opened after this entry. */
  onLeft?: (id: string) => void;
}

/** What the page says after another entry of the list was opened. */
export interface Switched {
  what: "copied" | "returned" | "combined";
  name: string;
  /** What a comparison of the measurements begins with. */
  pair?: string[];
  /** What a comparison of those who left with those who stayed begins with, if the file has both. */
  left?: Left | null;
  /** The entry that a copy was made of. */
  original: string | null;
}

/** Lives in the app, not in the page, so an open file and its result survive a visit to another section. */
export function useDataAnalysis(outputs?: ResultSink) {
  const [data, setData] = useState<DatasetSummary | null>(null);
  const [source, setSource] = useState<DataSource | null>(null);
  /** A file being looked at before it is opened. */
  const [look, setLook] = useState<{ path: string; summary: DatasetLook; older: Older | null } | null>(null);
  /** Several measurements that are being put together, on a page of their own. */
  const [measuring, setMeasuring] = useState<Measuring | null>(null);
  const [choices, setChoices] = useState<Choices>(NO_CHOICES);
  const [preparation, setPreparation] = useState<Preparation>(NO_PREPARATION);
  /** Saved decisions that do not fit the file. They come back by themselves once what kept them away is settled. */
  const [lostSteps, setLostSteps] = useState<Decided[]>([]);
  const [tab, showTab] = useState<DataTab>("analyse");
  /** The person went to a side themselves while a file was opening, and stays there. */
  const went = useRef(false);
  const setTab = (to: DataTab) => {
    went.current = true;
    showTab(to);
  };
  /** The list of analyses is on the page, and not the choices of one of them. */
  const [picking, setPicking] = useState(true);
  /** A question was just begun from a list, so its empty places open one after the other. It ends with the first run, or when the person closes a list. */
  const [guiding, setGuiding] = useState(false);
  /** The choices of an earlier result were asked for, so they are open until the next run. */
  const [reopened, setReopened] = useState(false);
  /** The latest result and the exact request that produced it. */
  const [shown, setShown] = useState<{ key: string; result: DataAnalysisResult } | null>(null);
  /** What came of the latest question of each kind about the shown result, and the exact request it came from. */
  const [followUps, setFollowUps] = useState<Partial<Record<FollowUpKind, FollowUp>>>({});
  const [main, setMain] = useState<MainRun | null>(null);
  /** The main analysis without some people, and the runs it stands beside. */
  const [apart, setApart] = useState<{ main: MainRun; about: string; result: DataAnalysisResult | null; error: unknown } | null>(null);
  /** Numbers typed from a published study. They belong to no file. */
  const [published, setPublished] = useState<PublishedDraft>(NO_PUBLISHED);
  const [publishedResult, setPublishedResult] = useState<DataAnalysisResult | null>(null);
  const [publishedError, setPublishedError] = useState<unknown>(null);
  /** Goes up when the typed numbers change, so an answer about older ones is dropped. */
  const typed = useRef(0);
  /** The request that last failed. It is not tried again until something changes. */
  const [failed, setFailed] = useState<string | null>(null);
  /** On after the person has run an analysis themselves; a new kind of analysis starts with Run again. */
  const [live, setLive] = useState(false);
  const [autoUpdate, setAutoUpdate] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState<"open" | "prepare" | "run" | FollowUpKind | "without" | "groups" | "published" | "save" | null>(null);
  const { begin, stop: stopNow, progress } = useStopper();
  /** What the person stopped last, until something else is asked for. */
  const [stopped, setStopped] = useState<typeof busy>(null);
  /** Whether this result was saved in a file, and where when the page has to say it. */
  const [saved, setSaved] = useState<boolean | string[]>(false);
  /** An AI draft that the person chose to put in the Word file. */
  const [aiDraft, setAiDraft] = useState<string | null>(null);

  /** Work from last time, waiting for the person to continue or delete it. `undefined` until it was looked up. */
  const [offer, setOffer] = useState<SavedSession | null | undefined>(undefined);
  /** The file is not the one the saved choices were made for. */
  const [fileChanged, setFileChanged] = useState(false);
  /** Columns of the older file that this one does not have. */
  const [goneColumns, setGoneColumns] = useState<string[]>([]);
  /** The work as it was before the file changed, until the person says what the columns that are gone are called now. */
  const [unnamed, setUnnamed] = useState<{ saved: SavedSession; path?: string; kept: Preparation } | null>(null);
  /** The names that the person gave them. */
  const [calledNow, setCalledNow] = useState<Renames>({});
  const [autosaved, setAutosaved] = useState(false);
  const [switched, setSwitched] = useState<Switched | null>(null);
  /** The data were not in their place, and the app found them beside the thesis. */
  const [foundBeside, setFoundBeside] = useState(false);

  const form = useMemo(() => (data ? readChoices(data, choices) : null), [data, choices]);
  const key = keyOf(form?.request ?? null);
  const fresh = shown !== null && shown.key === key;
  const ran = outputs?.ran;
  /** Choices on the form that gave no result yet. */
  const hasUnrun = useMemo(() => {
    if (!data || !source || fresh || isBlank(choices)) return false;
    const asked = form?.request;
    if (!asked) return true;
    const wanted = keyOf({ ...asked, token: "" });
    const session = sessionOf(data, source, choices, preparation, false, false);
    return !ran?.some((made) => keyOf({ ...made.request, token: "" }) === wanted && isSameData(made.work, data) && isPreparedAlike(made, session));
  }, [data, source, fresh, choices, form, preparation, ran]);
  const updating = live && autoUpdate && key !== null && !fresh && key !== failed;

  const showResult = fresh || updating;
  const snapshot = useCallback(
    () => (data && source ? sessionOf(data, source, choices, preparation, showResult, autoUpdate) : null),
    [data, source, choices, preparation, showResult, autoUpdate],
  );

  const choicesNow = useRef(choices);
  choicesNow.current = choices;
  const latestKey = useRef(key);
  latestKey.current = key;
  // Goes up when results asked for earlier no longer belong on the page.
  const round = useRef(0);
  const sink = useRef(outputs);
  sink.current = outputs;

  /** The data as the backend knows it, also between a save and the next drawing of the page. */
  const open = useRef<{ token: string; preparation: Preparation; file: number; data: DatasetSummary | null; source: DataSource | null }>({ token: "", preparation: NO_PREPARATION, file: 0, data: null, source: null });
  const saving = useRef<Promise<unknown>>(Promise.resolve());

  const shelf = (change: (now: DataShelf) => DataShelf = (now) => now) => sink.current?.onShelf?.(change) ?? NO_SHELF;
  /** Two exports of one result name the same data. */
  const nameNow = () => openOf(shelf())?.name ?? undefined;
  const dataName = nameNow();
  const named = (result: DataAnalysisResult): DataAnalysisResult => (nameNow() ? { ...result, dataName: nameNow() } : result);
  /** The place of data that the person did not choose on this computer, and that would mean a sign-in to another one. */
  const farPlace = (saved: SavedSession | null | undefined, thesis = sink.current?.thesis) => (saved?.source.type === "file" && isFar(saved.source, thesis) && sink.current?.knows?.(saved.source.path) === false ? saved.source.path : null);

  /** What is open goes to its place in the list before something else is opened, so nothing done in it is lost. */
  const park = () => {
    const work = snapshot() ?? offer ?? null;
    return shelf((now) => parked(now, work));
  };

  const naming = useRef(named);
  naming.current = named;

  const startOver = () => {
    round.current += 1;
    setReopened(false);
    setShown(null);
    setLive(false);
  };

  /** What the thesis gave to this form at its beginning. */
  const begun = useRef(analysisStart());
  const change = (patch: Partial<Choices>) => {
    // The same analysis from the list again is a new one only when the thesis says something else now that matters to it.
    const start = analysisStart();
    const next = { ...choices };
    if (choices.levels === begun.current.levels) next.levels = start.levels;
    if (choices.manySamples === begun.current.manySamples) next.manySamples = start.manySamples;
    if (choices.level === begun.current.level) next.level = start.level;
    const same = patch.kind === choices.kind;
    const another = patch.kind !== undefined && (!same || JSON.stringify(readDetails(next)) !== JSON.stringify(readDetails(choices)));
    if (another) {
      startOver();
      begun.current = start;
    }
    if (patch.kind) setPicking(false);
    // A smallest difference is in the units of one result, so it does not go to another.
    const other = (["kind", "outcome"] as const).some((k) => patch[k] !== undefined && patch[k] !== choices[k]);
    // Other groups can be the same people, so an answer about the groups before says nothing about them.
    // Where no groups were chosen yet, the answer came first and waits for them.
    const hadGroups = Boolean(choices.group || choices.second);
    const regrouped = hadGroups && (["group", "second"] as const).some((k) => patch[k] !== undefined && patch[k] !== choices[k]);
    const recrossed = regrouped || Boolean(choices.outcome && patch.outcome !== undefined && patch.outcome !== choices.outcome);
    setChoices((prev) => ({ ...prev, ...(regrouped && { paired: null }), ...(recrossed && { askedTwice: null }), ...(other && { matters: "", event: "" }), ...(another && (same ? { levels: next.levels, manySamples: next.manySamples, level: next.level } : { ...OF_ONE_QUESTION, ...start })), ...patch }));
    setAiDraft(null);
    setError(null);
    setStopped(null);
    setFailed(null);
    setSaved(false);
  };

  /** The columns of the question before, for whoever wants them again. */
  const [before, setBefore] = useState<{ file: string; keys: string[] } | null>(null);
  /** Another analysis from a list. Once the question before has its answer, its columns are not taken along without a word. */
  const askNew = (patch: Partial<Choices> & Pick<Choices, "kind">) => {
    const isAnswered = shown !== null && patch.kind !== choices.kind;
    if (isAnswered && data && choices.chosen.length > 0) setBefore({ file: data.sha256, keys: choices.chosen });
    change({ others: [], ...(isAnswered && { chosen: [] }), ...patch });
    setGuiding(true);
  };

  /** The main analysis that R works on. `left`: newer choices took its place, so what it gives belongs nowhere. `stopped`: the person pressed Stop. */
  const running = useRef<{ key: string; how: "new" | "again" | "update"; left: boolean; stopped: boolean; round: number } | null>(null);
  /** A run for a new result in the list was left for newer choices, whose result takes its place there. It holds the round of that run, for another question owes nothing. */
  const owed = useRef<number | null>(null);
  /** What R gave for each request. The same request gives the same numbers, so going back to earlier choices waits for nothing. */
  const remembered = useRef(new Map<string, DataAnalysisResult>());

  const stop = useCallback(() => {
    if (running.current) running.current.stopped = true;
    return stopNow();
  }, [stopNow]);

  const execute = useCallback(async (request: DataAnalysisRequest, how: "new" | "again" | "update", work: SavedSession | null) => {
    const asked = keyOf(request)!;
    const mine = round.current;
    const run = { key: asked, how, left: false, stopped: false, round: mine };
    running.current = run;
    setGuiding(false);
    setReopened(false);
    const back = keepPlace();
    const name = begin();
    setBusy("run");
    setError(null);
    setStopped(null);
    setAiDraft(null);
    setSaved(false);
    const halted = () => {
      setStopped("run");
      // An automatic update waits for the next change, also when the choices changed since.
      setFailed(latestKey.current);
    };
    try {
      // Whoever presses Run wants R to work.
      const raw = (how === "update" && remembered.current.get(asked)) || (await api.runDataAnalysis(request, name));
      if (mine !== round.current) return;
      if (run.left) return run.stopped ? halted() : undefined;
      owed.current = null;
      remembered.current.delete(asked);
      remembered.current.set(asked, raw);
      if (remembered.current.size > REMEMBERED) remembered.current.delete(remembered.current.keys().next().value!);
      const result = naming.current(raw);
      setShown({ key: asked, result });
      if (request.analysis !== "answer_signs") setMain({ request, result, work });
      setLive(true);
      if (work) sink.current?.onStep?.("run", work, { request, result });
      sink.current?.onResult(result, how, work && { work, request: { ...request, token: "" }, followUp: null });
    } catch (e) {
      if (run.left && !run.stopped) return;
      if (run.left || isStopped(e)) return halted();
      // A failure belongs to its own choices only.
      if (mine !== round.current || latestKey.current !== asked) return;
      setFailed(asked);
      setError(e);
    } finally {
      running.current = null;
      // The result in the list that a new run would have made is still to come.
      if (run.left && run.how === "new" && mine === round.current) owed.current = mine;
      setBusy(null);
      back();
    }
  }, [begin]);

  const request = form?.request ?? null;
  /** The same choices give the same numbers, so pressing Run again does not make a second result. */
  const run = () => (request ? execute(request, fresh ? "again" : "new", snapshot()) : undefined);

  /** Runs something about the result on the page and keeps the outcome with it. */
  const followUp = async (kind: FollowUpKind, question?: AnalysisQuestion, shake?: ShakeRecord): Promise<boolean> => {
    if (!request || !key || !fresh) return false;
    const wanted: DataAnalysisRequest = { ...request, analysis: kind, question, ...(shake && { shake }) };
    const asked = keyOf(wanted)!;
    const last = followUps[kind];
    if (last?.key === asked && last.result) return true;
    const mine = round.current;
    const work = snapshot();
    const settle = (outcome: Partial<FollowUp>) => setFollowUps((all) => ({ ...all, [kind]: { about: key, key: asked, result: null, error: null, ...outcome } }));
    const name = begin();
    setBusy(kind);
    setStopped(null);
    setFollowUps((all) => ({ ...all, [kind]: all[kind] && { ...all[kind], error: null } }));
    try {
      const raw = await api.runDataAnalysis(wanted, name);
      const result = named(raw);
      if (mine !== round.current || latestKey.current !== key) return false;
      settle({ result });
      sink.current?.onResult(result, "beside", work && { work, request: { ...wanted, token: "" }, followUp: { kind, question: question ?? null, ...(shake && { shake }) } });
      return true;
    } catch (error) {
      if (isStopped(error)) setStopped(kind);
      else if (mine === round.current) settle({ error });
      return false;
    } finally {
      setBusy(null);
    }
  };
  /** Asks about two values of one of the factors. */
  const ask = (question: AnalysisQuestion) => followUp("ask", question);
  /** Tests the regression on people it has not seen. */
  const predict = () => followUp("prediction");
  /** Tries the main analysis in every other defensible way, once its reason is written. */
  const shake = (wanted: ShakeRecord) => followUp("shake", undefined, wanted);
  /** Asks whether the regression suits the data, and whether one person turns it. */
  const checkUp = () => followUp("checkup");
  /** Repeats the main analysis without these rows of the file. The data themselves stay as they are. */
  const compareWithout = async (rows: number[]) => {
    if (!main || !key || !fresh) return;
    const mine = round.current;
    const name = begin();
    setBusy("without");
    setStopped(null);
    setApart(null);
    try {
      const raw = await api.runDataAnalysis({ ...main.request, leaveOut: rows }, name);
      const result = named(raw);
      if (mine !== round.current || latestKey.current !== key) return;
      setApart({ main, about: key, result, error: null });
      sink.current?.onResult(result, "beside", main.work && { work: main.work, request: { ...main.request, token: "", leaveOut: rows }, followUp: null, leaveOut: rows });
    } catch (error) {
      if (isStopped(error)) setStopped("without");
      else if (mine === round.current) setApart({ main, about: key, result: null, error });
    } finally {
      setBusy(null);
    }
  };
  /** The same analysis for these groups of one column, one after another. Each result stands in the list by itself. */
  const runGroups = async (column: string, texts: string[], onDone: (text: string, error: unknown) => void) => {
    if (!request) return;
    const [mine, work] = [round.current, snapshot()];
    const name = begin();
    setBusy("groups");
    setStopped(null);
    try {
      for (const text of texts) {
        const wanted: DataAnalysisRequest = { ...request, only: { column, text, groups: texts.length } };
        try {
          const result = named(await api.runDataAnalysis(wanted, name));
          if (mine !== round.current) return;
          sink.current?.onResult(result, "beside", work && { work, ...ofRun(wanted, result), followUp: null });
          onDone(text, null);
        } catch (error) {
          if (isStopped(error)) return setStopped("groups");
          if (mine !== round.current) return;
          onDone(text, error);
        }
      }
    } finally {
      setBusy(null);
    }
  };
  const beside = fresh && apart?.about === key && apart.main === main ? apart : null;

  const analysePublished = async (request: PublishedRequest) => {
    const mine = typed.current;
    const name = begin();
    setBusy("published");
    setStopped(null);
    setPublishedError(null);
    try {
      const result = await api.analysePublished(request, name);
      if (mine !== typed.current) return;
      setPublishedResult(result);
      // No file stands behind typed numbers.
      sink.current?.onResult(result, "beside", null);
    } catch (e) {
      if (isStopped(e)) return setStopped("published");
      if (mine !== typed.current) return;
      setPublishedResult(null);
      setPublishedError(e);
    } finally {
      setBusy(null);
    }
  };

  /** An outcome belongs to the result it was asked about. */
  const about = (kind: FollowUpKind) => (fresh && followUps[kind]?.about === key ? followUps[kind] : undefined);

  useEffect(() => {
    // Nobody waits any more for a calculation of choices that were changed since, also when the page shows the result of the new ones already.
    const old = busy === "run" ? running.current : null;
    // What belongs to another question than the one on the page is dropped in any case.
    const useless = old && (old.round !== round.current || (live && autoUpdate && (updating || fresh) && old.key !== key));
    if (!old || old.left || !useless) return;
    const timer = setTimeout(() => {
      old.left = true;
      // If it cannot be stopped it goes on to its end, and what it gives is dropped.
      stopNow().catch(() => {});
    }, UPDATE_DELAY);
    return () => clearTimeout(timer);
  }, [busy, live, autoUpdate, updating, fresh, key, choices.kind, stopNow]);

  useEffect(() => {
    // While the data are being prepared, nobody sees the result.
    if (!updating || !request || busy !== null || tab !== "analyse") return;
    const timer = setTimeout(() => execute(request, owed.current === round.current ? "new" : "update", snapshot()), UPDATE_DELAY);
    return () => clearTimeout(timer);
  }, [updating, request, busy, tab, execute, snapshot]);

  const adopt = (opened: DatasetSummary, from: DataSource, next: Choices = NO_CHOICES, prepared: Preparation = NO_PREPARATION, back?: HistoryStep, into?: EntryName) => {
    const work = sessionOf(opened, from, next, prepared, false, autoUpdate);
    forgetPlaces();
    shelf((now) => withOpen(now, work, into));
    sink.current?.onStep?.(back ? "back" : "open", work, back && { title: back.title });
    setSwitched(null);
    setFoundBeside(false);
    startOver();
    open.current = { token: opened.token, preparation: prepared, file: open.current.file + 1, data: opened, source: from };
    setMain(null);
    setData(opened);
    setSource(from);
    setChoices(next);
    begun.current = { levels: next.levels, manySamples: next.manySamples, level: next.level };
    setPreparation(prepared);
    setLostSteps([]);
    // A file that was just opened stays on the page where it was opened. Work that comes back goes on with its analysis.
    if (next !== NO_CHOICES && !went.current) showTab("analyse");
    // Work that never came to an analysis begins with the list again.
    setPicking(isBlank(next));
    setLook(null);
    setMeasuring(null);
    setOffer(null);
    setFileChanged(false);
    setUnnamed(null);
    setFailed(null);
    setAiDraft(null);
    setSaved(false);
  };

  /** `stay`: the person works on the page of the data, and the file does not take them away from it. */
  const opening = async (work: () => Promise<void>, stay = false) => {
    went.current = stay;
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

  /** Without `as.reading` a file is read as it was before, or as the app proposes. */
  const previewOf = (path: string, as: ReadAs): Promise<DatasetLook> => {
    const read = (reading: Reading | null) => api.previewDataset(path, { ...as, reading });
    const before = readBefore(shelf(), path, as.sheet);
    // `null` is a decision too: the first row holds the names.
    if (as.reading !== undefined) return read(before ? as.reading : asNew(as.reading));
    return before ? readAsBefore(read, before.work) : read(NEW_FILE);
  };
  const olderThan = (path: string, seen: DatasetLook) => lookForOlder(shelf(), path, seen, (work) => farPlace(work) === null);
  /** The work whose file is gone, while the page asks what `path` is. */
  const goneFor = (path: string) => (look?.path === path && look.older?.missing ? look.older.entry : null);
  /**
   * A file that is shown for one that is gone. The names, the side of the table and the commas stand where they stood in the older one, if its
   * columns are found that way. Its letters are its own.
   */
  const shownFor = async (entry: DataEntry, path: string, sheet?: string | null): Promise<{ path: string; summary: DatasetLook; older: Older }> => {
    const anew = await previewOf(path, sheet ? { sheet } : {});
    const asOlder = await readAsBefore((reading) => api.previewDataset(path, { sheet: anew.sheet, encoding: anew.encoding, reading }), entry.work).catch(() => null);
    const [a, b] = [asOlder && insteadOf(entry, asOlder), insteadOf(entry, anew)];
    const found = asOlder !== null && a!.missing!.length < entry.work.columns.length && a!.missing!.length <= b.missing!.length;
    if (found) return { path, summary: asOlder, older: { ...a!, asOlder: true } };
    // The core opens only what was looked at last.
    return { path, summary: asOlder ? await previewOf(path, { sheet: anew.sheet }) : anew, older: b };
  };
  const showing = (path: string, read: () => Promise<DatasetLook>) =>
    opening(async () => {
      const summary = await read();
      // Other letters or another row of the same file: the question stays about the same work.
      const gone = goneFor(path);
      setLook({ path, summary, older: gone ? insteadOf(gone, summary) : await olderThan(path, summary) });
    });
  /** Shows a file before it is used. */
  const lookAt = (path: string, as: ReadAs = {}) => {
    const gone = goneFor(path);
    if (gone && as.encoding === undefined && as.reading === undefined) return opening(async () => setLook(await shownFor(gone, path, as.sheet)));
    return showing(path, () => previewOf(path, as));
  };
  /** Shows the table on its other side: as it was read when it stood so before, or as a new one, whose names are looked for again. */
  const turnRound = (path: string, { sheet, encoding, reading }: Pick<DatasetSummary, "sheet" | "encoding" | "reading">) =>
    showing(path, () => {
      const turned = !reading?.turned;
      const read = (how: Reading | null) => api.previewDataset(path, { sheet, encoding, reading: how });
      const before = readBefore(shelf(), path, sheet, turned);
      return before ? readAsBefore(read, before.work) : read({ ...NEW_FILE, decimalComma: reading?.decimalComma ?? false, ...(turned && { turned }) });
    });

  /** A file that is in the list already comes back with what was done in it. */
  const openOrReturn = async (path: string, seen: DatasetLook, before?: DataEntry) => {
    const source: DataSource = { type: "file", path };
    const { sheet, encoding, reading } = seen;
    const now = park();
    const left = openOf(now);
    const known = before ?? entryFor(now, { source, sheet, encoding, reading });
    if (known) {
      // The page showed what its columns are called, so they are called that now.
      await resume({ ...known.work, reading: reading ?? undefined, showResult: false }, { into: known });
      if (isPrepared(known.work)) setSwitched({ what: "returned", name: nameOf(known), original: null });
    } else adopt(await api.openPreviewedDataset(seen.token), source);
    if (left && left.id !== known?.id && left.work.source.type === "file" && samePlace(left.work.source.path, path)) sink.current?.onLeft?.(left.id);
  };

  const openLooked = () =>
    opening(async () => {
      if (look) await openOrReturn(look.path, look.older?.asOlder ? await previewOf(look.path, { sheet: look.summary.sheet }) : look.summary);
    }, true);

  /** The file that is looked at takes the place of the older one, with every decision and result that belongs to it. */
  const openAsNewer = () =>
    opening(async () => {
      if (look?.older) await takeOver(look.older.entry.id, look.path, look.summary);
    }, true);
  const takeOver = async (id: string, path: string, summary: DatasetLook) => {
    const entry = park().all.find((e) => e.id === id);
    if (!entry) return;
    const { sheet, encoding } = summary;
    await resume({ ...entry.work, source: { type: "file", path }, sheet, encoding, reading: readingOf(entry.work, summary), showResult: false }, { into: entry });
    const now = openOf(shelf())?.work;
    if (!now) return;
    const move = movedTo(entry.work, now, summary.sheets);
    shelf((s) => ({ ...s, all: s.all.map((e) => (move(e.work) === e.work ? e : { ...e, work: { ...move(e.work), fileName: now.fileName } })) }));
    sink.current?.onNewer?.(move, path);
  };

  /** Opens a file at once. One with several sheets, or with something that only the person can decide, waits to be looked at first. */
  const openAt = async (path: string): Promise<"opened" | "look" | "failed"> => {
    let waits = false;
    const fine = await opening(async () => {
      const summary = await previewOf(path, {});
      const older = await olderThan(path, summary);
      waits = older !== null || summary.sheets.length > 1 || (!readBefore(shelf(), path, null) && (!isPlain(summary) || summary.noticed.below.length > 0));
      if (waits) setLook({ path, summary, older });
      else await openOrReturn(path, summary);
    }, true);
    return !fine ? "failed" : waits ? "look" : "opened";
  };

  const cancelLook = () => {
    setLook(null);
    setMeasuring(null);
    setError(null);
  };

  /** A table for one more measurement, read as the first one was, so that the same questions have the same names. */
  const timeFrom = async (path: string, sheet: string | null, name: string, first: Reading | null): Promise<Time> => {
    const before = readBefore(shelf(), path, sheet);
    if (before) return { ...timeOf(before.work, name)! };
    const seen = await api.previewDataset(path, { sheet, reading: { ...NEW_FILE, ...(first?.turned && { turned: true }) } });
    return { path, sheet: seen.sheet, encoding: seen.encoding, reading: readingOf({ reading: first }, seen) ?? null, name, by: null };
  };
  /** Opens the page where measurements are put together: with the open data, or with an entry that was made there before. */
  const measure = (names: string[], entry?: DataEntry) => {
    const work = snapshot() ?? offer ?? null;
    // What was decided about the first measurement goes on for all of them, so it has to be in the list.
    park();
    const first = work && timeOf(work, names[0]);
    if (entry?.combined && entry.work.source.type === "file") {
      const { times, keepApart, repeated, once, sha256 } = entry.combined;
      setMeasuring({ how: { times, keepApart, repeated, once, same: [] }, into: { id: entry.id, path: entry.work.source.path, sha256 } });
    } else if (first) setMeasuring({ how: measuringOf([first]), into: null });
    setLook(null);
    setError(null);
  };
  /** The file that is looked at is another measurement of the people in the older one, or has one in each of its sheets. */
  const measureLooked = (names: string[]) =>
    opening(async () => {
      if (!look) return;
      const { path, summary, older } = look;
      const { sheet, encoding, sheets } = summary;
      park();
      const old = older && timeOf(older.entry.work, names[0]);
      const reading = summary.reading ?? null;
      const times = old
        ? [old, { path, sheet, encoding, reading: readingOf(older.entry.work, summary) ?? null, name: names[1], by: null }]
        : [{ path, sheet: sheets[0], encoding, reading: sheet === sheets[0] ? reading : null, name: names[0], by: null }];
      if (!old && sheet !== sheets[0]) times[0] = await timeFrom(path, sheets[0], names[0], reading);
      if (!old) times.push(await timeFrom(path, sheets[1], names[1], times[0].reading));
      setMeasuring({ how: measuringOf(times), into: null });
      setLook(null);
    }, true);

  /** Writes the new file and opens it. What was decided about the answers of one measurement goes on for all of them. */
  const combine = (how: Combining, dest: string, seen: string[], starts: (data: DatasetSummary, combined: Combined) => Pick<Switched, "pair" | "left">) =>
    opening(async () => {
      const into = measuring?.into ?? null;
      const { sha256, combined } = await api.combineMeasurements(how, dest, seen);
      const now = park();
      const source: DataSource = { type: "file", path: dest };
      // A file that the thesis has already keeps what was done in it.
      const known = now.all.find((e) => e.id === into?.id) ?? now.all.find((e) => e.from === null && e.work.source.type === "file" && samePlace(e.work.source.path, dest));
      if (known) {
        await resume({ ...known.work, source, showResult: false }, { path: dest, into: known });
        const work = openOf(shelf())?.work;
        if (work && into && !samePlace(into.path, dest)) sink.current?.onNewer?.(movedTo(known.work, work, []), dest);
      } else {
        // The questions of SPSS files stand in the new one too, each with the name of its measurement.
        const labelNames = how.times.some((t) => t.reading?.labelNames);
        const opened = await api.openDataset(dest, { reading: asNew(labelNames ? { header: null, decimalComma: false, labelNames } : null) });
        const works = how.times.map((t) => entryFor(now, { ...t, source: { type: "file", path: t.path } })?.work);
        const at = works.findIndex((w) => w && isPrepared(w));
        const wanted = at < 0 ? NO_PREPARATION : carry(works[at]!, at, combined.columns, how.times.map((t) => t.name), opened);
        const { data: prepared, preparation: kept, lost } = await replay(opened, wanted);
        adopt(prepared, source, NO_CHOICES, kept);
        setLostSteps(lost);
      }
      const entry = openOf(shelf());
      if (!entry) return;
      shelf((s) => withCombined(s, entry.id, keptOf(how, combined, sha256)));
      setSwitched({ what: "combined", name: nameOf(entry), original: null, ...(open.current.data && starts(open.current.data, combined)) });
    }, true);

  const openSheet = (sheet: string) =>
    opening(async () => {
      if (source?.type !== "file") return;
      const { path } = source;
      const before = readBefore(park(), path, sheet);
      const read = (reading: Reading | null) => api.previewDataset(path, { sheet, encoding: data?.encoding, reading });
      const seen = await (before ? readAsBefore(read, before.work) : read(NEW_FILE));
      // The person decides how a new table is read, if there is something to decide.
      if (before || isPlain(seen)) await openOrReturn(path, seen, before);
      else setLook({ path, summary: seen, older: null });
    }, true);

  const openSample = (locale: "ar" | "en") =>
    opening(async () => {
      park();
      adopt(await api.openSampleDataset(locale, asNew(null)), { type: "sample", locale });
    });

  /** Applies the person's decisions about the answers. */
  const applied = async (wanted: Preparation): Promise<unknown> => {
    // This save may have waited for another one, so the page that asked for it can be older than the data.
    const { data, source, preparation, token, file } = open.current;
    if (!data) return null;
    setBusy("prepare");
    try {
      const first = await api.prepareDataset(token, wanted);
      const waiting = lostSteps.filter((s) => !s.isSettled(wanted));
      const { data: prepared, preparation: next, lost } = await applyEach(first, wanted, waiting);
      // Another file was opened while the core worked. These are not its answers.
      if (open.current.file !== file) return null;
      setLostSteps(lost);
      open.current = { ...open.current, token: prepared.token, preparation: next, data: prepared };
      // Words that were mended, and another order, give the answers of their column new numbers.
      const mended = (["mends", "orders"] as const).some((part) => JSON.stringify(preparation[part] ?? []) !== JSON.stringify(next[part] ?? []));
      const follow = (now: Choices) => keepKnown(mended ? followWords(now, chosenWords(now, data), prepared, preparation.mends, next.mends) : now, prepared);
      setData(prepared);
      setMain(null);
      setPreparation(next);
      setChoices(follow);
      if (source) sink.current?.onStep?.("prepare", sessionOf(prepared, source, follow(choicesNow.current), next, false, autoUpdate));
      setAiDraft(null);
      setError(null);
      setFailed(null);
      setSaved(false);
      return null;
    } catch (e) {
      return e;
    } finally {
      setBusy(null);
    }
  };

  /** One save after another. Returns the problem, or null when it worked. */
  const inTurn = (wanted: (now: Preparation) => Preparation): Promise<unknown> => {
    const { file } = open.current;
    const job = saving.current.then(async () => {
      const { preparation: now, file: still } = open.current;
      // Another file may have been opened while an earlier save was running.
      if (still !== file) return null;
      try {
        return await applied(wanted(now));
      } catch (e) {
        // The saves after this one go on.
        return e;
      }
    });
    saving.current = job;
    return job;
  };
  /** Puts all decisions in place of the ones that are there. */
  const prepare = (wanted: Preparation) => inTurn(() => wanted);
  /**
   * Changes one part of the decisions. Some saves come late, because R looks at the answers first, and what the person
   * decided meanwhile stays.
   */
  const prepareWith = (part: (now: Preparation) => Partial<Preparation>) => inTurn((now) => ({ ...now, ...part(now) }));
  /** Saves the codes of written answers. An empty set removes them. */
  const saveThemes = (set: ThemeSet, words: Preparation["words"]) => prepareWith((now) => ({ themes: placeSet(now.themes ?? [], set), words }));

  /** Fills the form with a complete example and runs it, as one press of a button. */
  const runExample = (example: Choices) => {
    if (!data) return;
    startOver();
    change(example);
    const next = readChoices(data, example).request;
    if (next) execute(next, "new", source && sessionOf(data, source, { ...choices, ...example }, preparation, true, autoUpdate));
  };

  /** What a plan of these analyses fixes: the data as they are prepared now, and what R will be asked. null for one that is not ready. */
  const planned = (steps: Choices[]): { work: SavedSession; asked: (Asked | null)[] } | null => {
    const { data, source, preparation } = open.current;
    if (!data || !source) return null;
    const asked = steps.map((step) => {
      const { request } = readChoices(data, step);
      return request && withoutToken(request);
    });
    return { work: sessionOf(data, source, NO_CHOICES, preparation, true, autoUpdate), asked };
  };

  /** Runs several analyses one after another. Each result is an entry of its own, and the form stays as it is. */
  const runSteps = async (steps: Choices[], on: { start: (place: number) => void; end: (place: number, outcome: { itemId: string | null } | { error: unknown }) => void; stopped: () => boolean }) => {
    // The data may have been prepared a moment ago, before the page was drawn again.
    const { file, data, source, preparation } = open.current;
    if (!data || !source) return;
    // Another file, or no file, was opened while R worked.
    const left = () => open.current.file !== file;
    const name = begin();
    setBusy("run");
    try {
      for (const [place, step] of steps.entries()) {
        if (on.stopped() || left()) break;
        const wanted = readChoices(data, step).request;
        if (!wanted) continue;
        on.start(place);
        try {
          const raw = await api.runDataAnalysis(wanted, name);
          if (left()) break;
          const result = named(raw);
          const work = sessionOf(data, source, step, preparation, true, autoUpdate);
          sink.current?.onStep?.("run", work, { request: wanted, result });
          const entry = sink.current?.onResult(result, "beside", { work, request: { ...wanted, token: "" }, followUp: null });
          on.end(place, { itemId: typeof entry === "string" ? entry : null });
        } catch (error) {
          on.end(place, { error });
          if (isStopped(error)) break;
        }
      }
    } finally {
      setBusy(null);
    }
  };

  /** Continues the saved work, optionally with the file at another place. `stay`: on the page of the data. */
  const restore = (path?: string, stay = false) =>
    opening(async () => {
      if (!offer) return;
      const into = entryFor(shelf(), offer);
      // The file is not in its place. Only the person knows whether another one is its newer version.
      if (path && into && offer.source.type === "file" && !samePlace(path, offer.source.path)) {
        // Read as the older one was, it can be the same table. If not, those rules say nothing about it, and it is read as any file.
        const before = await readAsBefore((reading) => api.previewDataset(path, { sheet: offer.sheet, encoding: offer.encoding, reading }), offer).catch(() => null);
        if (!before || !sameContents(offer, before)) {
          const shown = await shownFor(into, path, before?.sheet);
          // The same table with other letters or under another sheet name: everything that was read from the older file follows it.
          return sameContents(offer, shown.summary) ? takeOver(into.id, path, shown.summary) : setLook(shown);
        }
      }
      await resume(offer, { path, into });
    }, stay);

  /** Opens a file that saved work was made from, as it was read then. A thesis can have moved together with its data, so they are looked for beside it. */
  const openAgain = async (path: string, saved: SavedSession, search: boolean) => {
    let opened: DatasetSummary;
    try {
      opened = await readAsBefore((reading) => api.openDataset(path, { ...saved, reading }), saved);
    } catch (e) {
      const { thesis } = sink.current ?? {};
      const near = thesis && thesis.replace(/[^\\/]+$/, "") + (path.split(/[\\/]/).pop() ?? "");
      if (!search || !near || samePlace(near, path) || !String(e).includes("|file_not_found|")) throw e;
      const seen = await api.previewDataset(near, saved).catch(() => null);
      // Another file under the same name is for the person to judge.
      if (!seen || !sameContents(saved, seen)) throw e;
      return { opened: await api.openPreviewedDataset(seen.token), near };
    }
    return { opened, near: null };
  };

  /** Reads the open file from the disk once more, after new answers came. What was decided stays. */
  const refresh = (change: Partial<SavedSession> = {}) =>
    opening(async () => {
      const work = snapshot();
      if (!work) return;
      const entry = openOf(park());
      await resume({ ...work, ...change, showResult: false }, { into: entry });
    }, true);
  // A decision that was made since would be lost by going back to the work from before.
  const isOpen = unnamed !== null && unnamed.kept === preparation;
  const otherNamed = useMemo(() => (isOpen && data ? otherNames(unnamed.saved, data) : null), [isOpen, unnamed, data]);
  /** The person knows the columns that are gone under other names, or, without names, that they are other questions. */
  const nameColumns = async (names: Renames | null) => {
    if (!unnamed || !names) return setUnnamed(null);
    const { saved, path } = unnamed;
    await opening(async () => {
      await resume({ ...calledAs(saved, names), showResult: false }, { path, into: openOf(park()) });
      setUnnamed(null);
      setCalledNow((all) => ({ ...all, ...names }));
    }, true);
  };
  /** Calls the columns of an SPSS file by their questions, or by their short names. */
  const nameByQuestions = (labelNames: boolean) => refresh({ reading: { header: null, decimalComma: false, ...data?.reading, labelNames } });

  const resume = async (saved: SavedSession, { path, back, into }: { path?: string; back?: HistoryStep; into?: EntryName } = {}) => {
    const from: DataSource = path ? { type: "file", path } : saved.source;
    const { opened, near } = from.type === "file" ? await openAgain(from.path, saved, path === undefined) : { opened: await api.openSampleDataset(from.locale, saved.reading ?? null), near: null };
    const same = isSameData(saved, opened);
    const { data: prepared, preparation: kept, lost } = await replay(opened, same ? (saved.preparation ?? NO_PREPARATION) : movePreparation(saved, opened));
    const chosen = same ? saved.choices : moveChoices(saved, opened);
    // The same answers can have other numbers in another file, or when a decision about them was lost.
    const next = keepKnown(same && lost.length === 0 ? chosen : followWords(chosen, same ? (saved.said ?? {}) : moveWords(saved.said ?? {}, keyMover(saved, opened)), prepared), prepared);
    const place: DataSource = near ? { type: "file", path: near } : from;
    adopt(prepared, place, next, kept, back, into);
    const { source: old } = saved;
    if (same && old.type === "file" && place.type === "file" && !samePlace(old.path, place.path)) {
      shelf((now) => withPlace(now, old.path, place.path));
      sink.current?.onMoved?.(old.path, place.path, saved.sha256);
      setFoundBeside(near !== null);
    }
    const rows = saved.preparation?.excluded?.flatMap((e) => (e.type === "rows" ? e.rows : [])) ?? [];
    setLostSteps(lost.map((s) => (s.what === "rows" ? { ...s, detail: rows.join("، ") } : s)));
    setAutoUpdate(saved.autoUpdate);
    setFileChanged(!same);
    const names = fileColumnNames(opened);
    setGoneColumns(saved.columns.filter((name) => !names.includes(name)));
    setUnnamed(same ? null : { saved, path, kept });
    // The person had already run exactly this on exactly this file.
    const again = same && lost.length === 0 && saved.showResult ? readChoices(prepared, next).request : null;
    if (again) await execute(again, back ? "new" : "update", sessionOf(prepared, place, next, kept, true, saved.autoUpdate));
  };

  /** Opens the data that an output file belongs to. Its results are in the list already, so nothing runs. `thesis`: the file that was opened a moment ago. */
  const continueWith = async (saved: SavedSession, id: string | null = null, stay = false, thesis?: string) => {
    wait(saved, id);
    // The page shows the place, and the person decides.
    if (farPlace(saved, thesis)) return false;
    return opening(() => resume({ ...saved, showResult: false }, { into: shelf().all.find((e) => e.id === id) ?? entryFor(shelf(), saved) }), stay);
  };

  /** The data wait on the page until the person goes on with them. */
  const wait = (saved: SavedSession, id: string | null) => {
    const work = { ...saved, showResult: false };
    // A copy has the file of its original, so the list has to know which of them waits.
    shelf((now) => ({ ...now, open: id }));
    setSwitched(null);
    // If the file cannot be found, the page asks where it is.
    setData(null);
    setOffer(work);
    // After a restart this work waits, and not the one before it.
    keep(work);
  };

  /** Goes to other work, and leaves what is open in its place in the list. */
  const openWork = (saved: SavedSession, id?: string | null) => {
    const now = park();
    const entry = now.all.find((e) => e.id === id) ?? entryFor(now, saved);
    // Its entry is newer than any copy of the work somewhere else.
    return continueWith(entry?.work ?? saved, entry?.id ?? null);
  };
  /**
   * Puts the choices of an earlier result on the form again, on its data as they are prepared now. The result itself stays
   * as it is, and the next run gives another one. Returns whether the result stands beside its choices.
   */
  const reopen = async ({ id, made, result, aiDraft }: Pick<AnalysisItem, "id" | "result" | "aiDraft"> & { made: Made }, isOpen: boolean): Promise<"shown" | "opened" | "waiting"> => {
    // What R works on belongs to the choices that are on the page.
    if (busy !== null) return "waiting";
    later.current = null;
    // Choices that did not run yet become a step of the history, so nothing of them is lost.
    const unrun = hasUnrun ? snapshot() : null;
    if (unrun) sink.current?.onStep?.("choices", unrun);
    const list = park();
    const entry = list.all.find((e) => e.id === made.entry?.id) ?? entryFor(list, made.work);
    if (!isOpen && !(await openWork(made.work, entry?.id))) {
      const waiting = shelf().open;
      // Work that has no place in the list cannot be told from other work, such as the sample.
      if (waiting !== null) later.current = { item: { id, made, result, aiDraft }, id: waiting };
      return "waiting";
    }
    const { data: now, source: from, preparation: today } = open.current;
    if (!now || !from) return "waiting";
    // Another version of the file can have its columns in other places.
    const known = isOpen ? choicesNow.current : entry && (isSameData(entry.work, now) ? entry.work.choices : moveChoices(entry.work, now));
    const session = sessionOf(now, from, known ?? NO_CHOICES, today, false, autoUpdate);
    const next = choicesAgain(made, session, now);
    startOver();
    setLook(null);
    setMeasuring(null);
    setChoices(next);
    begun.current = { levels: next.levels, manySamples: next.manySamples, level: next.level };
    setPicking(false);
    setGuiding(false);
    setReopened(true);
    setError(null);
    setStopped(null);
    setFailed(null);
    setSaved(false);
    const { request } = readChoices(now, next);
    // An older version can have given other numbers for the same question.
    const isShown = request !== null && !canDiffer(result) && isSameData(made.work, now) && isPreparedAlike(made, session) && keyOf({ ...request, token: "" }) === keyOf({ ...made.request, token: "" });
    setAiDraft(isShown ? aiDraft : null);
    if (isShown) {
      setShown({ key: keyOf(request)!, result });
      setMain({ request, result, work: made.work });
      sink.current?.onShownAgain?.(id);
    }
    return isShown ? "shown" : "opened";
  };
  /** A result whose choices were asked for while its file could not be found. They open once the file is there. */
  const later = useRef<{ item: Pick<AnalysisItem, "id" | "result" | "aiDraft"> & { made: Made }; id: string | null } | null>(null);
  useEffect(() => {
    const asked = later.current;
    if (!asked || !data || busy !== null) return;
    later.current = null;
    if (shelf().open === asked.id) void reopen(asked.item, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- Once, when the data are there.
  }, [data, busy]);
  const openEntry = async (id: string) => {
    const entry = park().all.find((e) => e.id === id);
    return entry ? continueWith(entry.work, id, true) : false;
  };

  /** A second working copy of the open data or of another entry. The file itself is not copied. */
  const duplicate = async (id: string, name: string, clean: boolean) => {
    const now = park();
    const original = now.all.find((e) => e.id === id);
    if (!original) return;
    const work: SavedSession = { ...original.work, showResult: false, ...(clean && { preparation: NO_PREPARATION, choices: NO_CHOICES }) };
    const made = withCopy(now, id, name, work);
    let opened: boolean;
    if (now.open === id && data && source) {
      // The answers are in memory already.
      opened = await opening(async () => {
        const plain = clean ? await api.prepareDataset(open.current.token, NO_PREPARATION) : data;
        shelf(() => made.shelf);
        adopt(plain, source, work.choices, work.preparation, undefined, { id: made.id, name });
      }, true);
    } else {
      shelf(() => made.shelf);
      opened = await continueWith(work, made.id, true);
    }
    if (opened) setSwitched({ what: "copied", name, original: id });
  };

  /** Returns to an earlier step. What is on the page now becomes a step too, so nothing is lost. */
  const goBackTo = (step: HistoryStep) => {
    const { what, work } = step;
    const now = snapshot();
    if (now) sink.current?.onStep?.("choices", now);
    const list = park();
    // A copy that was taken out of the list comes back with its name, and never into its original.
    const into = list.all.find((e) => e.id === step.entry?.id) ?? (step.entry?.name ? step.entry : entryFor(list, work));
    return opening(() => resume({ ...work, showResult: what === "run" || work.showResult, autoUpdate }, { back: step, into }));
  };

  // A new name of the data reaches the result on the page too.
  const result = useMemo(() => (showResult && shown ? { ...shown.result, dataName } : null), [showResult, shown, dataName]);

  const { keep, now: keepNow } = useKeeper((session: SavedSession | null) => api.saveAnalysisSession(session));

  /** Leaves the open data, for a thesis that has none yet. The file itself stays where it is. */
  const close = () => {
    startOver();
    later.current = null;
    forgetPlaces();
    typed.current += 1;
    open.current = { token: "", preparation: NO_PREPARATION, file: open.current.file + 1, data: null, source: null };
    setMain(null);
    setApart(null);
    setData(null);
    setSource(null);
    setLook(null);
    setMeasuring(null);
    setChoices(NO_CHOICES);
    begun.current = { levels: NO_CHOICES.levels, manySamples: NO_CHOICES.manySamples, level: NO_CHOICES.level };
    setPreparation(NO_PREPARATION);
    setLostSteps([]);
    setPicking(true);
    setFileChanged(false);
    setFailed(null);
    setAiDraft(null);
    setSaved(false);
    setPublished(NO_PUBLISHED);
    setPublishedResult(null);
    setPublishedError(null);
    forget();
  };

  const forget = () => {
    setOffer(null);
    setError(null);
    keep(null);
    void keepNow();
  };

  useEffect(() => {
    api
      .loadAnalysisSession()
      .then((raw) => setOffer((known) => (known === undefined ? readSession(raw) : known)))
      .catch(() => setOffer((known) => known ?? null));
  }, []);

  useEffect(() => {
    const session = snapshot();
    if (!session || offer !== null) return;
    setAutosaved(false);
    keep(session, setAutosaved);
  }, [snapshot, offer, keep]);

  const acceptDraft = (text: string | null, by?: DraftWriter, id?: string) => {
    setAiDraft(text);
    sink.current?.onDraft(text, by, id);
  };

  return {
    data,
    /** Where the open file is; empty for the sample, which is not a file on this computer. */
    path: source?.type === "file" ? source.path : "",
    source, look, form, choices, change, askNew, columnsBefore: before && before.file === data?.sha256 ? before.keys : [], error, setError, busy, setBusy, stop, progress, stopped, saved, setSaved, aiDraft, setAiDraft: acceptDraft,
    result, fresh, updating, autoUpdate, setAutoUpdate, run,
    ask, answer: about("ask")?.result ?? null, askError: about("ask")?.error ?? null,
    predict, predicted: about("prediction")?.result ?? null, predictError: about("prediction")?.error ?? null,
    shake, shaken: about("shake")?.result ?? null, shakeError: about("shake")?.error ?? null,
    checkUp, checkedUp: about("checkup")?.result ?? null, checkUpError: about("checkup")?.error ?? null,
    request, runGroups, main, compareWithout, without: beside?.result ?? null, withoutError: beside?.error ?? null,
    published, publishedResult, publishedError, analysePublished,
    /** The result of other numbers would be misleading beside the new ones. */
    setPublished: (next: PublishedDraft) => {
      typed.current += 1;
      setPublished(next);
      setStopped(null);
      setPublishedResult(null);
      setPublishedError(null);
    },
    runExample, planned, runSteps, startOver,
    lookAt, turnRound, openAt, openLooked, openAsNewer, cancelLook, measuring, setMeasuring, measure, measureLooked, timeFrom, combine, openSheet, openSample, offer: offer ?? null, restore, refresh, nameByQuestions, continueWith, farPlace: farPlace(offer), foundBeside, park, openWork, reopen, reopened, openEntry, duplicate, switched, setSwitched, goBackTo, snapshot, forget, close, fileChanged, goneColumns, otherNamed, nameColumns, calledNow, autosaved,
    preparation, prepare, prepareWith, saveThemes, lostSteps, tab, setTab, picking, setPicking, guiding, setGuiding, hasUnrun,
  };
}
