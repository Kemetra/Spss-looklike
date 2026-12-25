import React, { useState } from "react";
import { GitCompareArrows } from "lucide-react";
import { ReportBody } from "../components/ReportBody";
import { useI18n } from "../i18n";
import { dataAnalysisText, explainError } from "../i18n/dataAnalysis";
import { sixQuestionsText } from "../i18n/sixQuestions";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { useReport } from "./thesisFiles";
import type { useDataAnalysis } from "./useDataAnalysis";
import { withoutReport } from "./withoutReport";

/** The rows of the file with at least this many signs. */
export function rowsWithSigns(result: DataAnalysisResult, least: number): number[] {
  const t = result.tables.find((x) => x.id === "signed_people");
  const at = t?.columns.findIndex((c) => c.key === "signs") ?? -1;
  return t?.rows.flatMap((r) => ((r.cells[at] ?? 0) >= least ? [Number(r.label.key.replace("row", ""))] : [])) ?? [];
}

/** The person's last analysis again, without the people who have signs. For comparison only. */
export const SignsPanel: React.FC<{ result: DataAnalysisResult; session: ReturnType<typeof useDataAnalysis> }> = ({ result, session }) => {
  const { locale } = useI18n();
  const t = sixQuestionsText[locale].without;
  const [least, setLeast] = useState(1);
  const { main, without, withoutError, compareWithout, busy, fresh } = session;
  const report = useReport(main?.result);
  const [any, two] = [1, 2].map((n) => rowsWithSigns(result, n));
  if (any.length === 0) return null;
  const chosen = least === 2 && two.length > 0 ? two : any;
  return (
    <section className="sheet stack" aria-label={t.title}>
      <div>
        <h2 className="sheet-title">{t.title}</h2>
        <p className="sheet-meta">{t.hint}</p>
      </div>
      {main && report ? (
        <>
          <p>{t.last(report.title)}</p>
          <div className="stack" role="radiogroup" aria-label={t.title} style={{ gap: 4 }}>
            {[any, two].map(
              (rows, i) =>
                rows.length > 0 && (
                  <label key={i} className="da-check">
                    <input type="radio" name="da-without" checked={chosen === rows} onChange={() => setLeast(i + 1)} />
                    <span>{i === 0 ? t.any(rows.length) : t.two(rows.length)}</span>
                  </label>
                ),
            )}
          </div>
          <div className="row-wrap">
            <button type="button" className="btn btn-primary" onClick={() => compareWithout(chosen)} disabled={busy !== null || !fresh}>
              <GitCompareArrows size={15} aria-hidden="true" />
              {busy === "without" ? dataAnalysisText[locale].running : t.run}
            </button>
          </div>
        </>
      ) : (
        <p className="callout callout-info">{t.first}</p>
      )}
      {withoutError !== null && (
        <p className="callout callout-err" role="alert">
          {explainError(withoutError, locale)}
        </p>
      )}
      {main && without && <ReportBody report={withoutReport(main.result, without, locale)} />}
      <p className="sheet-meta">{t.permanent}</p>
    </section>
  );
};
