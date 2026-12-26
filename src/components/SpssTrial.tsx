import React, { useEffect, useRef, useState } from "react";
import { FileDown, FolderOpen } from "lucide-react";
import { api, pickOpenFileDialog, pickSaveFileDialog } from "../api/client";
import { useI18n } from "../i18n";
import { explainError } from "../i18n/dataAnalysis";
import { spssFilesText } from "../i18n/spssFiles";
import { useLook } from "../look";
import type { TrialFile, TrialResult } from "../types/spssFiles";
import { TRIAL, TRIAL_NUMBERS, count, sideBySide, trialReport, trialSummary } from "../views/spssTrial";
import { Disclosure } from "./Disclosure";
import { Mixed } from "./Mixed";
import { saveReports } from "../views/saveReports";

const fileOf = (path: string) => path.split(/[\\/]/).pop() ?? path;

/** The same invented people in the app and in the person's own SPSS, number beside number. */
export const SpssTrial: React.FC = () => {
  const { locale } = useI18n();
  const look = useLook();
  const t = spssFilesText[locale].trial;
  const [commands, setCommands] = useState("");
  const [file, setFile] = useState<TrialFile | null>(null);
  const [results, setResults] = useState<Record<string, TrialResult>>({});
  const [running, setRunning] = useState<number | null>(null);
  const [finishedAt, setFinishedAt] = useState<Date | null>(null);
  const [saved, setSaved] = useState("");
  const [error, setError] = useState<unknown>(null);
  const left = useRef(false);
  useEffect(() => {
    left.current = false;
    return () => {
      left.current = true;
    };
  }, []);

  const saveCommands = async () => {
    const dest = await pickSaveFileDialog(t.saveCommands, `${t.fileName}.sps`, "sps", t.fileKind);
    if (!dest) return;
    setError(null);
    try {
      await api.saveTrialCommands(dest);
      setCommands(fileOf(dest));
    } catch (e) {
      setError(e);
    }
  };

  const open = async () => {
    const path = await pickOpenFileDialog(t.open, "spv", t.outputKind);
    if (!path) return;
    setError(null);
    setFile(null);
    setResults({});
    setFinishedAt(null);
    setSaved("");
    setRunning(0);
    try {
      const found = await api.openTrialOutput(path);
      setFile(found);
      for (const [i, id] of found.answered.entries()) {
        if (left.current) return;
        setRunning(i + 1);
        const result = await api.compareWithSpss(path, id);
        setResults((all) => ({ ...all, [id]: result }));
      }
      setFinishedAt(new Date());
    } catch (e) {
      setError(e);
    } finally {
      setRunning(null);
    }
  };

  const save = async () => {
    if (!file || !finishedAt) return;
    const dest = await pickSaveFileDialog(t.save, `${t.reportTitle}.docx`, "docx");
    if (!dest) return;
    setError(null);
    const when = finishedAt.toLocaleString(locale === "ar" ? "ar-EG-u-nu-latn" : "en-GB", { dateStyle: "long", timeStyle: "short" });
    try {
      await saveReports(dest, [trialReport(file, results, when, locale)], look);
      setSaved(fileOf(dest));
    } catch (e) {
      setError(e);
    }
  };

  const values = Object.values(results).flatMap((r) => r.values);
  const missing = TRIAL.filter((q) => file?.unanswered.includes(q.id));
  // What needs a look comes first.
  const compared = TRIAL.filter((q) => results[q.id]);
  const isFine = (id: string) => results[id].values.every((v) => v.verdict === "agrees");
  const ordered = [...compared.filter((q) => !isFine(q.id)), ...compared.filter((q) => isFine(q.id))];

  return (
    <section className="sheet stack" aria-labelledby="spss-trial">
      <h2 className="sheet-title" id="spss-trial">
        {t.title}
      </h2>
      <p className="checks-text">{t.text(TRIAL.length, TRIAL_NUMBERS)}</p>
      <ol className="checks-limits">
        {t.steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      <p className="sheet-meta checks-text">{t.modules}</p>
      <div className="row-wrap">
        <button type="button" className="btn" onClick={saveCommands} disabled={running !== null}>
          <FileDown size={15} aria-hidden="true" />
          {t.saveCommands}
        </button>
        <button type="button" className="btn" onClick={open} disabled={running !== null}>
          <FolderOpen size={15} aria-hidden="true" />
          {t.open}
        </button>
        <span role="status">{running !== null ? running > 0 && file ? t.progress(running, file.answered.length) : "" : commands && !file ? t.commandsSaved(commands) : ""}</span>
      </div>
      {error !== null && (
        <p className="callout callout-err" role="alert">
          {explainError(error, locale)}
        </p>
      )}
      {file && finishedAt && values.length > 0 && (
        <>
          <p className={count(values, "differs") > 0 ? "callout callout-warn" : "checks-summary"} role="status">
            {trialSummary(file, results, locale)}
          </p>
          {count(values, "differs") > 0 && <p className="checks-text">{t.differsMeaning}</p>}
          {count(values, "unclear") > 0 && <p className="checks-text">{t.unclearMeaning}</p>}
          <div className="row-wrap">
            <button type="button" className="btn btn-primary" onClick={save}>
              <FileDown size={15} aria-hidden="true" />
              {t.save}
            </button>
            {saved && <span role="status">{t.commandsSaved(saved)}</span>}
          </div>
        </>
      )}
      {file && finishedAt && missing.length > 0 && (
        <div className="checks-text">
          <p>{t.unanswered(missing.length)}</p>
          <ul className="checks-limits">
            {missing.map((q) => (
              <li key={q.id}>{q.title[locale]}</li>
            ))}
          </ul>
        </div>
      )}
      {finishedAt &&
        ordered.map((q) => {
          const result = results[q.id];
          return (
            <Disclosure key={q.id} title={q.title[locale]} hint={t.of(count(result.values, "agrees"), q.values.length)} defaultOpen={!isFine(q.id)}>
              <div className="table-scroll">
                <table className="data-table checks-table">
                  <thead>
                    <tr>
                      {Object.values(t.headers).map((h) => (
                        <th key={h} scope="col">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {q.values.map((v, i) => {
                      const { verdict } = result.values[i];
                      const [ours, spss] = sideBySide(result.values[i], locale);
                      return (
                        <tr key={i}>
                          <td>
                            <Mixed>{v.label[locale]}</Mixed>
                          </td>
                          <td className="tabular">
                            <Mixed>{ours}</Mixed>
                          </td>
                          <td className="tabular">
                            <Mixed>{spss}</Mixed>
                          </td>
                          <td className={verdict === "differs" ? "checks-differs" : undefined}>{t.verdicts[verdict]}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Disclosure>
          );
        })}
      {finishedAt && <p className="sheet-meta checks-text">{t.precision}</p>}
    </section>
  );
};
