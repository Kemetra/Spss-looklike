import React from "react";
import { FileDown, Maximize2, Minimize2 } from "lucide-react";
import { api } from "../api/client";
import { useI18n } from "../i18n";
import { explainOutputError } from "../i18n/outputs";
import { FileLanguagePicker, type Saved } from "../views/thesisFiles";
import { useFocus } from "./WorkPanes";
import "../styles/chapter.css";

/** The line above a page that will be saved. It stays in sight: what the page is, the language of the file, the page alone, and the ways to save it. */
export const PaperHead: React.FC<{
  says: React.ReactNode;
  /** The button that leaves only the page: "Chapter only". */
  only: string;
  /** The ways to save it. The last one is the usual one. Nothing can be saved before there is something on the page. */
  files: { name: string; save: () => void }[];
  /** "Saving...", while a file is being written. */
  saving: string | false;
  saved: Saved;
  savedText: (file: string) => string;
  /** What to do with the file. */
  hint?: string;
  /** Another step comes before saving, so its button is not the filled one. */
  later?: boolean;
}> = ({ says, only, files, saving, saved, savedText, hint, later }) => {
  const { locale, tx } = useI18n();
  const { focused, setFocused } = useFocus();
  const name = focused ? tx("Show everything", "أظهر كل شيء") : only;
  return (
    <header className="cw-head">
      <div className="cw-bar">
        <p className="cw-says">{says}</p>
        {files.length > 0 && <FileLanguagePicker />}
        <div className="cw-files">
          <button type="button" className="btn btn-sm" aria-pressed={focused} title={name} aria-label={name} onClick={() => setFocused(!focused)}>
            {focused ? <Minimize2 size={15} aria-hidden="true" /> : <Maximize2 size={15} aria-hidden="true" />}
            {focused && name}
          </button>
          {api.isTauri() &&
            files.map((f, i) => {
              const usual = i === files.length - 1;
              return (
                <button key={f.name} type="button" className={usual && !later ? "btn btn-sm btn-primary" : "btn btn-sm"} onClick={f.save} disabled={saving !== false}>
                  <FileDown size={15} aria-hidden="true" />
                  {(usual && saving) || f.name}
                </button>
              );
            })}
        </div>
      </div>
      {saved &&
        ("file" in saved ? (
          <p role="status">
            {savedText(saved.file)} {hint && <span className="sheet-meta">{hint}</span>}
          </p>
        ) : (
          <p className="callout callout-err" role="alert">
            {explainOutputError(saved.error, locale)}
          </p>
        ))}
    </header>
  );
};
