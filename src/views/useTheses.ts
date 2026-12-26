import { useMemo, useState } from "react";
import { api, pickSaveFileDialog } from "../api/client";
import { whyNotOpened } from "../components/SavedFiles";
import { useI18n } from "../i18n";
import { explainOutputError } from "../i18n/outputs";
import { thesesText, type ThesesText } from "../i18n/theses";
import { rememberThesis, samePlace, thesisName } from "../recentTheses";
import { hasNewWork, openEntry, parked } from "./dataShelf";
import { sameState } from "./history";
import type { SavedSession } from "./analysisChoices";
import type { OutputFile } from "./outputs";
import type { useDataAnalysis } from "./useDataAnalysis";
import type { useOutputs } from "./useOutputs";

const EXTENSION = "tsout";
/** Kept as a question to the texts, so it follows a change of the language. */
type Line = (t: ThesesText) => string;

/** What the app says above every page until the person closes it. */
export interface Notice {
  lines: Line[];
  /** The lines are about these files, which were just saved. */
  files?: string[];
  dataMissing?: boolean;
  warn?: boolean;
  /** Something did not work, and the lines say what. */
  wrong?: boolean;
  /** The error is in the list of results. */
  failed?: "save" | "open";
}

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
  const [notice, setNotice] = useState<Notice | null>(null);
  /** Results are being written in a file to hand in. */
  const [exporting, setExporting] = useState(false);
  const { path } = outputs;
  const hasWork = outputs.items.length > 0 || outputs.chapter !== null || outputs.comments.length > 0 || outputs.prior.questions.length > 0 || outputs.words.names.length + outputs.words.terms.length > 0 || outputs.shelf.all.length > 0 || analysis.source?.type === "file" || analysis.offer !== null;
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
    const dest = await pickSaveFileDialog(t.save, first, EXTENSION, t.fileKind);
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

  const show = (file: string, before: Line[]) => async () => {
    // When the file cannot be read, the open thesis stays.
    const opened = await outputs.openFrom(file);
    if (opened === undefined) return setNotice({ lines: before, failed: "open" });
    onSwitched();
    const { work, id } = opened;
    const found = work ? await analysis.continueWith(work, id) : (analysis.close(), true);
    setNotice({ lines: [...before, (t) => t.opened(thesisName(file))], dataMissing: !found });
  };
  const empty = (before: Line[]) => async () => {
    outputs.startEmpty();
    analysis.close();
    onSwitched();
    setNotice({ lines: [...before, (t) => (path ? t.fresh : t.freshUnsaved)] });
  };

  /** Nothing of the open thesis is lost on the way: its file gets the changes, or the person is asked. */
  const leave = async (next: (before: Line[]) => () => Promise<void>) => {
    setNotice(null);
    if (busy) return setNotice({ lines: [(t) => t.wait], warn: true });
    if (path) {
      if (await saveIn(path, false, unsaved ? "changed" : "same")) await next(unsaved ? [(t) => t.savedFirst(thesisName(path))] : [])();
      // The person can still go on, with the thesis in another place or without it.
      else setAsked({ next: next([]), elsewhere: true });
      return;
    }
    if (hasWork) return setAsked({ next: next([]), elsewhere: false });
    await next([])();
  };

  const open = async (file: string) => {
    if (!samePlace(file, path) || busy) return leave((before) => show(file, before));
    // The same file again may be a wish to go back to it, so the changes are never saved over it unasked.
    setNotice(null);
    if (unsaved) setAsked({ next: show(file, []), elsewhere: false });
    else await show(file, [])();
  };
  /** A second file with everything in it, for another try at the same thesis. This one and the open one stay as they are. */
  const duplicate = async (from: string) => {
    const dest = await pickSaveFileDialog(t.copyIt, copyOf(from), EXTENSION, t.fileKind);
    if (!dest || samePlace(dest, from)) return;
    // The open thesis would lose its file without a word.
    if (samePlace(dest, path)) return setNotice({ lines: [(w) => w.inUse(thesisName(dest))], warn: true });
    try {
      await api.saveOutputFile(dest, (await api.openOutputFile(from)) as OutputFile);
      rememberThesis(dest);
      setNotice({ lines: [(w) => w.copied(thesisName(dest))], files: [dest] });
    } catch (e) {
      setNotice({ lines: [() => explainOutputError(e, locale)], wrong: true });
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

  return { name: path ? thesisName(path) : null, path, hasWork, busy, unsaved, saving: outputs.busy, can: api.isTauri(), exporting, setExporting, save, saveAs, saveElsewhere, open, start, begin, showFile, duplicate, asking: asked !== null, elsewhere: asked?.elsewhere === true, answer, notice, setNotice };
}
