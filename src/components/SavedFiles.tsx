import React, { useState } from "react";
import { ExternalLink, FolderOpen } from "lucide-react";
import { api } from "../api/client";
import { useI18n } from "../i18n";
import { isolated } from "../i18n/direction";
import { savedFilesText } from "../i18n/savedFiles";
import "../styles/saved-files.css";
import { Mixed } from "./Mixed";

/** The kinds that a person opens to read. The desktop app holds the same list and has the last word. */
const OPENS = ["docx", "xlsx", "pptx", "pdf", "html", "png", "svg", "jpg", "jpeg", "csv", "tsv", "txt", "sav", "sps", "mcpb"];

export const fileNameOf = (path: string) => path.split(/[\\/]/).pop() || path;
const opens = (path: string) => OPENS.includes(path.split(".").pop()?.toLowerCase() ?? "");

/** What went wrong, in the words of the person. */
export const whyNotOpened = (error: unknown, locale: "ar" | "en") => {
  const t = savedFilesText[locale];
  const code = (error instanceof Error ? error.message : String(error)).split("|")[1];
  return code === "saved_gone" ? t.gone : code === "saved_no_program" ? t.noProgram : t.failed;
};

/** Said wherever a file was saved: its name, and the two things that a person does next. `children`: a sentence of its own that names the file. `announced`: what stands around it is read aloud already. */
export const SavedFiles: React.FC<{ files: string[]; children?: React.ReactNode; announced?: boolean }> = ({ files, children, announced }) => {
  const { locale } = useI18n();
  const t = savedFilesText[locale];
  const [error, setError] = useState<unknown>(null);
  const attempt = (work: Promise<void>) => {
    setError(null);
    work.catch(setError);
  };
  const several = files.length > 1;
  return (
    <div className="saved-files">
      <div className="saved-files-line">
        <span className="saved-files-says" role={announced ? undefined : "status"}>
          {children ?? (
            <>
              {t.saved}{" "}
              {files.map((path, i) => (
                <React.Fragment key={path}>
                  {i > 0 && (locale === "ar" ? "، " : ", ")}
                  <Mixed title={path}>{fileNameOf(path)}</Mixed>
                </React.Fragment>
              ))}
            </>
          )}
        </span>
        {api.isTauri() && (
          <span className="saved-files-acts">
            {files.filter(opens).map((path) => (
              <button key={path} type="button" className="btn btn-sm" onClick={() => attempt(api.openSaved(path))}>
                <ExternalLink size={14} aria-hidden="true" />
                {several ? t.openNamed(isolated(fileNameOf(path), locale)) : t.open}
              </button>
            ))}
            {files.length > 0 && (
              <button type="button" className="btn btn-sm" onClick={() => attempt(api.showSaved(files[0]))}>
                <FolderOpen size={14} aria-hidden="true" />
                {several ? t.showBoth : t.show}
              </button>
            )}
          </span>
        )}
      </div>
      {error !== null && (
        <p className="saved-files-error" role="alert">
          {whyNotOpened(error, locale)}
        </p>
      )}
    </div>
  );
};
