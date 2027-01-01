import { useEffect, useMemo, useRef, useState } from "react";
import { STUDY_PACK, api, pickDirectoryDialog } from "../api/client";
import { placeToSave, useOneSave } from "../oneSave";
import type { TakenAlong } from "../components/MoveStudy";
import { whyNotOpened } from "../components/SavedFiles";
import { useI18n } from "../i18n";
import { explainMove, moveText } from "../i18n/moveStudy";
import { sayDamaged } from "../i18n/damaged";
import { explainOutputError, outputsText } from "../i18n/outputs";
import { shortVersion } from "../i18n/rSetup";
import { thesesText, type ThesesText } from "../i18n/theses";
import { rememberThesis, samePlace, thesisName } from "../recentTheses";
import type { FoundFile } from "../types/studyMove";
import { hasNewWork, openEntry, parked } from "./dataShelf";
import { sameState } from "./history";
import type { SavedSession } from "./analysisChoices";
import { isItem, type OutputFile } from "./outputs";
import { isStep, type Step } from "./repeat";
import { asKnown, environmentOf, filesOf, goneOf, isGone, type MissingFile } from "./studyMove";
import type { useDataAnalysis } from "./useDataAnalysis";
import type { useOutputs } from "./useOutputs";

const EXTENSION = "tsout";
/** Kept as a question to the texts, so it follows a change of the language. */
type Line = (t: ThesesText, locale: "ar" | "en") => string;

/** What the app says above every page until the person closes it. */
export interface Notice {
  lines: Line[];
  /** The lines are about these files, which were just saved. */
  files?: string[];
  dataMissing?: boolean;
  /** Data files that are not in their place, when the open one is not the only one. */
  missing?: MissingFile[];
  /** Results that can be calculated again here, to see whether they come out the same. */
  check?: string[];
  warn?: boolean;
  /** It does not pass by itself: the person is being asked something, and reads it afterwards. */
  stays?: boolean;
  /** Something did not work, and the lines say what. */
  wrong?: boolean;
  /** It says what came of saving results in a file, which the next such save makes old. */
  ofSave?: boolean;
  /** The error is in the list of results. */
  failed?: "save" | "open";
}

/** What was learned after something that took time. A failure or a new file that the page told of meanwhile stays, with this below it. */
export const joined = (now: Notice | null, late: Notice): Notice =>
  now && (now.failed || now.wrong || now.files) ? { ...now, missing: undefined, dataMissing: undefined, check: undefined, ...late, lines: [...now.lines, ...late.lines] } : late;

/** Moving between theses: each one is a file with its results, its chapter, its words and the place of its data. */
export function useTheses({ outputs, analysis, blocked, onSwitched }: {
  outputs: ReturnType<typeof useOutputs>;
  analysis: ReturnType<typeof useDataAnalysis>;
  /** Something is still running that writes into the open thesis. */
  blocked: boolean;
  /** Another thesis is open, so what the pages still hold of the last one must go. */
  onSwitched: () => void;
}) {
  const { locale } = useI18n();
  const t = thesesText[locale];
  /** What waits until the person says what happens to the open thesis. */
  const [asked, setAsked] = useState<{ next: () => Promise<void>; elsewhere: boolean } | null>(null);
  /** A study from another computer is being unpacked. The page waits for it. */
  const [arriving, setArriving] = useState(false);
  /** The thesis as it was when the person began to choose which data files go along to another computer. */
  const [moving, setMoving] = useState<{ study: OutputFile; thesis: string | null; first: string } | null>(null);
  const ask = (question: NonNullable<typeof asked>) => {
    setArriving(false);
    setAsked(question);
  };
  const switched = () => {
    setArriving(false);
    // What was chosen there belongs to the thesis before.
    setMoving(null);
    onSwitched();
  };
  const [notice, setNotice] = useState<Notice | null>(null);
  useOneSave(() => setNotice((now) => (now?.ofSave ? null : now)));
  /** Results are being written in a file to hand in. */
  const [exporting, setExporting] = useState(false);
  const { path } = outputs;
  const hasWork = outputs.items.length > 0 || outputs.chapter !== null || outputs.comments.length > 0 || outputs.prior.questions.length > 0 || outputs.words.names.length + outputs.words.terms.length > 0 || outputs.screens.length > 0 || Object.keys(outputs.reported).length > 0 || outputs.shelf.all.length > 0 || analysis.source?.type === "file" || analysis.offer !== null;
  const busy = blocked || outputs.busy || analysis.busy !== null;

  /** The data that go with the thesis. A file that was only opened beside it, and gave it no result, does not take their place unasked. */
  const workOf = (asked: boolean) => {
    const now = analysis.snapshot() ?? analysis.offer ?? null;
    const { shelf } = outputs;
    // Its preparation may have gone on before another file was opened.
    const own = shelf.all.find((e) => e.id === outputs.workId)?.work ?? outputs.work;
    if (asked || !now) return { work: now, isOwn: false };
    if (own && (now.sha256 === own.sha256 || (now.source.type === "file" && own.source.type === "file" && samePlace(now.source.path, own.source.path)))) return { work: now, isOwn: false };
    const gave = outputs.items.some((i) => i.kind === "analysis" && i.result.fileSha256 === now.sha256);
    return gave || (!own && now.source.type === "file") ? { work: now, isOwn: false } : { work: own, isOwn: true };
  };

  const saveIn = async (dest: string, asked: boolean, how: "chosen" | "changed" | "same" = "changed"): Promise<boolean> => {
    const { work, isOwn } = workOf(asked);
    const { open } = analysis.park();
    const done = (await outputs.saveTo(dest, work, isOwn ? outputs.workId : open, how)) === true;
    setNotice(done ? null : { lines: [], failed: "save" });
    return done;
  };
  /** The first name that a thesis gets, until the person gives it a better one. */
  const suggested = (analysis.source?.type === "file" ? analysis.data?.fileName : analysis.offer?.source.type === "file" ? analysis.offer.fileName : undefined)?.replace(/\.[^.]+$/, "") ?? t.defaultName;
  const saveNew = async (asked: boolean, first = path ?? `${suggested}.${EXTENSION}`): Promise<boolean> => {
    // Work that still waits on the start page belongs to this thesis as well.
    const dest = await placeToSave(t.save, first, EXTENSION, t.fileKind);
    return dest !== null && (await saveIn(dest, asked, "chosen"));
  };
  /** Also the way out when the place of the thesis is gone, such as a memory stick. */
  const saveElsewhere = () => saveNew(true);
  const copyOf = (file: string) => file.replace(/[^\\/]+$/, () => `${t.copyName(thesisName(file))}.${EXTENSION}`);
  /** The work goes on in the new file, and the first one keeps what was last saved in it. */
  const saveAs = () => saveNew(true, path ? copyOf(path) : undefined);
  const save = () => (path ? saveIn(path, true) : saveElsewhere());

  // The preparation and the choices are in the file too, and they change without passing through the list.
  const { snapshot, offer } = analysis;
  const { work: own, items, shelf } = outputs;
  const moved = useMemo(() => {
    const { work: data } = workOf(false);
    if (data !== null && !(own && sameState(data, own))) return true;
    const now = snapshot() ?? offer ?? null;
    return now !== null && openEntry(shelf) !== undefined && hasNewWork(parked(shelf, now), shelf);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- These are all that `workOf` reads. Comparing long preparations at every drawing would be slow.
  }, [snapshot, offer, own, items, shelf]);
  const unsaved = outputs.unsaved || (path !== null && moved);

  /** Goes through all data files of the thesis, and gives those that lie beside `file` their new place. Null when another thesis was opened meanwhile. */
  const lookBeside = async (file: string, thesis: string | null) => {
    const mine = outputs.which();
    const files = filesOf(outputs.asFile(), thesis).filter((f) => !f.far);
    const seen = files.length > 0 ? await api.findStudyFiles(files.map(asKnown), file.replace(/[^\\/]+$/, "")).catch(() => []) : [];
    if (outputs.which() !== mine) return null;
    // The person can have shown where one of them is, meanwhile.
    const named = filesOf(outputs.asFile(), thesis).flatMap((f) => f.paths);
    const found = seen.map((s, i): FoundFile => (named.includes(files[i].paths[0]) ? s : { ...s, state: "here" }));
    const moved = new Map<string, string>();
    const beside = files.filter((f, i) => {
      const { state, path: to } = found[i] ?? {};
      if (state !== "beside" || !to) return false;
      outputs.movePlace(f.paths[0], to);
      for (const path of f.paths) moved.set(path, to);
      return true;
    });
    return { moved, beside: beside.map((f) => f.name), gone: goneOf(files, found), lost: files.filter((_, i) => isGone(found[i])).flatMap((f) => f.paths) };
  };
  /** Opening a thesis looks for all its files by itself. */
  const opening = useRef(0);
  /** The open data were found meanwhile. */
  const shown = useRef(false);
  /** Goes up when the files of the thesis were looked for, because they can have another place since. */
  const [looks, setLooks] = useState(0);
  /** The person showed where a file is. The others may lie there too. */
  const foundAt = async (file: string) => {
    shown.current = true;
    if (opening.current > 0) return;
    const looked = await lookBeside(file, path);
    if (!looked) return;
    const { beside, gone } = looked;
    setLooks((n) => n + 1);
    // What still stands on the page can ask for the file that was just found.
    setNotice((now) => {
      // A file with other contents in this folder does not lie beside the thesis.
      const isOther = (name: string) => now?.missing?.some((f) => f.name === name && f.other) === true;
      const missing = gone.length > 0 ? gone.map((f) => ({ ...f, other: isOther(f.name) })) : undefined;
      if (beside.length > 0) return joined(now, { lines: [(_, l) => moveText[l].there(beside)], missing });
      return now?.missing || now?.dataMissing ? { ...now, missing, dataMissing: false } : now;
    });
  };

  /** As it is after something that took time. */
  const latest = useRef({ busy, analysis });
  latest.current = { busy, analysis };

  const show = (file: string, before: Line[], arrived = false) => async () => {
    opening.current += 1;
    try {
      // When the file cannot be read, the open thesis stays.
      const opened = await outputs.openFrom(file);
      if (opened === undefined) return setNotice({ lines: before, failed: "open" });
      switched();
      const { work, id, unread, damaged } = opened;
      const hurt: Line[] = [...(unread > 0 ? [(_: ThesesText, l: "ar" | "en") => outputsText[l].unread(unread)] : []), ...(damaged.length > 0 ? [(_: ThesesText, l: "ar" | "en") => sayDamaged(damaged, l)] : [])];
      const warn = hurt.length > 0;
      const lines: Line[] = [...before, ...(arrived ? [] : [(t: ThesesText) => t.opened(thesisName(file))]), ...hurt];
      const mine = outputs.which();
      shown.current = false;
      let found = work ? await analysis.continueWith(work, id, false, file) : (analysis.close(), true);
      if (outputs.which() !== mine) return;
      // Many large files take a moment to be looked for.
      setNotice(found || warn ? { lines, ...(warn && { warn }) } : null);
      const looked = await lookBeside(file, file);
      if (!looked) return;
      const { moved, beside, gone, lost } = looked;
      // Newer answers than the ones of the open data lie there. The page takes them as it does when a file changed in its place.
      const to = !found && work?.source.type === "file" ? moved.get(work.source.path) : undefined;
      // The person can have opened these or other data meanwhile, or begun to open another thesis.
      const { busy: isBusy, analysis: { offer: waiting, source: now } } = latest.current;
      found ||= shown.current || (to !== undefined && now?.type === "file" && samePlace(now.path, to));
      const waits = waiting?.source.type === "file" && work?.source.type === "file" && waiting.source.path === work.source.path;
      if (!found && work && to && waits && !isBusy) found = await analysis.continueWith({ ...work, source: { type: "file", path: to } }, id, false, file);
      if (outputs.which() !== mine) return;
      if (found && !arrived && beside.length === 0 && gone.length === 0) return;
      if (beside.length > 0) lines.push((_, l) => moveText[l].beside(beside));
      const alone = !found && gone.length === 1 && !gone[0].other;
      const notice: Notice = { lines, ...(warn && { warn }), dataMissing: !found, ...(gone.length > 0 && !alone && { missing: gone }) };
      const more = arrived ? await compared(lines, lost) : {};
      if (outputs.which() === mine) setNotice((now) => joined(now, { ...notice, ...more }));
    } finally {
      opening.current -= 1;
      setLooks((n) => n + 1);
    }
  };
  /** What the person should know before they calculate on another computer than the first one. */
  const compared = async (lines: Line[], lost: string[]): Promise<Pick<Notice, "lines" | "check">> => {
    const steps = outputs.asFile().items.filter((i): i is Step => isItem(i) && isStep(i));
    const able = steps.filter(({ made: { work: { source } } }) => source.type === "sample" || !lost.includes(source.path));
    // Without the data nothing can be calculated, whatever this computer has.
    if (able.length === 0) return { lines };
    const runtime = await api.getRuntimeSnapshot().catch(() => null);
    const { r, here, newer } = environmentOf(steps, runtime?.rAvailable ? shortVersion(runtime.rVersion) : null);
    const about: Line = (_, l) => {
      const t = moveText[l];
      return newer ? t.newer : here === null ? t.noR : r.length > 0 ? t.otherR(r.join(l === "ar" ? " و" : " and "), here) : t.sameR(here);
    };
    return { lines: [...lines, about], ...(here !== null && !newer && { check: able.map((i) => i.id) }) };
  };
  const empty = (before: Line[]) => async () => {
    outputs.startEmpty();
    analysis.close();
    switched();
    setNotice({ lines: [...before, (t) => (path ? t.fresh : t.freshUnsaved)] });
  };

  /** Nothing of the open thesis is lost on the way: its file gets the changes, or the person is asked. `told`: what stays on the page while they are. */
  const leave = async (next: (before: Line[]) => () => Promise<void>, told: Line[] = []) => {
    setNotice(told.length > 0 ? { lines: told, stays: true } : null);
    if (busy) return setNotice({ lines: [...told, (t) => t.wait], warn: true });
    if (path) {
      if (await saveIn(path, false, unsaved ? "changed" : "same")) await next(unsaved ? [(t) => t.savedFirst(thesisName(path))] : [])();
      // The person can still go on, with the thesis in another place or without it.
      else {
        if (told.length > 0) setNotice({ lines: told, failed: "save" });
        ask({ next: next([]), elsewhere: true });
      }
      return;
    }
    if (hasWork) return ask({ next: next([]), elsewhere: false });
    await next([])();
  };

  const open = async (file: string) => {
    if (!samePlace(file, path) || busy) return leave((before) => show(file, before));
    // The same file again may be a wish to go back to it, so the changes are never saved over it unasked.
    setNotice(null);
    if (unsaved) ask({ next: show(file, []), elsewhere: false });
    else await show(file, [])();
  };
  /** The way out with everything that was typed: the last field counts only once it is left. */
  const leaving = useRef(leave);
  leaving.current = leave;
  /** A study from another computer. The app compares it with its list and puts it in a new folder. Nothing in it runs. */
  const arrive = async (file: string) => {
    if (busy) return setNotice({ lines: [(t) => t.wait], warn: true });
    setNotice(null);
    const into = await pickDirectoryDialog(moveText[locale].into);
    if (!into) return;
    // Nothing can be written into the open thesis from here on, so nothing is lost when it goes.
    setArriving(true);
    try {
      // The dialog takes the focus, and what was typed in a field counts once the field is left.
      await new Promise((r) => setTimeout(r, 60));
      const { thesis, folder } = await api.openStudyPack(file, into);
      // It can be opened from the list of theses, also when the person stays with the open one.
      rememberThesis(thesis);
      const told: Line[] = [(_, l) => moveText[l].arrived(thesisName(thesis), folder)];
      await leaving.current((before) => show(thesis, [...before, ...told], true), told);
    } catch (e) {
      setNotice({ lines: [(_, l) => explainMove(e, l)], wrong: true });
    } finally {
      setArriving(false);
    }
  };
  const studyNow = () => outputs.asFile(workOf(true).work, analysis.park().open);
  const startMoving = () => {
    setNotice(null);
    setMoving({ study: studyNow(), thesis: path, first: `${path?.replace(/\.tsout$/i, "") ?? suggested}.${STUDY_PACK}` });
  };
  // The files can still have been looked for when the person began to choose.
  useEffect(() => {
    if (!moving) return;
    const study = studyNow();
    const placesOf = (s: OutputFile) => JSON.stringify(filesOf(s, path).map((f) => f.paths));
    if (placesOf(study) !== placesOf(moving.study)) setMoving({ ...moving, study });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- Only after a look. What the person does meanwhile is not taken into what they are choosing from.
  }, [looks]);
  const packed = ({ dest, files, left }: TakenAlong) => {
    setMoving(null);
    const name = dest.split(/[\\/]/).pop() ?? dest;
    setNotice({ lines: [(_, l) => moveText[l].made(name, files), ...(left.length > 0 ? [(_: ThesesText, l: "ar" | "en") => moveText[l].left(left)] : [])], files: [dest] });
  };

  /** A second file with everything in it, for another try at the same thesis. This one and the open one stay as they are. */
  const duplicate = async (from: string) => {
    const dest = await placeToSave(t.copyIt, copyOf(from), EXTENSION, t.fileKind);
    if (!dest || samePlace(dest, from)) return;
    // The open thesis would lose its file without a word.
    if (samePlace(dest, path)) return setNotice({ lines: [(w) => w.inUse(thesisName(dest))], warn: true });
    try {
      await api.saveOutputFile(dest, (await api.openOutputFile(from)) as OutputFile);
      rememberThesis(dest);
      setNotice({ lines: [(w) => w.copied(thesisName(dest))], files: [dest], ofSave: true });
    } catch (e) {
      setNotice({ lines: [() => explainOutputError(e, locale)], wrong: true, ofSave: true });
    }
  };
  const start = () => leave(empty);
  /** A new thesis with data that are chosen and prepared already. `then` runs once they are open, and never when the person stays. */
  const begin = (work: SavedSession, from: string, then: () => void) =>
    leave((before) => async () => {
      outputs.startEmpty();
      analysis.close();
      onSwitched();
      const found = await analysis.continueWith(work);
      setNotice({ lines: [...before, (t) => t.fromTemplate(from)], dataMissing: !found });
      then();
    });
  /** Where the file of the open thesis is, for copying it to a memory stick or sending it. */
  const showFile = async () => {
    if (!path) return;
    setNotice(null);
    await api.showSaved(path).catch((e: unknown) => setNotice({ lines: [() => whyNotOpened(e, locale)], wrong: true }));
  };

  const answer = async (first: "save" | "leave" | "stay") => {
    const now = asked;
    setAsked(null);
    if (!now || first === "stay") return;
    // Data that was only looked at on the way out does not become the data of the thesis.
    if (first === "save" && !(await (path && !now.elsewhere ? saveIn(path, false) : saveNew(false)))) return;
    await now.next();
  };

  /** A dialog about the open thesis is on the page, so no other thesis is opened under it. */
  const inDialog = asked !== null || moving !== null || arriving;
  return { name: path ? thesisName(path) : null, path, hasWork, busy, unsaved, saving: outputs.busy, can: api.isTauri(), exporting, setExporting, save, saveAs, saveElsewhere, open, arrive, foundAt, arriving, moving, startMoving, stopMoving: () => setMoving(null), packed, start, begin, showFile, duplicate, asking: asked !== null, inDialog, elsewhere: asked?.elsewhere === true, answer, notice, setNotice };
}
