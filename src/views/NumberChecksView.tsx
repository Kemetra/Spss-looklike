import React, { useEffect, useRef, useState } from "react";
import { FileDown, Play } from "lucide-react";
import { api } from "../api/client";
import { placeToSave, useOneSave } from "../oneSave";
import { PageHeader } from "../components/PageHeader";
import { SpssTrial } from "../components/SpssTrial";
import { TableScroll } from "../components/TableScroll";
import { useI18n } from "../i18n";
import { Mixed } from "../components/Mixed";
import { explainError } from "../i18n/dataAnalysis";
import { numberChecksText } from "../i18n/numberChecks";
import { useLook } from "../look";
import type { NumberCheckResult } from "../types/dataAnalysis";
import { CHECKS, SOURCES, checksReport, showLike } from "./numberChecks";
import "../styles/blocks.css";
import "../styles/data-analysis.css";
import { saveReports } from "./saveReports";
import { SavedFiles } from "../components/SavedFiles";

const TOTAL = CHECKS.reduce((n, c) => n + c.values.length, 0);

/** A page to show a supervisor: known answers beside the numbers that this computer calculates. */
export const NumberChecksView: React.FC = () => {
  const { locale } = useI18n();
  const look = useLook();
  const t = numberChecksText[locale];
  const [results, setResults] = useState<Record<string, NumberCheckResult>>({});
  const [running, setRunning] = useState<number | null>(null);
  const [finishedAt, setFinishedAt] = useState<Date | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [saved, setSaved] = useState<string | null>(null);
  useOneSave(() => setSaved(null));
  const left = useRef(false);

  useEffect(() => {
    left.current = false;
    return () => {
      left.current = true;
    };
  }, []);

  const run = async () => {
    setResults({});
    setFinishedAt(null);
    setError(null);
    setSaved(null);
    try {
      for (const [i, check] of CHECKS.entries()) {
        if (left.current) return;
        setRunning(i + 1);
        const result = await api.runNumberCheck(check.id);
        setResults((prev) => ({ ...prev, [check.id]: result }));
      }
      setFinishedAt(new Date());
    } catch (e) {
      setError(e);
    } finally {
      setRunning(null);
    }
  };

  const bad = Object.values(results).reduce((n, r) => n + r.values.filter((v) => !v.ok).length, 0);
  const first = Object.values(results)[0];
  const when = finishedAt?.toLocaleString(locale === "ar" ? "ar-EG-u-nu-latn" : "en-GB", { dateStyle: "long", timeStyle: "short" }) ?? "";
  const summary = !finishedAt || !first ? "" : bad > 0 ? t.someDiffer(bad, TOTAL) : t.allAgree(TOTAL, first.rVersion, first.appVersion, when);

  const save = async () => {
    const dest = await placeToSave(t.save, `${t.title}.docx`, "docx");
    if (!dest) return;
    setError(null);
    try {
      await saveReports(dest, [checksReport(results, summary, locale)], look);
      setSaved(dest);
    } catch (e) {
      setError(e);
    }
  };

  return (
    <div className="stack stack-page blocks">
      <PageHeader
        title={t.title}
        subtitle={t.subtitle}
        actions={
          <div className="page-actions">
            {finishedAt && api.isTauri() && (
              <button type="button" className="btn" onClick={save}>
                <FileDown size={15} aria-hidden="true" />
                {t.save}
              </button>
            )}
            <button type="button" className="btn btn-primary" onClick={run} disabled={running !== null}>
              <Play size={15} aria-hidden="true" />
              {t.run}
            </button>
          </div>
        }
      />

      <div className="stack checks-now">
        <p role="status">{running !== null ? t.progress(running, CHECKS.length) : ""}</p>
        {saved && <SavedFiles files={[saved]} />}
        {summary && (
          <p className={bad > 0 ? "callout callout-err" : "checks-summary"} role={bad > 0 ? "alert" : "status"}>
            {summary}
          </p>
        )}
        {error !== null && (
          <p className="callout callout-err" role="alert">
            {explainError(error, locale)}
          </p>
        )}
      </div>

      {api.isTauri() && <SpssTrial />}

      {SOURCES.map((source) => {
        const checks = CHECKS.filter((c) => c.source === source);
        const urls = [...new Set(checks.flatMap((c) => (c.url ? [c.url] : [])))];
        return (
          <section key={source} className="sheet stack" aria-labelledby={`checks-${source}`}>
            <h2 className="sheet-title" id={`checks-${source}`}>
              {t.groups[source].title}
            </h2>
            <p className="checks-text">{t.groups[source].text}</p>
            <TableScroll name={t.groups[source].title}>
              <table className="data-table checks-table">
                <thead>
                  <tr>
                    <th scope="col">{t.headers.what}</th>
                    <th scope="col">{t.headers.expected}</th>
                    <th scope="col">{t.headers.got}</th>
                    <th scope="col">{t.headers.verdict}</th>
                  </tr>
                </thead>
                {checks.map((check) => (
                  <tbody key={check.id}>
                    <tr>
                      <th scope="rowgroup" colSpan={4}>
                        {check.title[locale]}
                      </th>
                    </tr>
                    {check.values.map((v, i) => {
                      const value = results[check.id]?.values[i];
                      return (
                        <tr key={i}>
                          <td>
                            <Mixed>{v.label[locale]}</Mixed>
                          </td>
                          <td className="tabular">
                            <bdi dir="ltr">{v.expected}</bdi>
                          </td>
                          <td className="tabular">
                            <bdi dir="ltr">{!value ? "" : value.got === null ? t.noValue : showLike(v.expected, value.got)}</bdi>
                          </td>
                          <td className={value && !value.ok ? "checks-differs" : undefined}>{!value ? "" : value.ok ? t.agrees : t.differs}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                ))}
              </table>
            </TableScroll>
            {urls.length > 0 && (
              <p className="sheet-meta checks-urls">
                {t.source}:{" "}
                {urls.map((url) => (
                  <bdi key={url} dir="ltr">
                    {url}
                  </bdi>
                ))}
              </p>
            )}
          </section>
        );
      })}

      <section className="sheet">
        <h2 className="sheet-title">{t.limitsTitle}</h2>
        <ul className="checks-limits">
          {t.limits.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
      </section>
    </div>
  );
};
