import React, { useState } from "react";
import { RotateCcw, Trash2 } from "lucide-react";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { Mixed } from "../components/Mixed";
import { useI18n } from "../i18n";
import { explainError } from "../i18n/dataAnalysis";
import { historyText } from "../i18n/history";
import { calledIn, isSameData } from "./analysisChoices";
import { changesOf, sameState } from "./history";
import type { useDataAnalysis } from "./useDataAnalysis";
import type { useHistory } from "./useHistory";
import { isolated } from "../i18n/direction";

/** Every step with its time and an optional reason, the latest first, and a way back to each. */
export const HistoryPanel: React.FC<{ session: ReturnType<typeof useDataAnalysis>; history: ReturnType<typeof useHistory> }> = ({ session, history }) => {
  const { locale } = useI18n();
  const t = historyText[locale];
  const [failed, setFailed] = useState(false);
  const [asked, setAsked] = useState(false);
  const { steps } = history;
  const now = session.snapshot();
  const here = now ? steps.filter((s) => sameState(s.work, now)).at(-1)?.id : undefined;
  const dates = locale === "ar" ? "ar-EG-u-nu-latn" : "en-GB";
  const day = (at: string) => new Date(at).toLocaleDateString(dates, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const comma = locale === "ar" ? "، " : ", ";
  const latestFirst = steps.map((step, i) => ({ step, before: steps[i - 1] as (typeof steps)[number] | undefined })).reverse();

  return (
    <section className="sheet stack">
      <h2 className="sheet-title">{t.title}</h2>
      <p>{steps.length > 0 ? t.intro : t.empty}</p>
      {failed && (
        <div className="callout callout-err" role="alert">
          <p>{t.failed}</p>
          {session.error !== null && <p>{explainError(session.error, locale)}</p>}
        </div>
      )}
      <ol className="hist">
        {latestFirst.map(({ step, before }, i) => {
          const named = step.title?.[locale];
          const title = named ? (step.what === "back" ? t.wentTo(named) : named) : t.what[step.what](isolated(step.work.fileName, locale));
          const { parts, ...names } = changesOf(step, before);
          // A step knows its columns by their names in the file.
          const called = session.data && step.what === "run" && isSameData(step.work, session.data) ? calledIn(session.data) : (name: string) => name;
          const [added, removed, columns] = [names.added, names.removed, names.columns].map((all) => all.map(called));
          const later = latestFirst[i - 1]?.step;
          return (
            <React.Fragment key={step.id}>
              {(!later || day(later.at) !== day(step.at)) && <li className="hist-day">{day(step.at)}</li>}
              <li className="hist-step" aria-current={step.id === here ? "step" : undefined}>
                <time className="tabular sheet-meta" dateTime={step.at}>
                  {new Date(step.at).toLocaleTimeString(dates, { hour: "2-digit", minute: "2-digit" })}
                </time>
                <div className="hist-body">
                  <strong>
                    <Mixed>{title}</Mixed>
                  </strong>
                  {parts.length > 0 && <p className="sheet-meta">{t.changed(parts.map((p) => t.parts[p]).join(comma))}</p>}
                  {columns.length > 0 && <p className="sheet-meta">{t.columns(columns.slice(0, 8).join(comma) + (columns.length > 8 ? "…" : ""))}</p>}
                  {added.length > 0 && <p className="sheet-meta">{t.added(added.join(comma))}</p>}
                  {removed.length > 0 && <p className="sheet-meta">{t.removed(removed.join(comma))}</p>}
                  <input
                    className="input hist-reason"
                    aria-label={t.reasonFor(title)}
                    placeholder={t.reason}
                    defaultValue={step.reason}
                    onBlur={(e) => {
                      if (e.target.value.trim() !== step.reason) history.setReason(step.id, e.target.value);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") e.currentTarget.blur();
                    }}
                  />
                </div>
                {step.id === here ? (
                  <span className="hist-here">{t.here}</span>
                ) : (
                  <button type="button" className="btn btn-sm" aria-label={t.backTo(title)} disabled={session.busy !== null} onClick={async () => setFailed(!(await session.goBackTo(step)))}>
                    <RotateCcw size={14} aria-hidden="true" />
                    {t.back}
                  </button>
                )}
              </li>
            </React.Fragment>
          );
        })}
      </ol>
      <div className="row-wrap">
        <p className="sheet-meta hist-body">{t.note}</p>
        {steps.length > 0 && (
          <button type="button" className="btn btn-sm" onClick={() => setAsked(true)}>
            <Trash2 size={14} aria-hidden="true" />
            {t.clear}
          </button>
        )}
      </div>
      <ConfirmDialog
        open={asked}
        title={t.clearTitle}
        description={t.clearText}
        confirmLabel={t.clearConfirm}
        tone="danger"
        onCancel={() => setAsked(false)}
        onConfirm={() => {
          history.clear();
          setAsked(false);
        }}
      />
    </section>
  );
};
