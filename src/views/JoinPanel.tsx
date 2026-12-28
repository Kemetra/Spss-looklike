import React, { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, X } from "lucide-react";
import { LookFrame } from "../components/LookFrame";
import { Mixed, NameOption } from "../components/Mixed";
import { ReportTable } from "../components/ReportBody";
import { useI18n } from "../i18n";
import { joinedText, type JoinedWords } from "../i18n/joined";
import { useLook } from "../look";
import type { JoinedPick, JoinedRecord } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import { firstPick, isTable, keptPick, readyWay, resultOf, sourceOf, whyOut } from "./joinedFit";
import { sourcesOfTable, usualTitle } from "./joinedReport";
import { offered, type Choice } from "./joinedTable";
import { JoinedTop } from "./JoinedEntry";
import { titleOf } from "./outputExport";
import type { AnalysisItem, OutputItem } from "./outputs";
import { useItemsShown, useReport, useThesisNames } from "./thesisFiles";
import { sayIn, translated } from "./thesisWords";
import "../styles/joined.css";

/** An upright page holds about so many columns of numbers. */
const MOST_COLUMNS = 9;
const LAYOUTS: JoinedPick["layout"][] = ["lines", "under", "beside"];
const EMPTY: Omit<JoinedRecord, "sources"> = { picked: { layout: "lines", table: "", columns: [], rows: [] }, digits: null, title: "", note: "" };

interface Line {
  key: string;
  text: string;
  /** In place of the text, such as a field for a name. */
  shown?: React.ReactNode;
}

/** What is in the table, in its order. Buttons do what dragging would, for a mouse, a finger and a keyboard alike. */
const InOrder: React.FC<{ label: string; lines: Line[]; /** The fewest that must stay. */ least: number; t: JoinedWords; onChange: (keys: string[]) => void }> = ({ label, lines, least, t, onChange }) => {
  const list = useRef<HTMLOListElement | null>(null);
  /** The button that was pressed moves with its line, and the keyboard goes with it. */
  const [focus, setFocus] = useState<{ key: string; act: string } | null>(null);
  useEffect(() => {
    if (!focus) return;
    const line = [...(list.current?.children ?? [])].find((li) => (li as HTMLElement).dataset.key === focus.key);
    const wanted = line?.querySelector<HTMLButtonElement>(`[data-act="${focus.act}"]:not(:disabled)`) ?? line?.querySelector<HTMLButtonElement>("button:not(:disabled)");
    wanted?.focus({ preventScroll: true });
  }, [focus]);
  const keys = lines.map((l) => l.key);
  const move = (i: number, by: -1 | 1) => {
    const next = [...keys];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    onChange(next);
    setFocus({ key: keys[i], act: by < 0 ? "up" : "down" });
  };
  const takeOut = (i: number) => {
    onChange(keys.filter((_, n) => n !== i));
    setFocus({ key: keys[i + 1] ?? keys[i - 1] ?? "", act: "out" });
  };
  return (
    <ol className="join-order" aria-label={label} ref={list}>
      {lines.map((l, i) => (
        <li key={l.key} data-key={l.key}>
          <span className="join-name">{l.shown ?? <Mixed>{l.text}</Mixed>}</span>
          <button type="button" className="btn btn-sm" data-act="up" aria-label={t.up(l.text)} disabled={i === 0} onClick={() => move(i, -1)}>
            <ArrowUp size={14} aria-hidden="true" />
          </button>
          <button type="button" className="btn btn-sm" data-act="down" aria-label={t.down(l.text)} disabled={i === lines.length - 1} onClick={() => move(i, 1)}>
            <ArrowDown size={14} aria-hidden="true" />
          </button>
          <button type="button" className="btn btn-sm" data-act="out" aria-label={t.out(l.text)} disabled={lines.length <= least} onClick={() => takeOut(i)}>
            <X size={14} aria-hidden="true" />
          </button>
        </li>
      ))}
    </ol>
  );
};

/** The columns or the rows that were chosen, and a list of the others that these results share. */
const Picked: React.FC<{ what: "columns" | "rows"; all: Choice[]; keys: string[]; t: JoinedWords; onChange: (keys: string[]) => void }> = ({ what, all, keys, t, onChange }) => {
  const others = all.filter((c) => !keys.includes(c.key));
  const groups = [...new Set(others.map((c) => c.group))];
  return (
    <fieldset className="da-field">
      <legend>{t[what]}</legend>
      <InOrder label={t[what]} least={1} t={t} onChange={onChange} lines={keys.flatMap((key) => all.filter((c) => c.key === key).map(({ text }) => ({ key, text })))} />
      {others.length > 0 && (
        <select className="select" aria-label={t.add[what]} value="" onChange={(e) => e.target.value && onChange([...keys, e.target.value])}>
          <option value="">{t.add[what]}</option>
          {groups.map((g) => (
            <optgroup key={g} label={g}>
              {others.filter((c) => c.group === g).map((c) => <NameOption key={c.key} value={c.key}>{c.text}</NameOption>)}
            </optgroup>
          ))}
        </select>
      )}
    </fieldset>
  );
};

/** Puts numbers of several results into one table of the thesis, or changes such a table. `of`: the table to change. `start`: the results that a new one begins with. */
export const JoinPanel: React.FC<{ items: OutputItem[]; of: AnalysisItem | null; start?: string[]; onSave: (record: JoinedRecord) => void; onClose: () => void }> = ({ items, of, start = [], onSave, onClose }) => {
  const { locale } = useI18n();
  const t = joinedText[locale];
  const look = useLook();
  const { words } = useThesisNames();
  const read = (list: JoinedRecord["sources"]) => sourcesOfTable({ sources: translated(list, sayIn(words, locale)), digits: null }, locale, buildReport);
  const [record, setRecord] = useState<JoinedRecord>(() => {
    if (of?.result.joined) return of.result.joined;
    const first = items.filter((i): i is AnalysisItem => i.kind === "analysis" && start.includes(i.id)).map(sourceOf);
    return { ...EMPTY, sources: first, ...(first.length > 1 ? { picked: firstPick(read(first)) } : {}) };
  });
  const { sources, picked, digits, title, note } = record;
  const shown = useItemsShown(items);
  const results = shown.filter((i): i is AnalysisItem => i.kind === "analysis" && !isTable(i));
  const nameOf = (id: string) => {
    const item = shown.find((i) => i.id === id);
    return item ? titleOf(item, locale) : (sources.find((s) => s.id === id)?.name ?? id);
  };

  const put = (next: JoinedRecord["sources"]) => {
    const enough = [sources, next].every((l) => l.length > 1);
    setRecord((r) => ({ ...r, sources: next, picked: enough ? keptPick(read(sources), read(next), r.picked) : next.length > 1 ? firstPick(read(next)) : r.picked }));
  };
  const tick = (id: string) => {
    const item = items.find((i) => i.id === id);
    if (sources.some((s) => s.id === id)) put(sources.filter((s) => s.id !== id));
    else if (item?.kind === "analysis") put([...sources, sourceOf(item)]);
  };
  const pick = (change: Partial<JoinedPick>) => setRecord((r) => ({ ...r, picked: { ...r.picked, ...change } }));

  const ready = sources.length > 1;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- The names and the numbers in the reports follow the look and the language.
  const all = useMemo(() => (ready ? read(sources) : []), [sources, locale, look, words]);
  const { tables, columns, rows } = useMemo(() => (ready ? offered(all, picked) : { tables: [], columns: [], rows: [] }), [ready, all, picked]);
  const report = useReport(useMemo(() => (ready && picked.columns.length > 0 ? resultOf(record) : null), [ready, picked, record]));
  const way = ready ? readyWay(sources.map((s) => s.result), locale) : null;
  const table = report?.tables[0];

  /** Another arrangement begins with the columns that it usually has. */
  const arrangeAs = (layout: JoinedPick["layout"], wanted = picked.table) => {
    const usual = firstPick(all);
    if (usual.layout === layout && (layout === "lines" || !wanted || usual.table === wanted)) return pick(usual);
    const now = offered(all, { layout, table: wanted });
    pick({ layout, table: layout === "lines" ? "" : (now.tables.find((x) => x.key === wanted) ?? now.tables[0])?.key ?? "", columns: now.columns.slice(0, 6).map((c) => c.key), rows: now.rows.map((r) => r.key) });
  };

  const top = useRef<HTMLElement | null>(null);
  useEffect(() => {
    top.current?.scrollIntoView?.({ block: "start" });
    top.current?.focus({ preventScroll: true });
  }, []);

  return (
    <section className="sheet stack join" aria-label={of ? t.edit : t.title} ref={top} tabIndex={-1}>
      <div className="out-head">
        <h2 className="sheet-title out-grow">{of ? t.edit : t.title}</h2>
        <button type="button" className="btn btn-sm" onClick={onClose}>
          <X size={15} aria-hidden="true" />
          {t.close}
        </button>
      </div>
      <p>{results.length < 2 && !of ? t.tooFew : t.intro}</p>
      {(results.length > 1 || of) && (
        <fieldset className="da-field">
          <legend>{t.results}</legend>
          <div className="join-results">
            {results.map((i) => {
              const on = sources.some((s) => s.id === i.id);
              const first = sources.find((s) => s.id !== i.id);
              const why = !on && first ? whyOut(first, items.find((x) => x.id === i.id) as AnalysisItem, locale) : null;
              return (
                <label key={i.id} className="da-check">
                  <input type="checkbox" checked={on} disabled={why !== null} onChange={() => tick(i.id)} />
                  <span>
                    <Mixed>{titleOf(i, locale)}</Mixed>
                    {why && <small className="join-why">{why}</small>}
                  </span>
                </label>
              );
            })}
          </div>
          <p className="sheet-meta" role="status">
            {ready ? t.ticked(sources.length) : t.pick}
          </p>
        </fieldset>
      )}

      {ready && (
        <>
          {way && (
            <p className="callout">
              {t.existing} {way}
            </p>
          )}
          {tables.length === 0 || columns.length === 0 ? (
            <p className="callout callout-warn">{t.nothing}</p>
          ) : (
            <div className="join-choices">
              <fieldset className="da-field">
                <legend>{t.way}</legend>
                {LAYOUTS.map((l) => (
                  <label key={l} className="da-check">
                    <input type="radio" name="join-layout" checked={picked.layout === l} disabled={offered(all, { layout: l, table: "" }).columns.length === 0} onChange={() => arrangeAs(l)} />
                    <span>{t.ways[l]}</span>
                  </label>
                ))}
                {picked.layout !== "lines" && tables.length > 1 && (
                  <label className="da-field">
                    <span>{t.which}</span>
                    <select className="select" value={picked.table} onChange={(e) => arrangeAs(picked.layout, e.target.value)}>
                      {tables.map((x) => <NameOption key={x.key} value={x.key}>{x.title}</NameOption>)}
                    </select>
                  </label>
                )}
              </fieldset>
              <fieldset className="da-field">
                <legend>{t.results}</legend>
                <InOrder
                  label={t.results}
                  least={2}
                  t={t}
                  onChange={(ids) => put(ids.flatMap((id) => sources.filter((s) => s.id === id)))}
                  lines={sources.map((s, i) => ({
                    key: s.id,
                    text: nameOf(s.id),
                    shown: (
                      <input
                        className="input"
                        dir={s.name ? "auto" : undefined}
                        aria-label={t.nameOf(nameOf(s.id))}
                        title={nameOf(s.id)}
                        placeholder={all[i]?.name}
                        value={s.name ?? ""}
                        onChange={(e) => setRecord((r) => ({ ...r, sources: r.sources.map((x) => (x.id === s.id ? { ...x, name: e.target.value || null } : x)) }))}
                      />
                    ),
                  }))}
                />
              </fieldset>
              <Picked what="columns" all={columns} keys={picked.columns} t={t} onChange={(keys) => pick({ columns: keys })} />
              {picked.layout !== "lines" && <Picked what="rows" all={rows} keys={picked.rows} t={t} onChange={(keys) => pick({ rows: keys })} />}
              <label className="da-field">
                <span>{t.tableTitle}</span>
                <input className="input" dir={title ? "auto" : undefined} placeholder={usualTitle(all, locale)} value={title} onChange={(e) => setRecord((r) => ({ ...r, title: e.target.value }))} />
              </label>
              <label className="da-field">
                <span>{t.digits}</span>
                <select className="select" value={digits ?? ""} onChange={(e) => setRecord((r) => ({ ...r, digits: e.target.value ? (Number(e.target.value) as 2 | 3) : null }))}>
                  <option value="">{t.asThesis(look.digits)}</option>
                  <option value="2">2</option>
                  <option value="3">3</option>
                </select>
              </label>
              <label className="da-field join-note">
                <span>{t.note}</span>
                <textarea className="textarea" rows={2} dir={note ? "auto" : undefined} placeholder={t.noteHint} value={note} onChange={(e) => setRecord((r) => ({ ...r, note: e.target.value }))} />
              </label>
            </div>
          )}
          {table && columns.length > 0 && (
            <>
              {table.headers.length - 1 > MOST_COLUMNS && <p className="callout callout-warn">{t.wide(table.headers.length - 1)}</p>}
              <section className="stack" aria-label={t.preview}>
                <LookFrame>
                  {report?.figures && <JoinedTop lead={report.paragraphs.filter((p) => !report.cautions?.includes(p)).slice(1)} figures={report.figures} tools={false} />}
                  <ReportTable table={table} />
                </LookFrame>
              </section>
              <div className="row-wrap">
                <button type="button" className="btn btn-primary" onClick={() => onSave({ ...record, title: title.trim(), note: note.trim(), sources: sources.map((s) => ({ ...s, name: s.name?.trim() || null })) })}>
                  {of ? t.change : t.save}
                </button>
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
};
