import React from "react";
import { UserRoundSearch } from "lucide-react";
import { ReportBody } from "../components/ReportBody";
import { useI18n } from "../i18n";
import { dataAnalysisText, explainError } from "../i18n/dataAnalysis";
import { buildReport } from "./analysisReport";
import type { useDataAnalysis } from "./useDataAnalysis";

/** Tests the regression above it on people it has not seen. */
export const PredictPanel: React.FC<{ session: ReturnType<typeof useDataAnalysis> }> = ({ session }) => {
  const { locale } = useI18n();
  const t = dataAnalysisText[locale].predict;
  const { predict, predicted, predictError, busy, fresh } = session;
  const report = predicted && buildReport(predicted, locale);
  return (
    <section className="sheet stack" aria-label={t.title}>
      <div>
        <h2 className="sheet-title">{t.title}</h2>
        <p className="sheet-meta">{t.hint}</p>
      </div>
      {!report && (
        <div className="row-wrap">
          <button type="button" className="btn btn-primary" onClick={predict} disabled={busy !== null || !fresh}>
            <UserRoundSearch size={15} aria-hidden="true" />
            {busy === "prediction" ? dataAnalysisText[locale].running : t.run}
          </button>
        </div>
      )}
      {predictError !== null && (
        <p className="callout callout-err" role="alert">
          {explainError(predictError, locale)}
        </p>
      )}
      {report && <ReportBody report={report} />}
    </section>
  );
};
