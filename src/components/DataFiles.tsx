import React, { useState } from "react";
import { Copy, FileSpreadsheet, FolderOpen, Layers, PencilLine, X } from "lucide-react";
import { useI18n } from "../i18n";
import { dataFilesText } from "../i18n/dataFiles";
import { measurementsText } from "../i18n/measurements";
import { thesesText } from "../i18n/theses";
import { copyName, nameOf, openEntry, type DataEntry } from "../views/dataShelf";
import type { Left } from "../views/measurements";
import type { useDataAnalysis } from "../views/useDataAnalysis";
import type { useOutputs } from "../views/useOutputs";
import "../styles/ease.css";
import { ActionMenu, type Entry } from "./ActionMenu";
import { ConfirmDialog } from "./ConfirmDialog";
import { Mixed } from "./Mixed";

type Session = ReturnType<typeof useDataAnalysis>;
type Outputs = ReturnType<typeof useOutputs>;

/** The question before a copy is made or a name is changed. */
export function useDataActs(session: Session, outputs: Outputs) {
  const { locale } = useI18n();
  const t = dataFilesText[locale];
  const [asked, setAsked] = useState<{ what: "copy" | "name"; entry: DataEntry } | null>(null);
  const [name, setName] = useState("");
  const [clean, setClean] = useState(false);
  const { shelf } = outputs;
  const ask = (what: "copy" | "name", entry: DataEntry) => {
    setName(what === "copy" ? copyName(shelf, entry, t.ending) : nameOf(entry));
    setClean(false);
    setAsked({ what, entry });
  };
  const confirm = () => {
    if (!asked) return;
    const { what, entry } = asked;
    setAsked(null);
    if (what === "name") outputs.renameData(entry.id, name === entry.work.fileName ? "" : name);
    else session.duplicate(entry.id, name.trim() || copyName(shelf, entry, t.ending), clean);
  };
  const copying = asked?.what === "copy";
  const dialog = (
    <ConfirmDialog
      open={asked !== null}
      title={copying ? t.copyTitle : t.renameTitle}
      description={copying ? t.copyText : t.renameText}
      confirmLabel={copying ? t.make : t.save}
      onCancel={() => setAsked(null)}
      onConfirm={confirm}
    >
      <div className="stack">
        <label>
          <span className="field-label">{copying ? t.copyName : t.newName}</span>
          <input
            data-first
            className="input"
            dir="auto"
            maxLength={60}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              // Enter also ends a word of a keyboard that builds it from several keys.
              if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
              // Else the same press goes on to the button that gets the focus back.
              e.preventDefault();
              confirm();
            }}
          />
        </label>
        {copying && (
          <div role="radiogroup" aria-label={t.copyTitle}>
            {[false, true].map((plain) => (
              <label key={String(plain)} className="check-row">
                <input type="radio" name="copy-with" checked={clean === plain} onChange={() => setClean(plain)} />
                <span>{plain ? t.clean : t.same}</span>
              </label>
            ))}
          </div>
        )}
      </div>
    </ConfirmDialog>
  );
  return { ask, dialog };
}

/** Takes data out of the list; without an id, those that wait to be continued. What waits goes with its entry, and comes back with it. */
export function takeOut(session: Session, outputs: Outputs, id?: string) {
  const { open } = session.park();
  if (session.offer && (id ?? open) === open) session.forget();
  const gone = id ?? open;
  if (gone) outputs.removeData(gone);
}

/** The data files of the thesis and their copies, each with its own preparation, and the way from one to another. */
export const DataFiles: React.FC<{ session: Session; outputs: Outputs; onAsk: ReturnType<typeof useDataActs>["ask"]; onCompare: (columns: string[]) => void; onLeft: (left: Left) => void }> = ({ session, outputs, onAsk, onCompare, onLeft }) => {
  const { locale } = useI18n();
  const t = dataFilesText[locale];
  const m = measurementsText[locale];
  const { shelf, removedData } = outputs;
  const { data, source, offer, busy, switched } = session;
  const isOpen = (e: DataEntry) => e.id === shelf.open && data !== null && source?.type === "file";
  const others = shelf.all.filter((e) => !(e.id === shelf.open && (isOpen(e) || offer !== null)));
  const wait = busy !== null && thesesText[locale].wait;
  const entries = (e: DataEntry): Entry[] => [
    { id: "open", label: t.open, icon: FolderOpen, off: isOpen(e) ? t.openNow : wait, run: () => session.openEntry(e.id) },
    { id: "copy", label: t.duplicateAct, icon: Copy, off: wait, run: () => onAsk("copy", e) },
    ...(e.combined ? [{ id: "combine", label: m.again, icon: Layers, off: wait, run: () => session.measure(m.names, e) }] : []),
    { id: "rename", label: t.rename, icon: PencilLine, run: () => onAsk("name", e) },
    "line",
    { id: "remove", label: t.remove, hint: t.removeHint, icon: X, off: isOpen(e) ? t.openNow : wait, run: () => takeOut(session, outputs, e.id) },
  ];
  const facts = ({ name, work }: DataEntry) => [name && work.fileName, work.sheet && t.sheet(work.sheet), work.rows !== undefined && t.people(work.rows)].filter((x): x is string => Boolean(x));
  const original = shelf.all.find((e) => e.id === switched?.original);
  return (
    <>
      {switched && openEntry(shelf) && (
        <div className="callout callout-ok thesis-notice" role="status">
          <p>{switched.what === "copied" ? t.nowIn(switched.name) : switched.what === "combined" ? m.done(switched.name) : t.returned(switched.name)}</p>
          {switched.pair && switched.pair.length > 1 && (
            <button type="button" className="btn btn-sm btn-primary" onClick={() => onCompare(switched.pair!)} disabled={busy !== null}>
              {m.compare}
            </button>
          )}
          {switched.left && (
            <button type="button" className="btn btn-sm" onClick={() => onLeft(switched.left!)} disabled={busy !== null}>
              {m.whoLeft}
            </button>
          )}
          {original && (
            <button type="button" className="btn btn-sm" onClick={() => session.openEntry(original.id)} disabled={busy !== null}>
              {t.original}
            </button>
          )}
        </div>
      )}
      {removedData && (
        <div className="callout callout-info thesis-notice" role="status">
          <p>{t.removed(nameOf(removedData.entry))}</p>
          <button type="button" className="btn btn-sm" onClick={outputs.undoRemoveData}>
            {t.undo}
          </button>
        </div>
      )}
      {others.length > 0 && (
        <section className="theses data-files" aria-labelledby="data-files-title">
          <div>
            <h2 className="sheet-title" id="data-files-title">{t.title}</h2>
            <p className="sheet-meta">{t.what}</p>
          </div>
          <ul className="recent">
            {shelf.all.map((e) => (
              <li key={e.id} aria-current={isOpen(e) ? "true" : undefined}>
                {e.from ? <Copy size={18} aria-hidden="true" /> : <FileSpreadsheet size={18} aria-hidden="true" />}
                {isOpen(e) ? (
                  <strong><Mixed>{nameOf(e)}</Mixed></strong>
                ) : (
                  <button type="button" className="recent-open" onClick={() => session.openEntry(e.id)} disabled={busy !== null}>
                    <Mixed>{nameOf(e)}</Mixed>
                  </button>
                )}
                <span className="sheet-meta">
                  {(isOpen(e) ? [t.openNow] : facts(e)).map((fact, i) => (
                    <React.Fragment key={fact}>
                      {i > 0 && " · "}
                      <Mixed>{fact}</Mixed>
                    </React.Fragment>
                  ))}
                </span>
                <ActionMenu label={t.actsOf(nameOf(e))} entries={entries(e)} dots end className="btn btn-sm" />
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
};
