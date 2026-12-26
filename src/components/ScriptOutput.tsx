import React, { useState } from "react";
import { FileDown } from "lucide-react";
import { api, pickSaveFileDialog } from "../api/client";
import { useI18n } from "../i18n";
import { outputsText } from "../i18n/outputs";
import { scriptFacts, scriptText } from "../i18n/scripts";
import type { ScriptBlock, ScriptResult } from "../types/scripts";
import { keptScript } from "../views/outputs";
import type { ShownScript } from "../views/useScripts";
import { LookFrame } from "./LookFrame";
import { Mixed } from "./Mixed";
import { RText } from "./RText";
import { SavedFiles } from "./SavedFiles";

/** What a script showed, in the order R produced it. The output list shows the same without the buttons. */
export const ScriptBody: React.FC<{
  code: string | null;
  result: Omit<ScriptResult, "files">;
  busy?: boolean;
  onInstall?: (name: string) => void;
  onSave?: (file: string) => void;
  /** The file that was saved last, and where. */
  saved?: { name: string; path: string } | null;
}> = ({ code, result, busy, onInstall, onSave, saved }) => {
  const { locale } = useI18n();
  const t = scriptText[locale];
  const codeLines = (code ?? "").split("\n");

  let plots = 0;
  const show = (block: ScriptBlock, i: number) => {
    if (block.type === "text") {
      return (
        <div key={i}>
          <pre className="rs-output" dir="ltr">
            <RText text={block.text} />
          </pre>
          {block.leftOut > 0 && <p className="sheet-meta">{t.leftOut(block.leftOut)}</p>}
        </div>
      );
    }
    if (block.type === "table") {
      const cut = block.totalRows > block.rows.length || block.totalColumns > block.headers.length - 1;
      return (
        <div key={i}>
          <div className="table-scroll" dir="ltr">
            <table className="data-table rs-table">
              <thead>
                <tr>
                  {block.headers.map((h, j) => (
                    <th key={j}>
                      <Mixed>{h}</Mixed>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {block.rows.map((row, r) => (
                  <tr key={r}>
                    {row.map((cell, j) => (
                      <td key={j} className="tabular">
                        <Mixed>{cell}</Mixed>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {cut && <p className="sheet-meta">{t.tableCut(block.totalRows, block.totalColumns)}</p>}
        </div>
      );
    }
    if (block.type === "plot") {
      plots += 1;
      return (
        <figure key={i} className="rs-plot">
          <img src={`data:image/png;base64,${block.image}`} alt={t.plot(plots)} />
          {onSave && (
            <figcaption className="row-wrap">
              <button type="button" className="btn btn-sm" onClick={() => onSave(block.file)}>
                <FileDown size={14} aria-hidden="true" />
                {t.savePlot}
              </button>
              {saved?.name === block.file && <SavedFiles files={[saved.path]} />}
            </figcaption>
          )}
        </figure>
      );
    }
    const line = block.line ? codeLines[block.line - 1]?.trim() : "";
    return (
      <div key={i} className="callout callout-err" role="alert">
        <div className="rs-error">
          <strong>{block.line ? t.errorAt(block.line) : t.error}</strong>
          {line && (
            <pre dir="ltr" className="mono">
              <RText text={line} />
            </pre>
          )}
          {block.missingLibrary ? (
            <>
              <p>{t.missing(`\u2066${block.missingLibrary}\u2069`)}</p>
              {onInstall && (
                <button type="button" className="btn" disabled={busy} onClick={() => onInstall(block.missingLibrary!)}>
                  {t.install(`\u2066${block.missingLibrary}\u2069`)}
                </button>
              )}
            </>
          ) : (
            <pre dir="ltr" className="mono">
              <RText text={block.text} />
            </pre>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      <p role="status">{result.status === "finished" && result.blocks.length === 0 ? t.nothing : t.status[result.status]}</p>
      <LookFrame>{result.blocks.map(show)}</LookFrame>
      {result.shortened && <p className="callout callout-warn">{t.shortened}</p>}
    </>
  );
};

export const ScriptFacts: React.FC<{ result: Omit<ScriptResult, "files"> }> = ({ result }) => {
  const { locale } = useI18n();
  return (
    <div className="sheet-meta">
      {scriptFacts(result, locale).map((fact) => (
        <p key={fact}>{fact}</p>
      ))}
    </div>
  );
};

/** The output of the person's own script, in the order R produced it. */
export const ScriptOutput: React.FC<{
  shown: ShownScript;
  /** Whether the script and the open file are still the ones that produced it. */
  current: boolean;
  /** Whether its plots and files can still be saved. */
  kept: boolean;
  busy: boolean;
  onInstall: (name: string) => void;
  onError: (e: unknown) => void;
  onShowOutputs: () => void;
}> = ({ shown, current, kept, busy, onInstall, onError, onShowOutputs }) => {
  const { locale } = useI18n();
  const t = scriptText[locale];
  const { result } = shown;
  const [saved, setSaved] = useState<{ name: string; path: string } | null>(null);
  const canSave = kept && api.isTauri();

  const saveFile = async (name: string) => {
    const dot = name.lastIndexOf(".");
    const dest = await pickSaveFileDialog(t.saveFile, name, dot > 0 ? name.slice(dot + 1) : "txt");
    if (!dest) return;
    onError(null);
    try {
      await api.saveScriptFile(name, dest);
      setSaved({ name, path: dest });
    } catch (e) {
      onError(e);
    }
  };

  return (
    <section className="sheet stack" aria-label={t.result}>
      {keptScript(shown.result) && (
        <p className="row-wrap sheet-meta rs-kept">
          <span>{outputsText[locale].kept}</span>
          <button type="button" className="btn btn-sm" onClick={onShowOutputs}>
            {outputsText[locale].show}
          </button>
        </p>
      )}
      <div>
        <h2 className="sheet-title">{t.result}</h2>
        <p className="sheet-meta">{t.fromScript}</p>
      </div>
      {!current && <p className="callout callout-warn">{t.changed}</p>}
      <ScriptBody code={shown.code} result={result} busy={busy} onInstall={onInstall} onSave={canSave ? saveFile : undefined} saved={saved} />
      {result.files.length > 0 && kept && (
        <div>
          <h3 className="da-table-title">{t.files}</h3>
          <p className="sheet-meta">{t.filesHint}</p>
          <ul className="rs-files">
            {result.files.map((f) => (
              <li key={f} className="row-wrap">
                <bdi dir="ltr">{f}</bdi>
                {canSave && (
                  <button type="button" className="btn btn-sm" aria-label={`${t.saveFile} ${f}`} onClick={() => saveFile(f)}>
                    {t.saveFile}
                  </button>
                )}
                {saved?.name === f && <SavedFiles files={[saved.path]} />}
              </li>
            ))}
          </ul>
        </div>
      )}
      <ScriptFacts result={result} />
    </section>
  );
};
