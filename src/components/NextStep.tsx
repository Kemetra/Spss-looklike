import React, { useEffect, useState } from "react";
import type { FocusTarget, WorkspaceOverview } from "../types/domain";
import { api } from "../api/client";
import { useI18n } from "../i18n";
import { shortName } from "../study/names";
import { blockingChecks, tablesForAnalysis, type StudyStage } from "../study/outline";
import { keyFigure, leadTable, type KeyFigure } from "../study/findings";

/** The single next action, beside the evidence it rests on. */
export const NextStep: React.FC<{
  stage: StudyStage | null;
  overview: WorkspaceOverview;
  onNavigate: (target: FocusTarget) => void;
}> = ({ stage, overview, onNavigate }) => {
  const { locale, tx, tb } = useI18n();
  const [figures, setFigures] = useState<Record<string, KeyFigure>>({});

  useEffect(() => {
    let live = true;
    const reads = (stage?.items ?? []).map(async (item) => {
      const table = leadTable(tablesForAnalysis(overview, item.definition.id));
      if (!table) return null;
      const figure = keyFigure(await api.readArtifactTable(table.id, false));
      return figure ? ([item.definition.id, figure] as const) : null;
    });
    Promise.allSettled(reads).then((settled) => {
      if (!live) return;
      const found = settled.flatMap((r) => (r.status === "fulfilled" && r.value ? [r.value] : []));
      setFigures(Object.fromEntries(found));
    });
    return () => {
      live = false;
    };
  }, [stage, overview]);

  if (!stage) {
    return (
      <section className="next-step">
        <div>
          <small>{tx("Your next step", "خطوتك التالية")}</small>
          <h2>{tx("Every stage is confirmed", "كل المراحل مؤكَّدة")}</h2>
          <p>{tx("You can build the report from the results now.", "يمكنك الآن إعداد التقرير من النتائج.")}</p>
          <button type="button" className="btn btn-primary btn-large" onClick={() => onNavigate({ section: "evidence" })}>
            {tx("Open the report", "افتح التقرير")}
          </button>
        </div>
      </section>
    );
  }

  const first = stage.items[0];
  const openItem = (id: string, hasRun: boolean) =>
    onNavigate({ section: hasRun ? "results" : "analysis", analysisId: id });

  const isReview = stage.state === "review" || stage.state === "inadmissible";
  const heading = isReview
    ? tx(`Review: ${stage.name}`, `راجع ${stage.name}`)
    : stage.state === "ready"
      ? tx(`Run: ${stage.name}`, `شغّل ${stage.name}`)
      : tx(`Unlock: ${stage.name}`, `استكمل شروط ${stage.name}`);
  const body = isReview
    ? tx(
        "Read these points with your supervisor and decide whether the numbers can be relied on. The app cannot approve results for you: approval is recorded in the study's own settings file.",
        "اقرأ هذه النقاط مع مشرفك، وقرّرا هل يمكن الاعتماد على الأرقام. البرنامج لا يعتمد النتائج بدلًا منك، فالموافقة تُسجَّل في ملف إعدادات الدراسة.",
      )
    : stage.state === "ready"
      ? tx("Every condition is met. You confirm before anything starts.", "كل الشروط مستوفاة. ولن يبدأ شيء قبل تأكيدك.")
      : tx("These conditions must be met before this stage can run.", "لا يمكن تشغيل هذه المرحلة قبل استيفاء هذه الشروط.");
  const action = isReview
    ? tx("Start the review", "ابدأ المراجعة")
    : stage.state === "ready"
      ? tx("Go to the analysis", "اذهب إلى التحليل")
      : tx("See what is missing", "اعرف المطلوب");

  return (
    <section className="next-step">
      <div>
        <small>{tx("Your next step", "خطوتك التالية")}</small>
        <h2>{heading}</h2>
        <p>{body}</p>
        <button
          type="button"
          className="btn btn-primary btn-large"
          onClick={() => openItem(first.definition.id, isReview)}
        >
          {action}
        </button>
      </div>
      <ul className="key-findings">
        {isReview
          ? stage.items.map((item) => {
              const id = item.definition.id;
              const run = [...overview.runs].reverse().find((r) => r.analysisId === id);
              const figure = figures[id];
              return (
                <li key={id}>
                  <button type="button" className="link finding-name" onClick={() => openItem(id, Boolean(item.latestRunId))}>
                    {shortName(item.definition, locale)}
                  </button>
                  <p>{tb(run?.warnings[0] ?? item.definition.description)}</p>
                  {figure && (
                    <span className="finding-value">
                      <bdi dir="ltr">{figure.value}</bdi>
                      <small dir="ltr">{figure.metric}</small>
                    </span>
                  )}
                </li>
              );
            })
          : blockingChecks(first).map((check) => (
              <li key={check.title}>
                <strong className="finding-name">{tb(check.title)}</strong>
                <p>{tb(check.nextSafeAction)}</p>
              </li>
            ))}
      </ul>
    </section>
  );
};
