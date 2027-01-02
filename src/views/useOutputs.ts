import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api/client";
import { useKeeper } from "../keep";
import { getLook, keptLook, onLookChosen, takeLook } from "../look";
import { rememberThesis, samePlace } from "../recentTheses";
import type { DataAnalysisResult, JoinedRecord } from "../types/dataAnalysis";
import type { ScriptResult } from "../types/scripts";
import { NO_SHELF, hasNewWork, isGlance, openEntry, withPlace, type DataEntry, type DataShelf } from "./dataShelf";
import { NO_PREPARATION, inOrder, isObject, type Choices, type Made, type SavedSession } from "./analysisChoices";
import { isTable, resultOf, withChanges, withNewNumbers } from "./joinedFit";
import type { Renames } from "./repeat";
import { sameAnswer } from "./textEvidence";
import { NEW_CHAPTER, isLinked, type Chapter } from "./chapter";
import type { Viva } from "./viva";
import { NO_PAPERS, type Papers } from "./papers";
import type { Desk } from "./comments";
import { NO_BOARD, type PriorBoard } from "./priorStudies";
import { NO_WORDS, type ThesisWords } from "./thesisWords";
import { NOTHING_UNREAD, damagedIn, isFromNewerVersion, isOneQuestion, joinUnread, keptScript, keptSpss, questionOf, readOutputs, takesPlaceOf, withUnread, withoutRun, type AnalysisItem, type DraftWriter, type EarlierResult, type OutputFile, type OutputItem, type OutputsDraft } from "./outputs";
import { joinScreens, type SavedScreen, type UsedScreen } from "./ownMethod";
import { lock, testsNear, testsSeen, type LockedPlan, type PlanRecord } from "./planRecord";
import { asApproved, asFinished, asStopped, progressOf, restFor, withDataAt, withNames, withPlaces, withPlanned, withResult } from "./planRest";

const EMPTY: OutputsDraft = { items: [], liveId: null, path: null, savedAt: null, unsaved: false, work: null, workId: null, shelf: NO_SHELF, chapter: null, viva: {}, papers: NO_PAPERS, comments: [], prior: NO_BOARD, words: NO_WORDS, plans: [], screens: [], reported: {}, unread: NOTHING_UNREAD };

/** Two runs of the same thing on the same answers, whenever they ran. */
const sameRun = (a: { result: DataAnalysisResult; made: Made | null }, b: typeof a) => {
  const said = ({ result, made }: typeof a) => JSON.stringify([withoutRun(result), made?.request ?? null], inOrder);
  return said(a) === said(b);
};

/** The way back to the data changed, although the numbers did not. */
const movedData = (a: Made | null, b: Made | null) => {
  const place = (m: Made | null) => m && JSON.stringify([m.work.source, m.work.fileName, m.work.sheet, m.work.encoding, m.work.reading ?? null], inOrder);
  return place(a) !== place(b);
};

/** What an approval says about a plan. The rest is known by the list, or by the data that `work` describes. */
export type PlanToLock = Pick<LockedPlan, "from" | "by" | "template" | "request" | "hypotheses" | "analyses"> & {
  work: SavedSession;
  /** The proposal that was approved: the plan keeps its name. */
  id?: string;
  /** What is kept beside the plan until its analyses have run: the filled form of each of them. Without it, nothing goes on after a break. */
  toRun?: { choices: Choices[]; inChapter: boolean; /** Which hypotheses of the chapter it is about, when that is known already. */ places?: string[][]; /** For each analysis: the columns that each of its hypotheses alone asks about. */ own?: string[][][] };
  /** The unfinished plan that goes on in this one. */
  instead?: string;
};

/** Where the numbers that an entry had at a moment stand among its earlier ones; -1 when it has none from then. */
export const placeAt = ({ earlier }: { earlier?: EarlierResult[] }, at: string) => earlier?.findIndex((e) => e.replacedAt >= at) ?? -1;

/** A draft goes together with its writer. */
const NO_DRAFT = { aiDraft: null, draftBy: undefined };
const draftOf = ({ aiDraft, draftBy }: { aiDraft: string | null; draftBy?: DraftWriter }) => ({ aiDraft, ...(aiDraft !== null && draftBy && { draftBy }) });

/**
 * What an entry keeps when its result makes room for another one of the same question: the numbers that stood there, with their
 * draft. Numbers that come back bring their own draft, and are no earlier ones any more.
 */
function keptOf(was: AnalysisItem, now: Pick<AnalysisItem, "result" | "made">): Partial<AnalysisItem> {
  const earlier = was.earlier ?? [];
  const back = earlier.find((e) => sameRun(e, now));
  const rest = earlier.filter((e) => e !== back);
  const isSame = sameAnswer(was.result, now.result);
  // More columns in the same table, or an analysis that nobody asked for, lose nothing but an accepted draft.
  const isLost = !isSame && (was.aiDraft !== null || isOneQuestion(was, now));
  const all = isLost ? [...rest, { result: was.result, made: was.made, ...draftOf(was), replacedAt: new Date().toISOString() }] : rest;
  // A draft is about its numbers, so it stays with the same ones.
  return { ...NO_DRAFT, ...(isSame ? draftOf(was) : back && draftOf(back)), earlier: all.length > 0 ? all : undefined };
}

const stamp = () => ({ id: crypto.randomUUID(), title: null, addedAt: new Date().toISOString() });

/** A title that the app gives to a repeated entry, with a number behind it when another entry has it already. */
const untaken = (title: string, items: OutputItem[]): string => {
  const taken = new Set(items.map((i) => i.title));
  let next = title;
  for (let n = 2; taken.has(next); n++) next = `${title} (${n})`;
  return next;
};

/** Every finished result, in one list that the person can arrange, save to a file and open again. */
export function useOutputs() {
  const [list, setList] = useState<OutputsDraft>(EMPTY);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  /** The person wants to see the numbers that an entry had by another choice. Each press counts. */
  const [wayAsked, setWayAsked] = useState<{ id: string; times: number } | null>(null);
  const showWay = (id: string) => {
    setSelectedId(id);
    setWayAsked((last) => ({ id, times: (last?.id === id ? last.times : 0) + 1 }));
  };
  const select = useCallback((id: string | null) => {
    setSelectedId(id);
    setWayAsked(null);
  }, []);
  const [removed, setRemoved] = useState<{ item: OutputItem; index: number }[] | null>(null);
  /** The person wants the results of the made-up answers to stay beside their own. */
  const [practiceKept, setPracticeKept] = useState(false);
  const [removedData, setRemovedData] = useState<{ entry: DataEntry; index: number; own: boolean } | null>(null);
  /** The plans whose analyses are running now. */
  const [running, setRunning] = useState<ReadonlySet<string>>(new Set());
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const { keep, stop } = useKeeper((draft: OutputsDraft) => {
    const { unread, ...rest } = draft;
    return api.saveOutputsDraft(withUnread(rest, unread));
  });
  // Results and file actions can follow each other faster than the page is drawn.
  const now = useRef(list);
  /** The person asked for the live result with Run, so another question never takes its place. */
  const asked = useRef(true);
  /** Counts the theses that were opened or begun, for work that ends after another one is there. */
  const thesis = useRef(0);

  const put = useCallback((next: OutputsDraft) => {
    now.current = next;
    setList(next);
  }, []);
  // The look belongs to the thesis and is saved with it.
  useEffect(
    () =>
      onLookChosen(() => {
        const { path, items, unsaved } = now.current;
        if (!unsaved && (path || items.length > 0)) put({ ...now.current, unsaved: true });
      }),
    [put],
  );
  const edit = useCallback(
    (change: (items: OutputItem[]) => OutputItem[], liveId = now.current.liveId) =>
      put({ ...now.current, items: withChanges(change(now.current.items)), liveId, unsaved: true }),
    [put],
  );

  /** "new": the person pressed Run. "again": they pressed it on the result that is there. "update": the page calculated by itself. "beside": something about another result. */
  const add = useCallback(
    (result: DataAnalysisResult, how: "new" | "again" | "update" | "beside", ran: Made | null): string => {
      const { items, liveId, chapter, comments, prior, shelf } = now.current;
      const data = ran?.work.source.type === "file" ? openEntry(shelf) : undefined;
      const made = ran && data ? { ...ran, entry: { id: data.id } } : ran;
      setRemoved(null);
      const live = items.find((i) => i.id === liveId);
      const isUsed = (id: string) => isLinked(chapter, id) || comments.some((c) => c.links.includes(id)) || prior.questions.some((q) => q.itemId === id);
      const inPlace = (): boolean => {
        if (!live || (how !== "update" && how !== "again")) return false;
        // A copy of the data never changes a result of the original, nor the other way round.
        if (live.kind === "analysis" && live.made?.entry && made?.entry && live.made.entry.id !== made.entry.id) return false;
        if (live.kind !== "analysis" || questionOf(live.result) === questionOf(result)) return true;
        // A result that the person wrote about, or used on another page, never turns into another analysis.
        if (live.why || isUsed(live.id)) return false;
        // Nor does one with an accepted draft. Under another option of the same question it goes along, with the result that it is about.
        if (live.aiDraft && !isOneQuestion({ result, made }, live)) return false;
        // What it was calculated in before belongs to its own question.
        if (live.earlier?.length && !takesPlaceOf({ result, made }, live)) return false;
        // What they asked for stays when they go on to other columns. Another option of the same analysis still takes its place.
        return !asked.current || takesPlaceOf({ result, made }, live);
      };
      const same = how === "beside" ? undefined : items.find((i) => i.kind === "analysis" && sameRun(i, { result, made }));
      if (same?.kind === "analysis") {
        // The same choices on the same data are there already. What the page tried on the way to them is not needed any more, but another way to answer this question stays.
        const passing = live && live.id !== same.id && !(live.kind === "analysis" && isOneQuestion({ result, made }, live)) && how === "update" && !asked.current && live.kind === "analysis" && !live.why && !live.aiDraft && !live.title && !live.earlier?.length && !isUsed(live.id) ? live.id : null;
        const moved = movedData(same.made, made);
        // An entry of an older version learns which of its answers only one person gave.
        const looked = (r: DataAnalysisResult) => r.saidByOne?.some((l) => l.key === "|") ?? false;
        const told = looked(result) && !looked(same.result) && result.saidByOne;
        const kept = (i: AnalysisItem): AnalysisItem => ({ ...i, ...(moved && { made }), ...(told && { result: { ...i.result, saidByOne: told } }) });
        if (passing || moved || told) edit((all) => all.flatMap((i) => (i.id === passing ? [] : [i.id === same.id && i.kind === "analysis" ? kept(i) : i])), same.id);
        else if (liveId !== same.id) put({ ...now.current, liveId: same.id });
        if (same.id !== liveId || how !== "update") asked.current = true;
        setSelectedId(same.id);
        return same.id;
      }
      if (live && inPlace()) {
        if (how === "again") asked.current = true;
        edit((all) => all.map((i) => (i.id === liveId && i.kind === "analysis" ? { ...i, result, made, ...keptOf(i, { result, made }) } : i)));
        setSelectedId(live.id);
        return live.id;
      }
      const item: OutputItem = { ...stamp(), kind: "analysis", result, made, aiDraft: null };
      edit((all) => [...all, item], how === "beside" ? liveId : item.id);
      // Another way to answer the question of the entry before it stays, like one that was asked for.
      if (how !== "beside") asked.current = how !== "update" || (live?.kind === "analysis" && isOneQuestion({ result, made }, live));
      setSelectedId(item.id);
      return item.id;
    },
    [edit, put],
  );

  /** The page of the analyses shows this entry again, so what is run or asked there belongs beside it. */
  const goOn = useCallback((id: string) => {
    asked.current = true;
    put({ ...now.current, liveId: id });
  }, [put]);

  /** The outcome of repeating an entry: in its place, with the earlier numbers kept, or as a new entry with a title of its own. A step of a template has no entry yet, and the chapter knows it by its id. */
  const addRepeated = useCallback(
    (id: string, given: DataAnalysisResult, repeated: Made, names: Renames, title: string | null) => {
      const old = now.current.items.find((i) => i.id === id);
      setRemoved(null);
      const was = old?.kind === "analysis" ? old : null;
      const [before, is] = [was?.made?.work.source, repeated.work.source];
      // Newer answers in the same file are still the data that the person named.
      const own = before?.type === "file" && is.type === "file" && samePlace(before.path, is.path);
      const made = own && was?.made?.entry ? { ...repeated, entry: was.made.entry } : repeated;
      const result = own && was?.result.dataName ? { ...given, dataName: was.result.dataName } : given;
      if (title === null && old?.kind === "analysis") {
        const kept = sameAnswer(old.result, result) ? {} : { ...NO_DRAFT, earlier: [...(old.earlier ?? []), { result: old.result, made: old.made, ...draftOf(old), replacedAt: new Date().toISOString(), names }] };
        // The analysis page may still show other data, so its updates no longer belong to this entry.
        edit((all) => all.map((i) => (i.id === id && i.kind === "analysis" ? { ...i, result, made, ...kept } : i)), now.current.liveId === id ? null : now.current.liveId);
        return;
      }
      edit((all) => [...all, { ...stamp(), ...(title === null && !old && { id }), title: title && untaken(title, all), kind: "analysis", result, made, aiDraft: null }]);
    },
    [edit],
  );

  /** Puts back the numbers that entries had at a moment. The newer ones stay among the earlier. Returns the entries that have nothing from then. */
  const bringBack = (ids: string[], at: string): string[] => {
    const left: string[] = [];
    const next = now.current.items.map((i) => {
      if (i.kind !== "analysis" || !ids.includes(i.id)) return i;
      const place = placeAt(i, at);
      if (place < 0) {
        left.push(i.id);
        return i;
      }
      const { result, made } = i.earlier![place];
      const newer = { result: i.result, made: i.made, ...draftOf(i), replacedAt: new Date().toISOString(), names: {} };
      return { ...i, result, made, ...NO_DRAFT, ...draftOf(i.earlier![place]), earlier: [...i.earlier!.filter((_, n) => n !== place), newer] };
    });
    edit(() => next);
    return left;
  };

  /** Every run has its own entry, as in SPSS. Automatic updates still belong to the last analysis. */
  const addScript = useCallback(
    (code: string | null, result: ScriptResult, screen: UsedScreen | null = null) => {
      const kept = keptScript(result);
      if (!kept) return;
      const item: OutputItem = { ...stamp(), kind: "script", code, result: kept, ...(screen && { screen }) };
      setRemoved(null);
      edit((all) => [...all, item]);
      setSelectedId(item.id);
    },
    [edit],
  );

  /** One table out of results of the list, as an entry of its own, or in place of the one that it changes. */
  const putTable = (record: JoinedRecord, id: string | null) => {
    setRemoved(null);
    if (id !== null) return edit((all) => all.map((i) => (i.id === id && isTable(i) ? { ...i, result: resultOf(record), aiDraft: null } : i)));
    const item: OutputItem = { ...stamp(), kind: "analysis", result: resultOf(record), made: null, aiDraft: null };
    edit((all) => [...all, item]);
    setSelectedId(item.id);
  };
  /** The person takes the numbers that the results of a table have now. */
  const renewTable = (id: string) => edit((all) => all.map((i) => (i.id === id && isTable(i) ? { ...i, result: resultOf(withNewNumbers(i.result.joined, all)), aiDraft: null } : i)));

  const setDraft = useCallback(
    (aiDraft: string | null, draftBy?: DraftWriter, id = now.current.liveId) =>
      edit((all) => all.map((i) => (i.id === id && i.kind === "analysis" ? { ...i, ...NO_DRAFT, ...draftOf({ aiDraft, draftBy }) } : i))),
    [edit],
  );

  const addText = (text = "", title: string | null = null, after = selectedId) => {
    const item: OutputItem = { ...stamp(), title, kind: "text", text };
    edit((all) => {
      const at = all.findIndex((i) => i.id === after);
      return at < 0 ? [...all, item] : [...all.slice(0, at + 1), item, ...all.slice(at + 1)];
    });
    setSelectedId(item.id);
    return item.id;
  };

  const changePlan = (id: string, change: (plan: PlanRecord) => PlanRecord) => {
    const { plans } = now.current;
    if (plans.some((p) => p.id === id)) put({ ...now.current, plans: plans.map((p) => (p.id === id ? change(p) : p)), unsaved: true });
  };
  const setRuns = (id: string, on: boolean) => setRunning((all) => new Set([...[...all].filter((x) => x !== id), ...(on ? [id] : [])]));

  /** Keeps an approved plan before its first analysis runs, with a note in the list that says the same for people. `written` gets the fingerprint. Gives the id of the plan, or null when another thesis was opened meanwhile: the plan is not for that one. */
  const lockPlan = async ({ id, work, analyses, toRun, instead, ...plan }: PlanToLock, written: (fingerprint: string) => string, title: string): Promise<string | null> => {
    const mine = thesis.current;
    // Another file can be opened while the fingerprint is worked out.
    const entry = now.current.shelf.open;
    const { sha256, contents = null, rows = null, columns, preparation = NO_PREPARATION, source } = work;
    const data = { sha256, contents, rows, sample: source.type === "sample" };
    const near = testsNear(now.current.items, work);
    const record = await lock({ ...plan, analyses, at: new Date().toISOString(), columns, preparation, data, seen: testsSeen(now.current.items, work), ...(near > 0 && { near }) }, null, id);
    if (thesis.current !== mine) return null;
    const note = addText(written(record.fingerprint), title);
    const rest = toRun && restFor(toRun.choices, { inChapter: toRun.inChapter, places: toRun.places ?? [], work, entry: source.type === "file" ? entry : null }, toRun.own);
    put({ ...now.current, plans: [...now.current.plans.map((p) => (p.id === instead ? asFinished(p) : p)), { ...record, note, ...(rest && { rest }) }], unsaved: true });
    if (rest) setRuns(record.id, true);
    return record.id;
  };
  /** The hypotheses of a plan are in the chapter now. */
  const placePlan = (id: string) => changePlan(id, (p) => withPlaces(p, now.current.chapter ?? NEW_CHAPTER));
  /** An analysis of a plan gave this result, which goes to its hypotheses when the person wanted that. `byHand`: the person ran it outside the plan. */
  const planRan = (id: string, place: number, itemId: string, byHand = false) => {
    const { plans, items, chapter } = now.current;
    const record = plans.find((p) => p.id === id);
    const progress = record && progressOf(record, items);
    if (!progress) return;
    changePlan(id, (p) => withResult(p, place, itemId));
    if (progress.rest.inChapter) changeChapter(() => withPlanned(chapter ?? NEW_CHAPTER, items, progress, place, itemId, byHand));
  };
  /** The person gave columns of the data of a plan these new names. */
  const planNames = (id: string, names: Renames) => changePlan(id, (p) => withNames(p, names));
  /** What is left of a plan runs now, with the approval of the person. */
  const goOnPlan = (id: string) => {
    changePlan(id, asApproved);
    setRuns(id, true);
  };
  /** "finished": nothing of it is offered any more. "stopped": it asks again. "broken": the file went away, and it can go on later. */
  const endPlan = (id: string, how: "finished" | "stopped" | "broken") => {
    if (how !== "broken") changePlan(id, how === "finished" ? asFinished : asStopped);
    setRuns(id, false);
  };

  const setText = (id: string, text: string) => edit((all) => all.map((i) => (i.id === id && i.kind === "text" ? { ...i, text } : i)));

  const setWhy = (id: string, why: string) => edit((all) => all.map((i) => (i.id === id && i.kind === "analysis" ? { ...i, why: why || undefined } : i)));

  const setChapter = useCallback((chapter: Chapter) => put({ ...now.current, chapter, unsaved: true }), [put]);

  /** Results that arrive later than the drawing of the page change the newest chapter, with the newest list. */
  const changeChapter = useCallback(
    (change: (chapter: Chapter, items: OutputItem[]) => Chapter) => put({ ...now.current, chapter: change(now.current.chapter ?? NEW_CHAPTER, now.current.items), unsaved: true }),
    [put],
  );

  const setViva = useCallback((viva: Viva) => put({ ...now.current, viva, unsaved: true }), [put]);

  /** `at` null: the person takes the answer back. */
  const setReported = useCallback((point: string, at: string | null) => {
    const reported = { ...now.current.reported };
    if (at) reported[point] = at;
    else delete reported[point];
    put({ ...now.current, reported, unsaved: true });
  }, [put]);

  const setPapers = useCallback((papers: Papers) => put({ ...now.current, papers, unsaved: true }), [put]);

  // A Word file that was being read, or a comparison of two sizes, can come back after other changes: each starts from the newest.
  const setComments = useCallback((change: (desk: Desk, list: Pick<OutputsDraft, "chapter" | "items">) => Desk) => put({ ...now.current, comments: change(now.current.comments, now.current), unsaved: true }), [put]);

  const setPrior = useCallback((change: (prior: PriorBoard) => PriorBoard) => put({ ...now.current, prior: change(now.current.prior), unsaved: true }), [put]);

  const setScreens = useCallback(
    (change: (screens: SavedScreen[]) => SavedScreen[]) => {
      const screens = change(now.current.screens);
      if (screens !== now.current.screens) put({ ...now.current, screens, unsaved: true });
    },
    [put],
  );

  const setWords = useCallback((words: ThesisWords) => put({ ...now.current, words, unsaved: true }), [put]);

  const rename = (id: string, title: string) => edit((all) => all.map((i) => (i.id === id ? { ...i, title: title.trim() || null } : i)));

  const move = (id: string, by: -1 | 1) => {
    const from = now.current.items.findIndex((i) => i.id === id);
    const to = from + by;
    if (from < 0 || to < 0 || to >= now.current.items.length) return;
    edit((all) => {
      const next = [...all];
      [next[from], next[to]] = [next[to], next[from]];
      return next;
    });
  };

  const removeAll = (ids: string[]) => {
    const { items } = now.current;
    const gone = items.map((item, index) => ({ item, index })).filter(({ item }) => ids.includes(item.id));
    if (gone.length === 0) return;
    const { index } = gone[0];
    setRemoved(gone);
    edit((all) => all.filter((i) => !ids.includes(i.id)));
    setSelectedId((items.slice(index).find((i) => !ids.includes(i.id)) ?? items[index - 1])?.id ?? null);
  };
  const remove = (id: string) => removeAll([id]);

  const undoRemove = () => {
    if (!removed) return;
    // From the first to the last, so that each finds its old place.
    edit((all) => removed.reduce((list, { item, index }) => [...list.slice(0, index), item, ...list.slice(index)], all));
    setSelectedId(removed[0].item.id);
    setRemoved(null);
  };

  /** Results of the fictional sample, once the thesis has data of its own. */
  const practice = useMemo(
    () => (practiceKept || list.shelf.all.length === 0 ? [] : list.items.filter((i) => i.kind === "analysis" && i.made?.work.source.type === "sample").map((i) => i.id)),
    [practiceKept, list.shelf.all.length, list.items],
  );

  /** A newer file took the place of the one behind some results. They keep their numbers until they are calculated again. */
  const moveWork = useCallback(
    (move: (work: SavedSession) => SavedSession) => {
      const isMoved = (i: OutputItem) => i.kind === "analysis" && i.made !== null && move(i.made.work) !== i.made.work;
      if (now.current.items.some(isMoved)) edit((all) => all.map((i) => (i.kind === "analysis" && i.made ? { ...i, made: { ...i.made, work: move(i.made.work) } } : i)));
    },
    [edit],
  );

  /** A data file is in another place, and so is everything that was read from it. */
  const movePlace = (from: string, to: string) => {
    changeShelf((s) => withPlace(s, from, to));
    const plans = now.current.plans.map((p) => withDataAt(p, from, to));
    if (plans.some((p, i) => p !== now.current.plans[i])) put({ ...now.current, plans, unsaved: true });
    const isThere = (m: Made | null) => m?.work.source.type === "file" && samePlace(m.work.source.path, from);
    const moved = (m: Made | null) => (m && isThere(m) ? { ...m, work: { ...m.work, source: { type: "file" as const, path: to } } } : m);
    const isMoved = (i: OutputItem) => i.kind === "analysis" && (isThere(i.made) || i.earlier?.some((e) => isThere(e.made)));
    if (now.current.items.some(isMoved)) edit((all) => all.map((i) => (i.kind === "analysis" && isMoved(i) ? { ...i, made: moved(i.made), ...(i.earlier && { earlier: i.earlier.map((e) => ({ ...e, made: moved(e.made) })) }) } : i)));
  };

  /** Which data are open, and what waits in the others. Opening another one is no change of the thesis. Preparing it is. */
  const changeShelf = useCallback(
    (change: (shelf: DataShelf) => DataShelf, touched = false): DataShelf => {
      const { shelf, unsaved } = now.current;
      const next = change(shelf);
      if (next !== shelf || touched) put({ ...now.current, shelf: next, unsaved: unsaved || touched || hasNewWork(next, shelf) });
      return next;
    },
    [put],
  );
  /** Results carry the name too, so it changes in them as well. */
  const renameData = (id: string, name: string) => {
    const given = name.trim() || null;
    changeShelf((s) => ({ ...s, all: s.all.map((e) => (e.id === id ? { ...e, name: given } : e)) }), true);
    edit((all) => all.map((i) => (i.kind === "analysis" && i.made?.entry?.id === id ? { ...i, result: { ...i.result, dataName: given ?? undefined } } : i)));
  };
  const removeData = (id: string) => {
    const { shelf: { all }, workId } = now.current;
    const index = all.findIndex((e) => e.id === id);
    if (index < 0) return;
    setRemovedData({ entry: all[index], index, own: id === workId });
    if (id === workId) put({ ...now.current, work: null, workId: null });
    changeShelf((s) => ({ open: s.open === id ? null : s.open, all: s.all.filter((e) => e.id !== id) }), true);
  };
  /** A person goes through the sheets of a file to find the right one. The ones that were only opened do not stay in the list. */
  const forgetGlance = (id: string) => {
    const { items, shelf, workId } = now.current;
    const entry = shelf.all.find((e) => e.id === id);
    const used = shelf.all.some((e) => e.from === id) || items.some((i) => i.kind === "analysis" && i.made?.entry?.id === id);
    if (!entry || used || shelf.open === id || !isGlance(entry)) return;
    if (id === workId) put({ ...now.current, work: null, workId: null });
    changeShelf((s) => ({ ...s, all: s.all.filter((e) => e.id !== id) }));
  };
  const undoRemoveData = () => {
    if (!removedData) return;
    const { entry, index, own } = removedData;
    setRemovedData(null);
    // Going back in time can have brought it back already.
    if (now.current.shelf.all.some((e) => e.id === entry.id)) return;
    if (own && now.current.workId === null) put({ ...now.current, work: entry.work, workId: entry.id });
    changeShelf((s) => ({ ...s, all: [...s.all.slice(0, index), entry, ...s.all.slice(index)] }), true);
  };

  const startEmpty = () => {
    thesis.current += 1;
    put(EMPTY);
    // A new thesis begins with the look that the person chose for new ones.
    takeLook(null);
    setRemovedData(null);
    setPracticeKept(false);
    setSelectedId(null);
    setRemoved(null);
    setError(null);
  };

  const working = async <T,>(task: () => Promise<T>): Promise<T | undefined> => {
    setBusy(true);
    setError(null);
    try {
      return await task();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  /** One after another: each has to know the file that the one before it left. */
  const writing = useRef<Promise<unknown>>(Promise.resolve());
  const inTurn = <T,>(write: () => Promise<T>): Promise<T> => {
    const turn = writing.current.then(write);
    writing.current = turn.catch(() => undefined);
    return turn;
  };

  /** The thesis as a file of this moment. `work` is the open data file, and `workId` its entry; without one, the file keeps the one it came with. */
  const asFile = (work: SavedSession | null, workId: string | null) => {
    const saved = now.current;
    const { items, chapter, viva, papers, comments, prior, words, plans, screens, reported } = saved;
    const { all } = saved.shelf;
    // Its preparation may have gone on since the last saving, before another file was opened.
    const kept = work ?? all.find((e) => e.id === saved.workId)?.work ?? saved.work;
    const keptId = work ? workId : saved.workId;
    const data = all.length > 0 ? { data: { open: keptId, all } } : {};
    const look = getLook();
    const savedAt = new Date().toISOString();
    const doc: OutputFile = withUnread({ format: "thesis-studio-output", v: all.length > 1 ? 2 : 1, savedAt, work: kept, ...data, items, chapter, viva, papers, comments, prior, words, ...(plans.length > 0 && { plans }), ...(screens.length > 0 && { screens }), ...(Object.keys(reported).length > 0 && { reported }), look: keptLook(look) }, saved.unread);
    return { saved, doc, kept, keptId, look, savedAt };
  };

  /**
   * `work` and `workId` are those of `asFile`.
   * A file that was saved elsewhere since it was opened here is replaced only when the person has "chosen" its place just now.
   * "same": nothing changed here, so the newer file simply stays.
   */
  const saveTo = (path: string, work: SavedSession | null, workId: string | null = null, how: "chosen" | "changed" | "same" = "changed") =>
    working(() => inTurn(async () => {
      const { saved, doc, kept, keptId, look, savedAt } = asFile(work, workId);
      try {
        await api.saveOutputFile(path, doc, how !== "chosen" && path === saved.path ? saved.savedAt : null);
      } catch (e) {
        if (how === "same" && String(e).includes("output_changed")) return true;
        throw e;
      }
      rememberThesis(path);
      put({ ...now.current, path, savedAt, work: kept, workId: keptId, unsaved: (["items", "shelf", "chapter", "viva", "papers", "comments", "prior", "words", "plans", "screens", "reported"] as const).some((part) => now.current[part] !== saved[part]) || getLook() !== look });
      return true;
    }));

  /** Returns the data file the results came from, so that it can be opened too. */
  const openFrom = (path: string) =>
    working(async () => {
      const raw = await api.openOutputFile(path);
      if (isFromNewerVersion(raw)) throw "data_error|output_newer|";
      const file = readOutputs(raw);
      // With nothing to show, it is damaged beyond use. One entry that cannot be shown does not keep the rest away.
      const rest = file && (file.items.length > 0 || file.chapter || file.work || file.comments.length > 0 || file.prior.questions.length > 0 || file.words.names.length + file.words.terms.length > 0 || file.screens.length > 0 || Object.keys(file.reported).length > 0);
      if (!file || (!rest && file.unread.items.length > 0)) throw "data_error|output_unreadable|";
      thesis.current += 1;
      put({ ...file, liveId: null, path, unsaved: false });
      if (isObject(raw)) takeLook(raw.look);
      rememberThesis(path);
      setSelectedId(file.items[0]?.id ?? null);
      setRemoved(null);
      setRemovedData(null);
      return { work: file.work, id: file.workId, unread: file.unread.items.length, damaged: damagedIn(file.unread) };
    });

  /** Adds an output file of SPSS to the list; the list itself stays. */
  const addSpss = (path: string) =>
    working(async () => {
      const item: OutputItem = { ...stamp(), kind: "spss", output: keptSpss(await api.readSpssOutput(path)) };
      setRemoved(null);
      edit((all) => [...all, item]);
      setSelectedId(item.id);
    });

  useEffect(() => {
    let current = true;
    api.loadOutputsDraft().then(
      (raw) => {
        if (!current) return;
        // Saving stays off here too: it would replace a list that the newer version can still read.
        if (isFromNewerVersion(raw)) {
          stop();
          return setError("data_error|output_newer|");
        }
        const kept = readOutputs(raw);
        // Something is there, and nothing of it can be read. It stays until the person has seen the message.
        if (!kept && raw !== null && raw !== undefined) {
          stop();
          return setError("data_error|draft_unreadable|");
        }
        if (kept && isObject(raw)) {
          const early = now.current;
          put({
            ...kept,
            // Reading the list twice must not put everything in it twice.
            items: [...kept.items, ...early.items.filter((i) => !kept.items.some((k) => k.id === i.id))],
            chapter: early.chapter ?? kept.chapter,
            viva: { ...kept.viva, ...early.viva },
            papers: early.papers === NO_PAPERS ? kept.papers : early.papers,
            comments: [...kept.comments, ...early.comments.filter((c) => !kept.comments.some((k) => k.id === c.id))],
            prior: early.prior === NO_BOARD ? kept.prior : early.prior,
            words: early.words === NO_WORDS ? kept.words : early.words,
            plans: [...kept.plans, ...early.plans.filter((p) => !kept.plans.some((k) => k.id === p.id))],
            screens: joinScreens(kept.screens, early.screens),
            reported: { ...kept.reported, ...early.reported },
            unread: joinUnread(kept.unread, early.unread),
            liveId: early.liveId ?? (typeof raw.liveId === "string" ? raw.liveId : null),
            path: typeof raw.path === "string" ? raw.path : null,
            // A file that was opened while the saved list was still being read joins it.
            shelf: early.shelf === NO_SHELF ? kept.shelf : { open: early.shelf.open, all: [...kept.shelf.all.filter((k) => !early.shelf.all.some((e) => e.id === k.id)), ...early.shelf.all] },
            unsaved: raw.unsaved === true || early.items.length > 0 || early.screens.length > 0 || Object.keys(early.reported).length > 0,
          });
          setSelectedId((id) => id ?? kept.items.at(-1)?.id ?? null);
        }
        setLoaded(true);
      },
      // Saving stays off: it could replace a list that is only temporarily out of reach.
      () => current && stop(),
    );
    return () => {
      current = false;
    };
  }, [put, stop]);

  useEffect(() => {
    if (loaded) keep(list);
  }, [loaded, list, keep]);

  return {
    goOn, items: list.items, path: list.path, unsaved: list.unsaved, work: list.work, workId: list.workId, shelf: list.shelf, chapter: list.chapter, viva: list.viva, papers: list.papers, comments: list.comments, prior: list.prior, words: list.words, plans: list.plans, screens: list.screens, reported: list.reported, liveId: list.liveId, running, removed, error, busy,
    /** Entries of the file that this version cannot show. They stay in it. */
    unread: list.unread.items.length,
    /** The parts that could be read only in part. They stay in the file as they came. */
    damaged: damagedIn(list.unread),
    selected: list.items.find((i) => i.id === selectedId) ?? null, select, wayAsked, showWay,
    add, addRepeated, bringBack, putTable, renewTable, addScript, addSpss, setDraft, addText, lockPlan, placePlan, planRan, planNames, goOnPlan, endPlan, setText, setWhy, setChapter, changeChapter, setViva, setReported, setPapers, setComments, setPrior, setWords, setScreens, rename, move, remove, removeAll, undoRemove, moveWork, practice, keepPractice: () => setPracticeKept(true), changeShelf, renameData, removeData, undoRemoveData, forgetGlance, removedData: removedData && !list.shelf.all.some((e) => e.id === removedData.entry.id) ? removedData : null, startEmpty, asFile: (work: SavedSession | null = null, workId: string | null = null) => asFile(work, workId).doc, saveTo, openFrom, movePlace,
    /** Another number after another thesis was opened, so that a late answer does not reach the wrong one. */
    which: () => thesis.current,
  };
}
