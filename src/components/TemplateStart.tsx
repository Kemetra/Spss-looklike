import React, { useMemo, useState } from "react";
import { FolderOpen, Play } from "lucide-react";
import { api, pickDataFileDialog } from "../api/client";
import { useI18n } from "../i18n";
import { explainError } from "../i18n/dataAnalysis";
import { isolated } from "../i18n/direction";
import { sayDecided } from "../i18n/fileNow";
import { quoted, shortList } from "../i18n/mends";
import { repeatText } from "../i18n/repeat";
import { templateText } from "../i18n/template";
import { calledIn, fileColumnNames, proposed, type DataSource, type SavedSession } from "../views/analysisChoices";
import type { Chapter } from "../views/chapter";
import { reopen, type Renames, type Reopened } from "../views/repeat";
import type { Decided } from "../views/replay";
import { agreed, chapterOf, lacksOf, otherKinds, prepareAs, proposalsIn, stepsOn, type Proposal, type Ranges, type Template } from "../views/template";
import { matchNames, type Job } from "../views/useRepeat";
import { Mixed } from "./Mixed";
import { NameMatches } from "./NameMatches";
import { TemplateHead } from "./TemplateHead";

/** Everything that the person agreed to: the new data as they are prepared, and what to calculate on them. */
export interface Beginning {
  work: SavedSession;
  file: Reopened;
  job: Job;
  chapter: Chapter | null;
  look: unknown;
}

/** Leads from a template to a new thesis: the data, their columns, and every decision about the answers. Until the last button nothing of the open thesis changes. */
export const TemplateStart: React.FC<{ template: Template; name: string; onBegin: (beginning: Beginning) => void; onClose: () => void }> = ({ template, name, onBegin, onClose }) => {
  const { locale } = useI18n();
  const { start: t } = templateText[locale];
  const r = repeatText[locale];
  const [file, setFile] = useState<Reopened | null>(null);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [path, setPath] = useState("");
  const open = async (source: DataSource, sheet: string | null, reading = template.reading) => {
    setOpening(true);
    setError(null);
    setFile(null);
    try {
      setFile(await reopen(source, { sheet, reading: proposed(reading) }));
    } catch (e) {
      setError(e);
    } finally {
      setOpening(false);
    }
  };
  const openPath = (path: string) => open({ type: "file", path }, null);
  const choose = async () => {
    const picked = await pickDataFileDialog(t.choose);
    if (picked) await openPath(picked);
  };
  return (
    <section className="sheet stack" aria-label={t.title}>
      <TemplateHead title={t.title} onClose={onClose} />
      <p>{t.intro(quoted(name, locale))} {t.holds(t.analyses(template.steps.length), t.hypotheses(template.chapter?.hypotheses.length ?? 0))}</p>
      {template.unread > 0 && <p className="callout callout-warn">{t.unread(template.unread)}</p>}
      <div className="row-wrap">
        {api.isTauri() ? (
          <button type="button" className={file ? "btn" : "btn btn-primary"} disabled={opening} onClick={choose}>
            <FolderOpen size={16} aria-hidden="true" />
            {file ? t.chooseOther : t.choose}
          </button>
        ) : (
          <form className="row-wrap" onSubmit={(e) => { e.preventDefault(); void openPath(path); }}>
            <input className="input" aria-label={r.pathLabel} placeholder={r.pathLabel} value={path} onChange={(e) => setPath(e.target.value)} />
            <button type="submit" className="btn btn-primary" disabled={opening || !path}>{r.useFile}</button>
          </form>
        )}
        {opening && <span role="status">{r.opening}</span>}
      </div>
      {error !== null && <p className="callout callout-err" role="alert">{explainError(error, locale)}</p>}
      {file && <Settle key={file.summary.token} template={template} file={file} onSheet={(sheet) => open(file.source, sheet, file.summary.reading ?? undefined)} onBegin={onBegin} />}
    </section>
  );
};

const Settle: React.FC<{ template: Template; file: Reopened; onSheet: (sheet: string) => void; onBegin: (beginning: Beginning) => void }> = ({ template, file, onSheet, onBegin }) => {
  const { locale } = useI18n();
  const { start: t } = templateText[locale];
  const r = repeatText[locale];
  const { summary } = file;
  const { gone, free, suggested } = useMemo(() => {
    const needed = template.columns.map((c) => c.name).filter(Boolean);
    return matchNames(needed, fileColumnNames(summary));
  }, [template, summary]);
  const [renames, setRenames] = useState<Renames>(suggested);
  const [isAgreed, setAgreed] = useState(false);
  /** What the person changed: a proposal that does not fit is off until they tick it. */
  const [ticks, setTicks] = useState<Record<string, boolean>>({});
  const [typed, setTyped] = useState<Record<string, [string, string]>>({});
  const [lost, setLost] = useState<Decided[]>([]);
  const [working, setWorking] = useState(false);

  const matched = useMemo(() => Object.fromEntries(Object.entries(renames).filter(([, to]) => to)), [renames]);
  /** Both ends of a range are whole numbers. Until then the range of the template would count while the page shows something else. */
  const isRange = (ends: string[]) => ends.every((e) => /^-?\d+$/.test(e.trim()));
  const ranges: Ranges = Object.fromEntries(Object.entries(typed).filter(([, ends]) => isRange(ends)).map(([key, [from, to]]) => [key, [Number(from), Number(to)]]));
  const proposals = proposalsIn(template, summary, matched, ranges);
  const isOn = (p: Proposal) => ticks[p.id] ?? p.lacks.length === 0;
  const agreedTo = agreed(template, proposals, isOn);
  const steps = template.steps.map((step) => ({ step, lacks: lacksOf(step, template, agreedTo, summary, matched) }));
  const possible = steps.filter((s) => s.lacks.length === 0).map((s) => s.step);
  const missing = steps.filter((s) => s.lacks.length > 0);
  const isOpen = proposals.some((p) => p.axis && isOn(p) && !p.isGone && !isRange(typed[p.axis.key] ?? ["1", "5"]));
  const kinds = otherKinds(template, summary, matched);
  const needsYes = Object.keys(matched).length > 0;
  const changed = <T,>(set: (value: T) => void) => (value: T) => {
    setLost([]);
    set(value);
  };

  const begin = async () => {
    setWorking(true);
    const { work, lost } = await prepareAs(template, agreedTo, file, matched);
    setWorking(false);
    if (lost.length > 0) return setLost(lost);
    const asked = stepsOn(possible, agreedTo, work);
    const titles = new Map(possible.map((s) => [s.id, s.title[locale]]));
    onBegin({
      work, file, look: template.look, chapter: chapterOf(template, asked),
      job: { steps: asked.map((step) => ({ step, title: titles.get(step.step) ?? "" })), renames: matched, inPlace: true, asNow: true },
    });
  };
  const names = (all: string[]) => shortList(all.map((n) => quoted(n, locale)), locale);

  return (
    <>
      <div className="row-wrap">
        <strong>{r.facts(isolated(summary.fileName, locale), summary.rows, fileColumnNames(summary).length)}</strong>
        {summary.sheets.length > 1 && (
          <label className="row-wrap sheet-meta">
            {r.sheet}
            <select className="select" value={summary.sheet ?? ""} onChange={(e) => onSheet(e.target.value)}>
              {summary.sheets.map((s) => <option key={s}>{s}</option>)}
            </select>
          </label>
        )}
      </div>
      {gone.length === 0 ? (
        <p>{t.allThere}</p>
      ) : (
        <div className="stack">
          <h3 className="da-table-title">{r.renamedTitle}</h3>
          <p>{r.renamedText}</p>
          <NameMatches gone={gone} free={free} names={renames} called={calledIn(summary)} onChange={changed((names: Renames) => { setAgreed(false); setRenames(names); })} />
          {needsYes && (
            <label className="da-check">
              <input type="checkbox" checked={isAgreed} onChange={(e) => setAgreed(e.target.checked)} />
              <span>{r.agree}</span>
            </label>
          )}
        </div>
      )}
      {kinds.length > 0 && <p className="callout callout-warn">{t.kinds(shortList(kinds.map((k) => `${quoted(k.name, locale)} (${t.kind[k.kind]})`), locale))}</p>}
      <fieldset className="da-field">
        <legend>{t.decisions}</legend>
        <p className="sheet-meta">{proposals.length > 0 ? t.decisionsText : t.noDecisions}</p>
        {proposals.map((p) => (
          <div key={p.id}>
            <label className="da-check">
              <input type="checkbox" checked={isOn(p) && !p.isGone} disabled={p.isGone} onChange={(e) => changed(setTicks)({ ...ticks, [p.id]: e.target.checked })} />
              <span><Mixed>{sayDecided(p.decided, locale)}</Mixed></span>
            </label>
            {p.axis && <AxisNotes proposal={p} axis={p.axis} ends={typed[p.axis.key] ?? [String(p.axis.min), String(p.axis.max)]} onEnds={(ends) => changed(setTyped)({ ...typed, [p.axis!.key]: ends })} names={names} />}
          </div>
        ))}
      </fieldset>
      <div className="stack">
        <h3 className="da-table-title">{possible.length > 0 ? t.runs(possible.length) : t.none}</h3>
        {possible.length > 0 && <ul>{possible.map((s) => <li key={s.id}><Mixed>{s.title[locale]}</Mixed></li>)}</ul>}
        {missing.length > 0 && (
          <div className="callout callout-warn">
            <div className="callout-lines">
              <p>{t.lost}</p>
              <ul>{missing.map(({ step, lacks }) => <li key={step.id}><Mixed>{step.title[locale]}</Mixed>: {names(lacks)}</li>)}</ul>
            </div>
          </div>
        )}
      </div>
      {lost.length > 0 && (
        <div className="callout callout-err" role="alert">
          <div className="callout-lines">
            <p>{t.notFit}</p>
            <ul>{lost.map((d, i) => <li key={i}><Mixed>{sayDecided(d, locale)}</Mixed>: {explainError(d.why, locale)}</li>)}</ul>
          </div>
        </div>
      )}
      <div className="row-wrap">
        <button type="button" className="btn btn-primary" disabled={working || isOpen || possible.length === 0 || (needsYes && !isAgreed)} onClick={begin}>
          <Play size={16} aria-hidden="true" />
          {t.button}
        </button>
        {working && <span role="status">{t.working}</span>}
      </div>
    </>
  );
};

/** The items and the range of an axis, and what of them the new file says otherwise. */
const AxisNotes: React.FC<{ proposal: Proposal; axis: NonNullable<Proposal["axis"]>; ends: [string, string]; onEnds: (ends: [string, string]) => void; names: (all: string[]) => string }> = ({ proposal, axis, ends, onEnds, names }) => {
  const { locale } = useI18n();
  const { start: t } = templateText[locale];
  if (proposal.isGone) return <p className="sheet-meta">{t.gone}</p>;
  return (
    <div className="stack">
      <div className="row-wrap sheet-meta">
        <span>{t.items(axis.items.length, names(proposal.turned ?? []))}</span>
        {([0, 1] as const).map((at) => (
          <label key={at} className="row-wrap">
            {at === 0 ? t.from : t.to}
            <input
              className="input ask-number"
              inputMode="numeric"
              dir="ltr"
              aria-label={`${at === 0 ? t.from : t.to}: ${axis.name}`}
              value={ends[at]}
              onChange={(e) => onEnds(at === 0 ? [e.target.value, ends[1]] : [ends[0], e.target.value])}
            />
          </label>
        ))}
      </div>
      {proposal.lacks.length > 0 && <p className="callout callout-warn">{t.lacks(names(proposal.lacks))}</p>}
      {proposal.seen && <p className="callout callout-warn">{t.seen(...proposal.seen)}</p>}
    </div>
  );
};
