import { useState } from "react";
import { api, pickOpenFileDialog, pickSaveFileDialog } from "../api/client";
import { useI18n } from "../i18n";
import { outputsText } from "../i18n/outputs";
import { thesesText, type ThesesText } from "../i18n/theses";
import { thesisName } from "../recentTheses";
import type { useDataAnalysis } from "./useDataAnalysis";
import type { useOutputs } from "./useOutputs";

const EXTENSION = "tsout";
/** Kept as a question to the texts, so it follows a change of the language. */
type Line = (t: ThesesText) => string;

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
  const words = outputsText[locale];
  /** What waits until the person says what happens to the open thesis. */
  const [asked, setAsked] = useState<(() => Promise<void>) | null>(null);
  const [notice, setNotice] = useState<{ lines: Line[]; dataMissing?: boolean; warn?: boolean; failed?: boolean } | null>(null);
  const { path } = outputs;
  const hasWork = outputs.items.length > 0 || outputs.chapter !== null || outputs.comments.length > 0 || outputs.prior.questions.length > 0 || outputs.words.names.length + outputs.words.terms.length > 0 || analysis.source?.type === "file" || analysis.offer !== null;
  const busy = blocked || outputs.busy || analysis.busy !== null;

  /** The data that go with the thesis. A file that was only opened beside it, and gave it no result, does not take their place unasked. */
  const workOf = (asked: boolean) => {
    const now = analysis.snapshot() ?? analysis.offer ?? null;
    const own = outputs.work;
    if (asked || !now || !own || now.sha256 === own.sha256 || (now.source.type === "file" && own.source.type === "file" && now.source.path === own.source.path)) return now;
    return outputs.items.some((i) => i.kind === "analysis" && i.result.fileSha256 === now.sha256) ? now : own;
  };

  const saveAs = async (asked: boolean): Promise<boolean> => {
    const dest = path ?? (await pickSaveFileDialog(t.save, `${words.defaultName}.${EXTENSION}`, EXTENSION, words.fileKind));
    // Work that still waits on the start page belongs to this thesis as well.
    if (!dest) return false;
    const done = (await outputs.saveTo(dest, workOf(asked))) === true;
    setNotice(done ? null : { lines: [], failed: true });
    return done;
  };
  const save = () => saveAs(true);

  const show = (file: string, before: Line[]) => async () => {
    // When the file cannot be read, the open thesis stays.
    const work = await outputs.openFrom(file);
    if (work === undefined) return setNotice({ lines: before, failed: true });
    onSwitched();
    const found = work ? await analysis.continueWith(work) : (analysis.close(), true);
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
      // The choices for the data belong to it too, and they change without a mark.
      if (await saveAs(false)) await next(outputs.unsaved ? [(t) => t.savedFirst(thesisName(path))] : [])();
      // Its place may be gone, such as a memory stick. The person can still go on.
      else setAsked(() => next([]));
      return;
    }
    if (hasWork) return setAsked(() => next([]));
    await next([])();
  };

  const open = async (file: string) => {
    if (file !== path || busy) return leave((before) => show(file, before));
    // The same file again may be a wish to go back to it, so the changes are never saved over it unasked.
    setNotice(null);
    if (outputs.unsaved) setAsked(() => show(file, []));
    else await show(file, [])();
  };
  const pick = async () => {
    const file = await pickOpenFileDialog(t.open, EXTENSION, words.fileKind);
    if (file) await open(file);
  };
  const start = () => leave(empty);

  const answer = async (first: "save" | "leave" | "stay") => {
    const next = asked;
    setAsked(null);
    if (!next || first === "stay") return;
    if (first === "save" && !(await save())) return;
    await next();
  };

  return { name: path ? thesisName(path) : null, path, hasWork, busy, unsaved: outputs.unsaved, can: api.isTauri(), save, open, pick, start, asking: asked !== null, answer, notice, setNotice };
}
