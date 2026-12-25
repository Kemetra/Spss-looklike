import React from "react";
import { Stethoscope } from "lucide-react";
import { ReportBody } from "../components/ReportBody";
import { useI18n } from "../i18n";
import { classicText } from "../i18n/classicAnalyses";
import { dataAnalysisText, explainError } from "../i18n/dataAnalysis";
import { buildReport } from "./analysisReport";
import type { useDataAnalysis } from "./useDataAnalysis";

/** Asks whether the regression above it suits the data, and whether one person turns it. */
export const CheckupPanel: React.FC<{ session: ReturnType<typeof useDataAnalysis> }> = ({ session }) => {
  const { locale } = useI18n();
  const t = classicText[locale].checkup;
  const { checkUp, checkedUp, checkUpError, busy, fresh } = session;
  const report = checkedUp && buildReport(checkedUp, locale);
  return (
    <section className="sheet stack" aria-label={t.title}>
      <div>
        <h2 className="sheet-title">{t.title}</h2>
        <p className="sheet-meta">{t.hint}</p>
      </div>
      {!report && (
        <div className="row-wrap">
          <button type="button" className="btn btn-primary" onClick={checkUp} disabled={busy !== null || !fresh}>
            <Stethoscope size={15} aria-hidden="true" />
            {busy === "checkup" ? dataAnalysisText[locale].running : t.run}
          </button>
        </div>
      )}
      {checkUpError !== null && (
        <p className="callout callout-err" role="alert">
          {explainError(checkUpError, locale)}
        </p>
      )}
      {report && <ReportBody report={report} />}
    </section>
  );
};
