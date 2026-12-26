import React, { useEffect, useMemo, useRef, useState } from "react";
import { FileDown, FolderOpen, Play } from "lucide-react";
import { api, pickSaveFileDialog, pickScriptDialog } from "../api/client";
import { CommandScreens } from "../components/CommandScreens";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { Mixed } from "../components/Mixed";
import { PageTabs } from "../components/PageTabs";
import { RCodeEditor, type RCodeEditorHandle } from "../components/RCodeEditor";
import { RJobProgress } from "../components/RJobProgress";
import { RLibraries } from "../components/RLibraries";
import { ScriptOutput } from "../components/ScriptOutput";
import { useI18n } from "../i18n";
import { STARTERS, explainScriptError, scriptText } from "../i18n/scripts";
import type { DatasetSummary } from "../types/dataAnalysis";
import type { ScriptSession } from "./useScripts";
import "../styles/data-analysis.css";
import "../styles/scripts.css";
import { isolated } from "../i18n/direction";
import { SavedFiles } from "../components/SavedFiles";

const baseName = (path: string) => path.split(/[\\/]/).pop() ?? path;

/** How R writes a column of `data`: names with spaces or Arabic letters go between backticks. */
export const columnInR = (name: string) =>
  /^[A-Za-z][A-Za-z0-9._]*$/.test(name) ? `data$${name}` : `data$\`${name.replace(/[\\`]/g, "\\$&")}\``;

/** A script calls the columns of an SPSS file as the file does, with the questions beside them. Mirrors `write_data` in `r_jobs.rs`. */
export const dataInR = (data: DatasetSummary): DatasetSummary => ({
  ...data,
  columns: data.columns.map((c) => (c.code && data.columns.every((o) => o.name !== c.code) ? { ...c, name: c.code, description: c.name, code: undefined } : c)),
});

export const ScriptsView: React.FC<{
  session: ScriptSession;
  data: DatasetSummary | null;
  onOpenData: () => void;
  onShowOutputs: () => void;
}> = ({ session, data: opened, onOpenData, onShowOutputs }) => {
  const { locale } = useI18n();
  const t = scriptText[locale];
  const { setCode, savedCode, setSavedCode, fileName, setFileName, tab, setTab, job, running, shown, error, setError } = session;
  const code = session.code ?? (opened ? t.starter : t.starterNoFile);
  const editor = useRef<RCodeEditorHandle | null>(null);
  const output = useRef<HTMLDivElement | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [justSaved, setJustSaved] = useState<string | null>(null);
  const data = useMemo(() => opened && dataInR(opened), [opened]);

  const unsaved = code.trim() !== "" && code !== savedCode && !STARTERS.includes(code);

  const edit = (next: string) => {
    setCode(next);
    setJustSaved(null);
  };

  // The output is below the editor, so bring it into view when a run starts and when it ends.
  const wasRunning = useRef(running);
  useEffect(() => {
    if (wasRunning.current !== running) output.current?.scrollIntoView?.({ block: running ? "nearest" : "start" });
    wasRunning.current = running;
  }, [running]);

  const run = () => {
    if (!running && code.trim()) session.run(code, data?.token ?? null);
  };

  const openScript = async () => {
    setConfirmOpen(false);
    setError(null);
    const path = await pickScriptDialog(t.open);
    if (!path) return;
    try {
      const text = await api.readScriptFile(path);
      edit(text);
      setSavedCode(text);
      setFileName(baseName(path));
    } catch (e) {
      setError(e);
    }
  };

  const saveScript = async () => {
    setError(null);
    const path = await pickSaveFileDialog(t.save, fileName ?? "script.R", "R");
    if (!path) return;
    try {
      await api.writeScriptFile(path, code);
      setSavedCode(code);
      setFileName(baseName(path));
      setJustSaved(path);
    } catch (e) {
      setError(e);
    }
  };

  return (
    <div className="stack stack-page">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t.title}</h1>
          <p className="page-subtitle">{t.subtitle}</p>
        </div>
      </div>

      <PageTabs
        label={t.title}
        tabs={[
          { id: "script", label: t.tabs.script },
          { id: "commands", label: t.tabs.commands },
          { id: "libraries", label: t.tabs.libraries },
        ]}
        current={tab}
        onSelect={setTab}
      >
        <div className="stack">
          {error !== null && (
            <p className="callout callout-err" role="alert">
              {explainScriptError(error, locale)}
            </p>
          )}

          {tab === "libraries" ? (
            <RLibraries session={session} />
          ) : tab === "commands" ? (
            <CommandScreens session={session} data={data} onOpenData={onOpenData} onShowOutputs={onShowOutputs} scriptUnsaved={unsaved} />
          ) : (
            <>
              <section className="sheet stack">
                <div className="row-wrap">
                  <span>{data ? t.withFile(isolated(data.fileName, locale)) : t.noFile}</span>
                  {!data && (
                    <button type="button" className="btn btn-sm" onClick={onOpenData}>
                      {t.openFile}
                    </button>
                  )}
                </div>
                <div className="rs-editor-head">
                  <span className="field-label" id="rs-code-label">
                    {t.editor}
                    {fileName && (
                      <>
                        {": "}
                        <Mixed>{fileName}</Mixed>
                      </>
                    )}
                  </span>
                  {api.isTauri() && (
                    <div className="row-wrap">
                      <button type="button" className="btn btn-sm" onClick={() => (unsaved ? setConfirmOpen(true) : openScript())}>
                        <FolderOpen size={14} aria-hidden="true" />
                        {t.open}
                      </button>
                      <button type="button" className="btn btn-sm" onClick={saveScript}>
                        <FileDown size={14} aria-hidden="true" />
                        {t.save}
                      </button>
                    </div>
                  )}
                </div>
                {justSaved && <SavedFiles files={[justSaved]} />}
                <RCodeEditor ref={editor} value={code} labelledBy="rs-code-label" onChange={edit} onRun={run} onSave={api.isTauri() ? saveScript : undefined} />
                {data && (
                  <details className="da-preview">
                    <summary>{t.columns}</summary>
                    <div className="row-wrap rs-columns">
                      {data.columns.map((c) => (
                        <button key={c.key} type="button" className="btn btn-sm" title={c.description ?? undefined} onClick={() => editor.current?.insert(columnInR(c.name))}>
                          <Mixed>{c.name}</Mixed>
                        </button>
                      ))}
                    </div>
                  </details>
                )}
                <div className="row-wrap">
                  <button type="button" className="btn btn-primary" onClick={run} disabled={running || !code.trim()}>
                    <Play size={15} aria-hidden="true" />
                    {t.run}
                  </button>
                  <span className="sheet-meta">{t.runHint}</span>
                </div>
                <p className="sheet-meta">{t.trust}</p>
              </section>

              <div ref={output}>
              {running && <RJobProgress job={job} />}

              {shown && !running && (shown.code !== session.commands.ranCode || shown.code === code) && (
                <ScriptOutput
                  onShowOutputs={onShowOutputs}
                  key={shown.jobId}
                  shown={shown}
                  current={shown.code === code && shown.token === (data?.token ?? null)}
                  kept={job?.id === shown.jobId}
                  busy={running}
                  onInstall={(name) => {
                    setTab("libraries");
                    session.changeLibraries("install", [name]);
                  }}
                  onError={setError}
                />
              )}
              </div>
            </>
          )}
        </div>
      </PageTabs>

      <ConfirmDialog
        open={confirmOpen}
        title={t.replaceTitle}
        description={t.replaceText}
        confirmLabel={t.replace}
        onConfirm={openScript}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
};
