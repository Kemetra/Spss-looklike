import React, { useEffect, useRef } from "react";
import { Check, FilePlus2, FileSpreadsheet, FolderOpen, FolderSearch, LayoutTemplate, NotebookText, Save, SaveAll, SlidersHorizontal, Usb } from "lucide-react";
import { useI18n } from "../i18n";
import { moveText } from "../i18n/moveStudy";
import { templateText } from "../i18n/template";
import { thesesText } from "../i18n/theses";
import { samePlace, thesisName, useRecentTheses } from "../recentTheses";
import type { OutputItem } from "../views/outputs";
import { shortKinds, useExport } from "../views/useExport";
import type { useTheses } from "../views/useTheses";
import { ActionMenu, keepsOwnList, type Act, type Entry } from "./ActionMenu";

const RECENT = 3;

/** What was typed counts when the person leaves its field, so the field is left first, and taken again once the page is drawn with it. */
function afterTyping(then: () => void) {
  const field = document.activeElement;
  const typing = field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement;
  const at = typing ? field.selectionStart : null;
  if (typing) field.blur();
  setTimeout(() => {
    if (typing) {
      // The title of a result is a new field after each change.
      const again = field.isConnected ? field : (document.getElementById(field.id) as typeof field | null);
      again?.focus({ preventScroll: true });
      if (at !== null) again?.setSelectionRange(at, at);
    }
    then();
  }, 0);
}

/** The keys by their place on the keyboard, so that they work while it writes Arabic. */
function pressed(e: KeyboardEvent): string | null {
  // AltGr writes letters on some keyboards, and arrives as Ctrl and Alt together.
  if (!e.ctrlKey || e.altKey || e.metaKey) return null;
  return `Ctrl+${e.shiftKey ? "Shift+" : ""}${e.code.replace(/^Key/, "")}`;
}
/** They would load the screen again, or print it with its buttons. */
const BROWSER_KEYS = ["Ctrl+R", "Ctrl+Shift+R", "Ctrl+P"];

/** Everything about the thesis as a file, the keys that do the same, and its name with what is saved of it. */
export const FileMenu: React.FC<{
  theses: ReturnType<typeof useTheses>;
  items: OutputItem[];
  /** Opens a thesis, data or SPSS output, as if it was dropped on the window. */
  onOpen: () => void;
  /** null while no data is open. */
  onSaveData: (() => void) | null;
  onSettings: () => void;
  /** Shows what a template of the open thesis holds, before it is saved. */
  onSaveTemplate: () => void;
  onStartTemplate: () => void;
}> = ({ theses, items, onOpen, onSaveData, onSettings, onSaveTemplate, onStartTemplate }) => {
  const { locale } = useI18n();
  const t = thesesText[locale];
  const template = templateText[locale];
  const recent = useRecentTheses();
  const { name, path, hasWork, unsaved, saving, busy } = theses;
  const exports = useExport(items, theses);
  const wait = busy && t.wait;
  const toSave = path ? unsaved : hasWork;

  const start: Act = { id: "new", label: t.start, icon: FilePlus2, keys: "Ctrl+N", off: !path && !hasWork ? t.isNew : wait, run: theses.start };
  const open: Act = { id: "open", label: t.openAny, hint: t.openAnyHint, icon: FolderOpen, keys: "Ctrl+O", off: wait, run: onOpen };
  // A file that was moved or deleted since is written again, so saving twice is never refused.
  const save: Act = { id: "save", label: t.save, icon: Save, keys: "Ctrl+S", hint: path && !unsaved ? t.allSaved : undefined, off: !path && !hasWork ? t.nothingYet : saving && t.saving, run: theses.save };
  const saveAs: Act = { id: "save-as", label: t.saveAs, hint: t.saveAsHint, icon: SaveAll, keys: "Ctrl+Shift+S", off: !path && !hasWork ? t.nothingYet : saving && t.saving, run: theses.saveAs };
  const others = recent.filter((r) => !samePlace(r.path, path)).slice(0, RECENT);
  const entries: Entry[] = [
    start,
    open,
    { id: "from-template", label: template.startAct, hint: template.startHint, icon: LayoutTemplate, off: wait, run: onStartTemplate },
    ...(others.length > 0 ? [{ head: t.recent }, ...others.map((r): Act => ({ id: `recent-${r.path}`, label: thesisName(r.path), own: true, icon: NotebookText, off: wait, run: () => theses.open(r.path) }))] : []),
    "line",
    save,
    saveAs,
    ...(path ? [{ id: "show", label: t.showFile, icon: FolderSearch, run: theses.showFile } as Act] : []),
    { id: "move", label: moveText[locale].act, hint: moveText[locale].hint, icon: Usb, off: !path && !hasWork ? t.nothingYet : wait, run: theses.startMoving },
    "line",
    { head: t.exportAll, acts: shortKinds(exports.all()) },
    { id: "template", label: template.saveAct, hint: template.saveHint, icon: LayoutTemplate, off: onSaveData ? wait : t.noData, run: onSaveTemplate },
    { id: "spss", label: t.dataForSpss, icon: FileSpreadsheet, off: onSaveData ? wait : t.noData, run: () => onSaveData?.() },
    "line",
    { id: "settings", label: t.settings, hint: t.settingsHint, icon: SlidersHorizontal, run: onSettings },
  ];

  const latest = useRef({ acts: [start, open, save, saveAs], theses, wait: t.wait });
  latest.current = { acts: [start, open, save, saveAs], theses, wait: t.wait };
  useEffect(() => {
    if (!latest.current.theses.can) return;
    const onKey = (e: KeyboardEvent) => {
      const keys = pressed(e);
      if (e.code === "F5" || (keys && BROWSER_KEYS.includes(keys))) return e.preventDefault();
      if (e.defaultPrevented || !latest.current.acts.some((a) => a.keys === keys)) return;
      e.preventDefault();
      if (e.repeat || document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
      afterTyping(() => {
        const act = latest.current.acts.find((a) => a.keys === keys);
        if (!act) return;
        if (!act.off) act.run();
        // Nothing to save needs no words. Something that waits does.
        else if (act.off === latest.current.wait) latest.current.theses.setNotice({ lines: [(w) => w.wait], warn: true });
      });
    };
    // The browser's own list has "Refresh" and "Save as", which know nothing of the thesis.
    const onList = (e: MouseEvent) => {
      if (!keepsOwnList(e.target)) e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("contextmenu", onList);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("contextmenu", onList);
    };
  }, []);

  if (!theses.can) return null;
  return (
    <>
      <ActionMenu label={t.file} entries={entries} className="top-menu" />
      {(path || hasWork) && (
        <div className="top-thesis">
          {name && <bdi title={path ?? undefined}>{name}</bdi>}
          <span className="top-state" aria-live="polite">
            {!toSave && !saving && <Check size={14} aria-hidden="true" />}
            {saving ? t.saving : !toSave ? t.saved : path ? "" : t.hereOnly}
          </span>
          {toSave && !saving && (
            <button type="button" className="top-save" onClick={theses.save} title={path ? t.changed : t.saveNote}>
              <Save size={14} aria-hidden="true" />
              {path ? t.saveChanges : t.save}
            </button>
          )}
        </div>
      )}
    </>
  );
};
