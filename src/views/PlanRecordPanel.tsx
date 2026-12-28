import React, { useEffect, useMemo, useRef, useState } from "react";
import { CopyButton } from "../components/CopyButton";
import { Disclosure } from "../components/Disclosure";
import { Mixed } from "../components/Mixed";
import { Differences } from "../components/PlanMark";
import { useI18n } from "../i18n";
import { assistantText } from "../i18n/assistant";
import { kindName, planRecordText, sayProposer, sayWhen } from "../i18n/planRecord";
import type { DatasetSummary } from "../types/dataAnalysis";
import { titleOf } from "./outputExport";
import type { OutputItem } from "./outputs";
import { fingerprintOf, isBesideStudy, isTest, namesIn, readPlan, resultsOf, type LockedPlan, type PlanRecord } from "./planRecord";
import { usePlansNow } from "./plansNow";
import { useTerms } from "./thesisFiles";
import "../styles/plan-record.css";

/** Whether the text of a plan still has its fingerprint; null while that is not known. */
function useIsSame({ text, fingerprint }: PlanRecord): boolean | null {
  const [found, setFound] = useState<{ text: string; print: string } | null>(null);
  useEffect(() => {
    let live = true;
    fingerprintOf(text).then((print) => live && setFound({ text, print }), () => {});
    return () => void (live = false);
  }, [text]);
  return found?.text === text ? found.print === fingerprint : null;
}

const Planned: React.FC<{ plan: LockedPlan; place: number; results: ReturnType<typeof resultsOf>[number]; data: DatasetSummary | null; onResult: (id: string) => void }> = ({ plan, place, results, data, onResult }) => {
  const { locale } = useI18n();
  const t = planRecordText[locale];
  const words = assistantText[locale].plan;
  const terms = useTerms(locale);
  const { request, hypotheses, again } = plan.analyses[place];
  const names = namesIn(plan, request);
  const isModel = !!request.model;
  const labels = { outcome: words.outcome, group: isModel ? words.factor : words.group, second: words.second, variables: words.variables, mediators: words.mediators, moderator: words.moderator };
  return (
    <li>
      {hypotheses.map((h) => plan.hypotheses[h] && (
        <p key={h}>
          {plan.hypotheses.length > 1 && `${t.hypothesis(h + 1)}: `}
          <Mixed>{plan.hypotheses[h].text}</Mixed>
        </p>
      ))}
      <strong>{kindName(request.analysis, locale)}</strong>
      <dl className="as-columns">
        {(Object.keys(labels) as (keyof typeof labels)[]).filter((k) => names[k].length > 0).map((k) => (
          <div key={k}>
            <dt>{labels[k]}:</dt>
            <dd>
              <Mixed>{names[k].join(locale === "ar" ? "، " : ", ")}</Mixed>
            </dd>
          </div>
        ))}
      </dl>
      {again ? <p className="sheet-meta">{t.again}</p> : !isTest(request) && <p className="sheet-meta">{t.noTest}</p>}
      {results.length === 0 && <p className="sheet-meta">{t.noResult}</p>}
      {results.map(({ item, state, differences }) => (
        <div key={item.id} className="pr-result">
          <button type="button" className="link" onClick={() => onResult(item.id)}>
            <Mixed>{terms(titleOf(item, locale))}</Mixed>
          </button>
          {state && <span className="pr-state">{t.state[state]}</span>}
          <Differences list={differences} data={data} />
        </div>
      ))}
    </li>
  );
};

const OnePlan: React.FC<{ record: PlanRecord; items: OutputItem[]; data: DatasetSummary | null; onResult: (id: string) => void }> = ({ record, items, data, onResult }) => {
  const { locale } = useI18n();
  const t = planRecordText[locale];
  const plan = readPlan(record);
  const isSame = useIsSame(record);
  const { plans, standing, broken } = usePlansNow();
  const results = useMemo(() => resultsOf(record, items, standing, broken.has(record.id)), [record, items, standing, broken]);
  if (!plan) return isSame === false ? <p className="callout callout-err" role="alert">{t.isOther}</p> : <p className="callout callout-warn">{t.unreadable}</p>;
  return (
    <article className="stack pr-plan" aria-label={t.approvedAt(sayWhen(plan.at, locale))}>
      <h3 className="field-label">{t.approvedAt(sayWhen(plan.at, locale))}</h3>
      {isSame === false && (
        <p className="callout callout-err" role="alert">
          {t.isOther}
        </p>
      )}
      {plan.request && (
        <p>
          {t.asked} <Mixed>{plan.request}</Mixed>
        </p>
      )}
      {isBesideStudy(plan, plans) && <p>{t.question}</p>}
      <ol className="pr-analyses">
        {plan.analyses.map((_, place) => (
          <Planned key={place} plan={plan} place={place} results={results[place]} data={data} onResult={onResult} />
        ))}
      </ol>
      <p className="sheet-meta">
        {sayProposer(plan, locale)} {plan.data.sample ? t.sample : t.seen(plan.seen, plan.near)}
      </p>
      <div className="row-wrap">
        <span>{t.print}:</span>
        <code className="pr-print" dir="ltr">
          {record.fingerprint}
        </code>
        <CopyButton text={record.fingerprint} label={t.copyPrint} />
      </div>
      {isSame && <p className="sheet-meta">{t.isSame}</p>}
      <Disclosure title={t.exact}>
        <p>{t.exactHint}</p>
        <CopyButton text={record.text} label={t.copyText} />
        <pre className="rs-output" dir="ltr" tabIndex={0}>
          {record.text}
        </pre>
      </Disclosure>
    </article>
  );
};

/** The plans that were locked, each with its results, and the results that are in none of them. */
export const PlanRecordPanel: React.FC<{ items: OutputItem[]; data: DatasetSummary | null; /** Grows each time a person asks to see it. */ asked: number; onResult: (id: string) => void; onClose: () => void }> = ({ items, data, asked, onResult, onClose }) => {
  const { locale } = useI18n();
  const t = planRecordText[locale];
  const title = useRef<HTMLHeadingElement | null>(null);
  // The way here can start far below, beside a result.
  useEffect(() => {
    title.current?.focus({ preventScroll: true });
    title.current?.scrollIntoView?.({ block: "start" });
  }, [asked]);
  const { plans, old, standing } = usePlansNow();
  const terms = useTerms(locale);
  const others = items.flatMap((item) => {
    const { state, plan } = standing(item) ?? {};
    return state === "exploratory" || state === "outside" || state === "before" || state === "unknown" || (state === "broken" && !plan) ? [{ item, state }] : [];
  });
  return (
    <section className="stack rc-panel" aria-label={t.title}>
      <div className="row-wrap">
        <h2 className="sheet-title out-grow" ref={title} tabIndex={-1}>
          {t.title}
        </h2>
        <button type="button" className="btn btn-sm" onClick={onClose}>
          {t.close}
        </button>
      </div>
      {old && <p className="callout callout-info">{t.oldPlan}</p>}
      {plans.length > 0 && <p>{t.hint}</p>}
      {plans.map((record) => (
        <OnePlan key={record.id} record={record} items={items} data={data} onResult={onResult} />
      ))}
      {others.length > 0 && (
        <div className="stack">
          <h3 className="field-label">{t.others}</h3>
          <ul className="pr-others">
            {others.map(({ item, state }) => (
              <li key={item.id}>
                <button type="button" className="link" onClick={() => onResult(item.id)}>
                  <Mixed>{terms(titleOf(item, locale))}</Mixed>
                </button>
                <span className="pr-state">{t.state[state]}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {plans.length > 0 && <p className="sheet-meta">{t.limits}</p>}
    </section>
  );
};
