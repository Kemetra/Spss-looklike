import React, { useMemo, useState } from "react";
import { PageHeader } from "../components/PageHeader";
import { Disclosure } from "../components/Disclosure";
import { Mixed } from "../components/Mixed";
import { useI18n } from "../i18n";
import { sayWhen } from "../i18n/planRecord";
import { toReportText } from "../i18n/toReport";
import type { DatasetSummary } from "../types/dataAnalysis";
import { usePlansNow } from "./plansNow";
import { REPORT_PARTS, STANDARDS, lackingPoints, openPoints, reportPoints, type ReportPlace, type ReportPoint } from "./toReport";
import type { useOutputs } from "./useOutputs";
import "../styles/blocks.css";
import "../styles/reporting.css";

const Point: React.FC<{ point: ReportPoint; onTick: (at: string | null) => void; onOpen: (place: ReportPlace) => void }> = ({ point, onTick, onOpen }) => {
  const { locale } = useI18n();
  const t = toReportText[locale];
  const { id, from, found, lacks, go, ticked, again } = point;
  const { name, what } = t.points[id];
  const now = () => new Date().toISOString();
  const settled = ticked !== null && !again;
  const list = (title: string, texts: string[], kind: string) =>
    texts.length > 0 && (
      <div className={kind}>
        <strong>{title}</strong>
        <ul>
          {texts.map((x) => (
            <li key={x}>
              <Mixed>{x}</Mixed>
            </li>
          ))}
        </ul>
      </div>
    );
  return (
    <li className={`rep-point${settled ? " rep-settled" : ""}`} id={`rep-${id}`}>
      <h3>
        <label className="da-check">
          <input type="checkbox" id={`rep-${id}-tick`} checked={ticked !== null} onChange={(e) => onTick(e.target.checked ? now() : null)} />
          <span id={`rep-${id}-name`}>{name}</span>
        </label>
      </h3>
      {!settled && <p>{what}</p>}
      {/* The word of the person stands, and so does what the results do not show. */}
      {list(t.lacksTitle, lacks, "rep-lacks")}
      {!settled && list(t.foundTitle, found, "rep-found")}
      {again && ticked && (
        <div className="callout callout-warn row-wrap">
          <span>{t.again(sayWhen(ticked, locale))}</span>
          <button type="button" className="btn btn-sm" aria-describedby={`rep-${id}-name`} onClick={() => onTick(now())}>
            {t.stillFine}
          </button>
        </div>
      )}
      {(!settled || lacks.length > 0) && (
        <div className="rep-foot">
          {go && (
            <button type="button" className="link" aria-describedby={`rep-${id}-name`} onClick={() => onOpen(go)}>
              {t.go[go]}
            </button>
          )}
          <span className="rep-from">
            {t.asks} <bdi dir="ltr">{from}</bdi>
          </span>
        </div>
      )}
    </li>
  );
};

/** What the thesis still has to say. It counts what is open, and never says that a thesis is ready. */
export const ReportingView: React.FC<{ outputs: ReturnType<typeof useOutputs>; data: DatasetSummary | null; onOpen: (place: ReportPlace) => void; onBack: () => void }> = ({ outputs, data, onOpen, onBack }) => {
  const { locale } = useI18n();
  const t = toReportText[locale];
  const { items, chapter, prior, words, reported, setReported } = outputs;
  const plans = usePlansNow();
  const points = useMemo(() => reportPoints({ items, words, chapter, prior, data, plans }, reported, locale), [items, words, chapter, prior, data, plans, reported, locale]);
  const unread = (["spss", "script"] as const).map((kind) => items.filter((i) => i.kind === kind).length);
  // What was open when the person asked for it: a point must not go away under the hand that ticks it.
  const [only, setOnly] = useState<ReadonlySet<string> | null>(null);
  const [open, lacking] = [openPoints(points), lackingPoints(points)];
  const goTo = (id: string) => {
    document.getElementById(`rep-${id}`)?.scrollIntoView?.({ block: "center" });
    document.getElementById(`rep-${id}-tick`)?.focus({ preventScroll: true });
  };
  return (
    <div className="stack stack-page blocks reporting">
      <PageHeader title={t.title} subtitle={t.subtitle} back={{ label: t.back, onClick: onBack }} />
      <div className="callout callout-info callout-lines">
        <p>
          {t.tick} {t.limit}
        </p>
        {!items.some((i) => i.kind === "analysis") && <p>{t.noResults}</p>}
        {unread.some((n) => n > 0) && <p>{t.unread(unread[0], unread[1])}</p>}
      </div>
      <div className="rep-top">
        <p role="status">
          <strong>{open.length > 0 ? t.open_(open.length) : t.noneOpen}</strong> {open.length === 0 && t.notReady}
        </p>
        <label className="da-check">
          <input type="checkbox" checked={only !== null} onChange={(e) => setOnly(e.target.checked ? new Set([...open, ...lacking].map((p) => p.id)) : null)} />
          <span>{t.onlyOpen}</span>
        </label>
        {lacking.length > 0 && (
          <p className="rep-lacking">
            {t.lacking}
            {lacking.map((p) => (
              <button key={p.id} type="button" className="link" onClick={() => goTo(p.id)}>
                {t.points[p.id].name}
              </button>
            ))}
          </p>
        )}
      </div>
      {REPORT_PARTS.map((part) => {
        const all = points.filter((p) => p.part === part && (!only || only.has(p.id)));
        return (
          <section key={part} className="sheet" aria-labelledby={`rep-part-${part}`}>
            <h2 id={`rep-part-${part}`}>{t.parts[part]}</h2>
            {all.length === 0 ? (
              <p className="sheet-meta">{t.nothingShown}</p>
            ) : (
              <ul className="rep-points">
                {all.map((p) => (
                  <Point key={p.id} point={p} onTick={(at) => setReported(p.id, at)} onOpen={onOpen} />
                ))}
              </ul>
            )}
          </section>
        );
      })}
      <Disclosure title={t.sources}>
        <p>{t.sourcesNote}</p>
        <ul className="rep-sources" dir="ltr">
          {STANDARDS.map(({ short, full }) => (
            <li key={short}>
              <strong>{short}</strong> {full.split("*").map((x, i) => (i % 2 ? <i key={i}>{x}</i> : x))}
            </li>
          ))}
        </ul>
      </Disclosure>
    </div>
  );
};
