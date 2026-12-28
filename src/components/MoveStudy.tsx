import React, { useEffect, useMemo, useState } from "react";
import { STUDY_PACK, api, pickSaveFileDialog } from "../api/client";
import { useI18n } from "../i18n";
import { explainMove, moveText } from "../i18n/moveStudy";
import { thesisName } from "../recentTheses";
import type { FoundFile } from "../types/studyMove";
import { aboutStudy, asKnown, filesOf, hasPrinted, type StudyFile } from "../views/studyMove";
import type { OutputFile } from "../views/outputs";
import { ConfirmDialog } from "./ConfirmDialog";
import { Mixed } from "./Mixed";
import { fileNameOf } from "./SavedFiles";

/** What was written: the file, how many data files are in it, and the names of those that are not. */
export interface TakenAlong {
  dest: string;
  files: number;
  left: string[];
}

/** One file with the whole study, for another computer. People's answers go along only when the person chooses them, one file at a time or all. */
export const MoveStudy: React.FC<{
  /** The thesis as it would be saved now. */
  study: OutputFile;
  /** The file of the thesis; null while it has none. */
  thesis: string | null;
  /** The first name for the new file. */
  first: string;
  onClose: () => void;
  onDone: (taken: TakenAlong) => void;
}> = ({ study, thesis, first, onClose, onDone }) => {
  const { locale } = useI18n();
  const t = moveText[locale];
  const files = useMemo(() => filesOf(study, thesis), [study, thesis]);
  const [looked, setLooked] = useState<{ files: StudyFile[]; found: (FoundFile | null)[] } | null>(null);
  // The study comes once more when its files were found in another place meanwhile.
  const found = looked?.files === files ? looked.found : null;
  const [ticked, setTicked] = useState<string[]>([]);
  const chosen = files.filter((f) => ticked.includes(f.paths[0]));
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<unknown>(null);

  // A path on a network makes Windows sign in there, so only the others are looked at without being asked.
  const look = async (which: StudyFile[]) => {
    const seen = await api.findStudyFiles(which.map(asKnown));
    return new Map(which.map((f, i) => [f, seen[i]]));
  };
  useEffect(() => {
    let current = true;
    look(files.filter((f) => !f.far)).then(
      (seen) => current && setLooked({ files, found: files.map((f) => seen.get(f) ?? null) }),
      (e: unknown) => current && (setLooked({ files, found: files.map(() => null) }), setFailed(e)),
    );
    return () => {
      current = false;
    };
  }, [files]);

  const stateOf = (f: StudyFile) => found?.[files.indexOf(f)]?.state;
  const canGo = (f: StudyFile) => f.far || stateOf(f) === "here" || stateOf(f) === "changed";
  const able = files.filter(canGo);
  // Numbers from before are in the thesis, and nothing here can be done about their file.
  const shown = files.filter((f) => canGo(f) || !(f.before || f.moved));
  const toggle = ({ paths: [place] }: StudyFile) => setTicked((all) => (all.includes(place) ? all.filter((x) => x !== place) : [...all, place]));

  const make = async () => {
    setFailed(null);
    setBusy(true);
    try {
      const dest = await pickSaveFileDialog(t.title, first, STUDY_PACK, t.kind);
      if (!dest) return;
      // A file on the network was not looked at before.
      const far = await look(chosen.filter((f) => f.far));
      const shaOf = (f: StudyFile) => (f.far ? far.get(f) : found?.[files.indexOf(f)])?.sha256 ?? null;
      if (chosen.some((f) => shaOf(f) === null)) throw "data_error|study_file_gone|";
      const packed = files.map((f) => ({ paths: f.paths, sha256: chosen.includes(f) ? shaOf(f) : null, about: { data: f.entries, readAs: f.known, results: f.results } }));
      await api.saveStudyPack(dest, thesis !== null ? thesisName(thesis) : fileNameOf(dest).replace(new RegExp(`\\.${STUDY_PACK}$`, "i"), ""), study, packed, await aboutStudy(study));
      onDone({ dest, files: chosen.length, left: shown.filter((f) => !chosen.includes(f)).map((f) => f.name) });
    } catch (e) {
      setFailed(e);
    } finally {
      setBusy(false);
    }
  };

  /** Two files can have one name. Their folders tell them apart. */
  const folderOf = (f: StudyFile) => (files.some((x) => x !== f && x.name.toLowerCase() === f.name.toLowerCase()) ? f.paths[0].split(/[\\/]/).at(-2) : null);
  const facts = (f: StudyFile) => [folderOf(f) && t.folder(folderOf(f)!), f.people !== null && t.people(f.people), f.results > 0 && t.results(f.results), f.measured && t.measured, f.before && t.before].filter(Boolean).join(locale === "ar" ? "، " : ", ");
  const says = (f: StudyFile) => (f.far ? t.far : stateOf(f) === "changed" ? t.changed : canGo(f) ? null : t.gone);
  return (
    <ConfirmDialog
      open
      title={t.title}
      description={t.intro}
      confirmLabel={t.make}
      busy={found === null}
      // What is being written is not stopped half-way.
      held={busy}
      requireAckLabel={chosen.length > 0 ? t.ack : undefined}
      onCancel={onClose}
      onConfirm={make}
    >
      {files.length === 0 ? (
        <p>{t.noFiles}</p>
      ) : found === null ? (
        <p role="status">{t.looking}</p>
      ) : (
        <fieldset className="da-field move-files">
          <legend>{t.files}</legend>
          {able.length > 1 && (
            <label className="check-row">
              <input type="checkbox" checked={able.every((f) => chosen.includes(f))} disabled={busy} onChange={(e) => setTicked(e.target.checked ? able.map((f) => f.paths[0]) : [])} />
              <span>{t.all}</span>
            </label>
          )}
          {shown.map((f) => (
            <label key={f.paths[0]} className="check-row" title={f.paths[0]}>
              <input type="checkbox" checked={chosen.includes(f)} disabled={busy || !canGo(f)} onChange={() => toggle(f)} />
              <span>
                <Mixed>{f.name}</Mixed> <span className="sheet-meta">{facts(f)}</span>
                {says(f) && <span className="move-says">{says(f)}</span>}
              </span>
            </label>
          ))}
        </fieldset>
      )}
      {chosen.length > 0 ? <p className="callout callout-warn">{t.warning}</p> : files.length > 0 && <p className="sheet-meta">{t.without}</p>}
      {hasPrinted(study.items) && <p className="callout callout-warn">{t.printed}</p>}
      <p className="sheet-meta">{t.stays}</p>
      <p className="sheet-meta">{t.others}</p>
      {busy && <p role="status">{t.making}</p>}
      {failed !== null && (
        <p className="callout callout-err" role="alert">
          {explainMove(failed, locale)}
        </p>
      )}
    </ConfirmDialog>
  );
};
