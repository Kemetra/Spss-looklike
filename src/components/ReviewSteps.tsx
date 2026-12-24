import React from "react";
import type { AnalysisCatalogItem, WorkspaceOverview } from "../types/domain";
import { useI18n } from "../i18n";
import { shortName } from "../study/names";
import { approvalAfter } from "../study/outline";

/** What a review consists of, down to the file and the value that records the approval. */
export const ReviewSteps: React.FC<{ item: AnalysisCatalogItem; overview: WorkspaceOverview }> = ({ item, overview }) => {
  const { locale, tx, tb } = useI18n();
  const run = [...overview.runs].reverse().find((r) => r.analysisId === item.definition.id);
  const next = approvalAfter(item.definition.id, overview);

  return (
    <section className="sheet">
      <h2 className="sheet-title">{tx("What the review needs", "المطلوب للمراجعة")}</h2>
      <ol className="prose">
        <li>
          {tx("Open the results and read the tables and intervals.", "افتح النتائج واقرأ الجداول وفترات الثقة.")}
          {run && run.warnings.length > 0 && (
            <>
              {" "}
              {tx("Look first at this note:", "وابدأ بهذه الملاحظة:")} {run.warnings.map(tb).join(" ")}
            </>
          )}
        </li>
        <li>{tx("Agree with your supervisor on whether the numbers can be relied on.", "اتفق مع مشرفك: هل يمكن الاعتماد على الأرقام؟")}</li>
        {next && (
          <li>
            {tx("Once your supervisor approves, open the file", "بعد موافقة المشرف، افتح الملف")}{" "}
            <code className="mono" dir="ltr" style={{ whiteSpace: "nowrap" }}>
              {next.file}
            </code>{" "}
            {tx("in the study folder and write", "في مجلد الدراسة واكتب فيه")}{" "}
            <code className="mono" dir="ltr" style={{ whiteSpace: "nowrap" }}>
              {next.flag} = TRUE
            </code>
            .{" "}
            {tx(
              `This records the approval that “${shortName(next.item.definition, locale)}” waits for.`,
              `هكذا تُسجَّل الموافقة التي تنتظرها مرحلة «${shortName(next.item.definition, locale)}».`,
            )}
          </li>
        )}
      </ol>
      <p className="sheet-meta">
        {tx("The app reads this file and never changes it.", "البرنامج يقرأ هذا الملف ولا يعدّله أبدًا.")}
      </p>
    </section>
  );
};
