import React, { useEffect, useMemo, useRef, useState } from "react";
import { Columns2, Play, Plus, X } from "lucide-react";
import { ReportBody } from "../components/ReportBody";
import { useI18n } from "../i18n";
import { decisionPaperText } from "../i18n/decisionPaper";
import { planningText } from "../i18n/planning";
import { NO_STUDY, TRUTHS, axesOfScale, exampleStudy, explainRehearsal, followsFrom, isScale, newAxis, readRehearsal, rehearsalReport, twoDesigns, without, type Hypothesis, type Study, type StudyAxis, type StudyGroup, type Truth } from "./planning";
import { newId } from "./scales";
import type { Planning } from "./usePlanning";
import { NameOption } from "../components/Mixed";
import { DecisionPanel } from "./DecisionPanel";
import { hasDecision, isDecisionOld, isReasonOld, isSameStudy } from "./decisionPaper";
import { DesignColumns } from "./DesignColumns";
import { StopCalculation, StoppedNote } from "../components/StopCalculation";

const replace = <T extends { id: string }>(list: T[], id: string, patch: Partial<T>): T[] => list.map((x) => (x.id === id ? { ...x, ...patch } : x));

/** A rehearsal on invented answers. It has no way to save, export or open them, on purpose. Only the paper about a choice between designs can be copied. */
export const RehearsalPanel: React.FC<{ planning: Planning }> = ({ planning }) => {
  const { locale } = useI18n();
  const t = planningText[locale].rehearsal;
  const { study, setStudy, rehearsed, rehearse, busy, stop, stopped, failed, library } = planning;
  const [tried, setTried] = useState(false);
  const report = useMemo(() => (rehearsed ? rehearsalReport(rehearsed.study, rehearsed.tested, rehearsed.result, locale) : null), [rehearsed, locale]);
  // The result opens below the form, so it comes into view; an old one does not when the tab opens again.
  const place = useRef<HTMLElement>(null);
  const shown = useRef(rehearsed);
  useEffect(() => {
    if (rehearsed && rehearsed !== shown.current) place.current?.scrollIntoView({ block: "start" });
    shown.current = rehearsed;
  }, [rehearsed]);
  if (!study) return null;
  const change = (patch: Partial<Study>) => setStudy({ ...study, ...patch });
  const setAxis = (id: string, patch: Partial<StudyAxis>) => change({ axes: replace(study.axes, id, patch) });
  const setGroup = (id: string, patch: Partial<StudyGroup>) => change({ groups: replace(study.groups, id, patch) });
  const setHypothesis = (next: Hypothesis) => change({ hypotheses: study.hypotheses.map((h) => (h.id === next.id ? next : h)) });
  const { problem } = readRehearsal(study, 1);
  const empty = study.axes.length === 0 && study.groups.length === 0;
  const canDecide = (study.designs?.length ?? 0) > 1;
  const stale = rehearsed !== null && !isSameStudy(rehearsed.study, study);
  const [canPair, canGroup] = [study.axes.length > 1, study.axes.length > 0 && study.groups.length > 0];

  const add = (type: Hypothesis["type"]) => {
    const [a, b] = study.axes.map((x) => x.id);
    const id = newId();
    const last = study.axes[study.axes.length - 1].id;
    change({
      hypotheses: [
        ...study.hypotheses,
        type === "pair" ? { id, type, first: a, second: b, truth: "medium" }
        : type === "groups" ? { id, type, axis: a, group: study.groups[0].id, truth: "medium" }
        : { id, type, outcome: last, factors: study.axes.filter((x) => x.id !== last).slice(0, 2).map((x) => ({ axis: x.id, truth: "medium" as Truth })) },
      ],
    });
  };
  const pick = (label: string, value: string, options: { id: string; name: string }[], onChange: (id: string) => void) => (
    <select className="select" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
      {options.map((o) => (
        <option key={o.id} value={o.id}>
          {o.name || "..."}
        </option>
      ))}
    </select>
  );
  const truth = (value: Truth, onChange: (v: Truth) => void, label: string) => (
    <label className="row-wrap sheet-meta">
      {t.hypotheses.truth}
      <select className="select" aria-label={label} value={value} onChange={(e) => onChange(e.target.value as Truth)}>
        {TRUTHS.map((v) => (
          <option key={v} value={v}>
            {t.truths[v]}
          </option>
        ))}
      </select>
    </label>
  );
  const removeButton = (label: string, onClick: () => void) => (
    <button type="button" className="btn btn-sm pl-remove" aria-label={label} title={label} onClick={onClick}>
      <X size={14} aria-hidden="true" />
    </button>
  );

  const row = (h: Hypothesis, n: number) => {
    const label = `${t.hypotheses.truth} ${n}`;
    if (h.type === "pair") {
      const follows = followsFrom(study, h);
      return (
        <>
          {pick(`${n}: ${t.axes.name} 1`, h.first, study.axes, (first) => setHypothesis({ ...h, first }))}
          <span>{t.hypotheses.kinds.pair}</span>
          {pick(`${n}: ${t.axes.name} 2`, h.second, study.axes, (second) => setHypothesis({ ...h, second }))}
          {follows >= 0 ? <span className="sheet-meta">{t.hypotheses.follows(follows + 1)}</span> : truth(h.truth, (v) => setHypothesis({ ...h, truth: v }), label)}
        </>
      );
    }
    if (h.type === "groups") {
      const parts = study.groups.find((g) => g.id === h.group)?.parts ?? [];
      return (
        <>
          {pick(`${n}: ${t.axes.name}`, h.axis, study.axes, (axis) => setHypothesis({ ...h, axis }))}
          <span>{t.hypotheses.kinds.groups}</span>
          {pick(`${n}: ${t.groups.name}`, h.group, study.groups, (group) => setHypothesis({ ...h, group }))}
          {truth(h.truth, (v) => setHypothesis({ ...h, truth: v }), label)}
          {h.truth !== "none" && parts.length > 1 && <span className="sheet-meta">{t.hypotheses.direction(parts[parts.length - 1].name, parts[0].name)}</span>}
        </>
      );
    }
    const others = study.axes.filter((a) => a.id !== h.outcome);
    const free = others.filter((a) => !h.factors.some((f) => f.axis === a.id));
    const setFactors = (factors: typeof h.factors) => setHypothesis({ ...h, factors });
    return (
      <div className="stack pl-factors">
        <div className="row-wrap">
          <span>{t.hypotheses.kinds.factors}</span>
          {pick(`${n}: ${t.hypotheses.kinds.factors}`, h.outcome, study.axes, (outcome) => {
            const kept = h.factors.filter((f) => f.axis !== outcome);
            // The old result takes the empty place, so that a factor always remains.
            setHypothesis({ ...h, outcome, factors: kept.length > 0 ? kept : [{ axis: h.outcome, truth: "medium" }] });
          })}
        </div>
        {h.factors.map((f, i) => (
          <div key={f.axis} className="row-wrap">
            <span>{t.hypotheses.factor}</span>
            {pick(`${n}: ${t.hypotheses.factor} ${i + 1}`, f.axis, others.filter((a) => a.id === f.axis || free.includes(a)), (axis) => setFactors(h.factors.map((x, j) => (j === i ? { ...x, axis } : x))))}
            {truth(f.truth, (v) => setFactors(h.factors.map((x, j) => (j === i ? { ...x, truth: v } : x))), `${label}.${i + 1}`)}
            {h.factors.length > 1 && removeButton(`${t.hypotheses.factor} ${i + 1}: ${planningText[locale].scales.remove}`, () => setFactors(h.factors.filter((_, j) => j !== i)))}
          </div>
        ))}
        {free.length > 0 && (
          <div>
            <button type="button" className="btn btn-sm" onClick={() => setFactors([...h.factors, { axis: free[0].id, truth: "medium" }])}>
              {t.hypotheses.addFactor}
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="stack stack-page qn">
      <section className="sheet stack">
        <p className="callout callout-warn">{t.notice}</p>
        <p>{t.hint}</p>
        <div className="row-wrap">
          {empty ? (
            <button type="button" className="btn" onClick={() => setStudy(exampleStudy(locale))}>
              {t.example.fill}
            </button>
          ) : (
            <button type="button" className="btn btn-sm" onClick={() => setStudy({ ...NO_STUDY, people: study.people })}>
              {t.clear}
            </button>
          )}
        </div>
      </section>

      <section className="sheet stack" aria-label={t.axes.title}>
        <div>
          <h2 className="sheet-title">{t.axes.title}</h2>
          <p className="sheet-meta">{t.axes.hint}</p>
        </div>
        {study.axes.length > 0 && (
          <div className="table-scroll">
            <table className="data-table pl-axes">
              <thead>
                <tr>
                  <th>{t.axes.name}</th>
                  <th>{t.axes.items}</th>
                  <th>{t.axes.points}</th>
                  <th>{t.axes.alpha}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {study.axes.map((a, i) => (
                  <tr key={a.id}>
                    <td>
                      <input className="input" aria-label={`${t.axes.name} ${i + 1}`} value={a.name} maxLength={120} onChange={(e) => setAxis(a.id, { name: e.target.value })} />
                    </td>
                    {(["items", "points", "alpha"] as const).map((field) => (
                      <td key={field}>
                        {(field === "items" || isScale(a)) && (
                          <input className="input pl-number" inputMode="decimal" dir="ltr" aria-label={`${t.axes[field]} ${i + 1}`} value={a[field]} onChange={(e) => setAxis(a.id, { [field]: e.target.value })} />
                        )}
                      </td>
                    ))}
                    <td>{removeButton(t.axes.remove(a.name), () => setStudy(without(study, a.id)))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {study.axes.length > 0 && <p className="sheet-meta">{t.axes.alphaHint}</p>}
        <div className="row-wrap">
          <button type="button" className="btn" onClick={() => change({ axes: [...study.axes, newAxis()] })}>
            <Plus size={15} aria-hidden="true" />
            {t.axes.add}
          </button>
          {library && library.length > 0 && (
            <label className="row-wrap sheet-meta">
              {t.axes.library}
              <select
                className="select"
                value=""
                onChange={(e) => {
                  const scale = library.find((s) => s.id === e.target.value);
                  if (scale) change({ axes: [...study.axes, ...axesOfScale(scale)] });
                }}
              >
                <option value="">{t.axes.choose}</option>
                {library.map((s) => (
                  <NameOption key={s.id} value={s.id}>{s.name}</NameOption>
                ))}
              </select>
            </label>
          )}
        </div>
      </section>

      <section className="sheet stack" aria-label={t.groups.title}>
        <h2 className="sheet-title">{t.groups.title}</h2>
        {study.groups.map((g, i) => (
          <div key={g.id} className="qn-card stack">
            <div className="row-wrap">
              <input className="input" aria-label={`${t.groups.name} ${i + 1}`} placeholder={t.groups.name} value={g.name} maxLength={120} onChange={(e) => setGroup(g.id, { name: e.target.value })} />
              {removeButton(t.groups.remove(g.name), () => setStudy(without(study, g.id)))}
            </div>
            {g.parts.map((p, j) => {
              const setPart = (patch: Partial<typeof p>) => setGroup(g.id, { parts: g.parts.map((x, k) => (k === j ? { ...x, ...patch } : x)) });
              return (
                <div key={j} className="row-wrap">
                  <input className="input pl-part" aria-label={`${g.name}: ${t.groups.part} ${j + 1}`} placeholder={`${t.groups.part} ${j + 1}`} value={p.name} maxLength={80} onChange={(e) => setPart({ name: e.target.value })} />
                  <label className="row-wrap sheet-meta">
                    {t.groups.percent}
                    <input className="input pl-number" inputMode="decimal" dir="ltr" value={p.percent} onChange={(e) => setPart({ percent: e.target.value })} />
                  </label>
                  {g.parts.length > 2 && removeButton(t.groups.remove(p.name), () => setGroup(g.id, { parts: g.parts.filter((_, k) => k !== j) }))}
                </div>
              );
            })}
            <div>
              <button type="button" className="btn btn-sm" onClick={() => setGroup(g.id, { parts: [...g.parts, { name: "", percent: "" }] })}>
                {t.groups.addPart}
              </button>
            </div>
          </div>
        ))}
        <div>
          <button type="button" className="btn" onClick={() => change({ groups: [...study.groups, { id: newId(), name: "", parts: [{ name: "", percent: "50" }, { name: "", percent: "50" }] }] })}>
            <Plus size={15} aria-hidden="true" />
            {t.groups.add}
          </button>
        </div>
      </section>

      <section className="sheet stack" aria-label={t.hypotheses.title}>
        <div>
          <h2 className="sheet-title">{t.hypotheses.title}</h2>
          <p className="sheet-meta">{t.hypotheses.hint}</p>
        </div>
        {study.hypotheses.length > 0 && (
          <ol className="qn-list">
            {study.hypotheses.map((h, i) => (
              <li key={h.id}>
                <div className="row-wrap">
                  <strong className="tabular">{i + 1}.</strong>
                  {row(h, i + 1)}
                </div>
                {removeButton(t.hypotheses.remove(i + 1), () => change({ hypotheses: study.hypotheses.filter((x) => x.id !== h.id) }))}
              </li>
            ))}
          </ol>
        )}
        {study.hypotheses.some((h) => h.type === "factors" && h.factors.length > 1) && <p className="sheet-meta">{t.hypotheses.among}</p>}
        {canPair || canGroup ? (
          <div className="row-wrap">
            <span>{t.hypotheses.add}</span>
            {canPair && (
              <>
                <button type="button" className="btn btn-sm" onClick={() => add("pair")}>
                  {t.hypotheses.pair}
                </button>
                <button type="button" className="btn btn-sm" onClick={() => add("factors")}>
                  {t.hypotheses.factors}
                </button>
              </>
            )}
            {canGroup && (
              <button type="button" className="btn btn-sm" onClick={() => add("groups")}>
                {t.hypotheses.groups}
              </button>
            )}
          </div>
        ) : (
          <p className="sheet-meta">{t.hypotheses.need}</p>
        )}
      </section>

      <section className="sheet stack" aria-label={study.designs && t.designs.title}>
        {study.designs ? (
          <DesignColumns study={study} designs={study.designs} onChange={change} />
        ) : (
          <>
            <label className="row-wrap">
              <span className="sheet-title">{t.people}</span>
              <input className="input pl-number" inputMode="numeric" dir="ltr" value={study.people} onChange={(e) => change({ people: e.target.value })} />
            </label>
            <div className="row-wrap">
              <button type="button" className="btn btn-sm" onClick={() => change({ designs: twoDesigns(study.people) })}>
                <Columns2 size={15} aria-hidden="true" />
                {t.designs.compare}
              </button>
              <span className="sheet-meta">{t.designs.compareHint}</span>
            </div>
          </>
        )}
        {tried && problem && (
          <p className="callout callout-warn" role="alert">
            {t.problems[problem.code]}
            {problem.design !== undefined ? ` ${t.designs.name(problem.design)}` : problem.name ? ` ${problem.name}` : ""}
          </p>
        )}
        {failed?.on === "rehearsal" && (
          <p className="callout callout-err" role="alert">
            {explainRehearsal(failed.error, locale)}
          </p>
        )}
        <div className="row-wrap">
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy !== null}
            onClick={() => {
              setTried(true);
              if (!problem) rehearse();
            }}
          >
            <Play size={15} aria-hidden="true" />
            {busy === "rehearsal" ? t.running : rehearsed && !stale ? t.again : t.run}
          </button>
        </div>
        {busy === "rehearsal" && <StopCalculation onStop={stop} />}
        {stopped === "rehearsal" && <StoppedNote />}
      </section>

      {report && (
        <section ref={place} className={`sheet stack pl-invented${stale ? " da-stale" : ""}`} data-stamp={t.result.stamp} aria-label={report.title} aria-busy={busy === "rehearsal"}>
          <h2 className="sheet-title">{report.title}</h2>
          <p className="callout callout-warn">{stale ? t.stale : t.notice}</p>
          <ReportBody report={report} />
        </section>
      )}
      {rehearsed && !stale && canDecide && <DecisionPanel study={study} tested={rehearsed.tested} result={rehearsed.result} onChange={setStudy} />}
      {!canDecide && study.decision?.why.trim() && <p className="sheet-meta">{decisionPaperText[locale].keptAlone}</p>}
      {!(rehearsed && !stale) && canDecide && hasDecision(study) && <p className="sheet-meta">{decisionPaperText[locale][isDecisionOld(study) || isReasonOld(study) ? "keptOld" : "kept"]}</p>}
    </div>
  );
};
