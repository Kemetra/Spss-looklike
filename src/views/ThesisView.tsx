import React, { useMemo } from "react";
import { Check, FileDown, FileSearch, History, RefreshCw, TriangleAlert } from "lucide-react";
import { api, pickOpenFileDialog } from "../api/client";
import { placeToSave } from "../oneSave";
import { Disclosure } from "../components/Disclosure";
import { Mixed } from "../components/Mixed";
import { PageHeader } from "../components/PageHeader";
import { useI18n } from "../i18n";
import { directionOn } from "../i18n/direction";
import { explainThesisError, thesisText } from "../i18n/thesis";
import type { DatasetSummary } from "../types/dataAnalysis";
import { formatNumber } from "./analysisReport";
import type { Chapter } from "./chapter";
import { noEvidence } from "./findings";
import type { OutputItem } from "./outputs";
import { titleOf } from "./outputExport";
import { checkThesis, doubtsIn, type CheckedCell, type CheckedNumber, type CheckedTable, type NumberState } from "./thesisCheck";
import { changesOf, mentionsOf } from "./thesisUpdate";
import { checkWording } from "./thesisWording";
import { TextRemarks } from "./TextRemarks";
import { impossiblePart } from "./semReport";
import { placeColumns } from "./studyDesign";
import { wordingText } from "../i18n/thesisWording";
import type { useThesis } from "./useThesis";
import "../styles/blocks.css";
import "../styles/thesis.css";
import { SavedFiles, fileNameOf } from "../components/SavedFiles";
import { useStale } from "../components/OldNumbers";
import { useThesisNames } from "./thesisFiles";
import { isolated } from "../i18n/direction";

const STATES: NumberState[] = ["differs", "old", "match", "unknown"];
const ICONS = { match: Check, differs: TriangleAlert, old: History, unknown: null };
const worst = (numbers: CheckedNumber[]) => STATES.find((s) => numbers.some((n) => n.state === s));
const anchor = (index: number) => `thesis-table-${index}`;

const Mark: React.FC<{ state: NumberState; children: React.ReactNode }> = ({ state, children }) => {
  const Icon = ICONS[state];
  return (
    <span className={`th-mark th-${state}`}>
      {Icon && <Icon size={14} aria-hidden="true" />}
      {children}
    </span>
  );
};

/** The table as it stands in the thesis, with a mark at every number. */
const ThesisTableView: React.FC<{ table: CheckedTable }> = ({ table }) => {
  const { locale } = useI18n();
  const t = thesisText[locale];
  return (
    <div className="table-scroll">
      <table className="data-table th-table">
        <tbody>
          {table.rows.map((row, r) => (
            <tr key={r}>
              {row.map((cell, c) => {
                const state = worst(cell.numbers);
                return (
                  <td key={c} colSpan={cell.span}>
                    {state ? (
                      <Mark state={state}>
                        <bdi dir="ltr">{cell.text}</bdi>
                        <span className="sr-only"> ({t.states[state]})</span>
                      </Mark>
                    ) : (
                      <Mixed>{cell.text}</Mixed>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

export const ThesisView: React.FC<{
  session: ReturnType<typeof useThesis>;
  items: OutputItem[];
  /** The results chapter with its hypotheses. */
  chapter: Chapter | null;
  data: DatasetSummary | null;
  onShowResult: (itemId: string) => void;
  onBack: () => void;
}> = ({ session, items, chapter, data, onShowResult, onBack }) => {
  const { locale, dir } = useI18n();
  const t = thesisText[locale];
  const { thesis, lines, path, busy, error, read, picked, pick, copy, writeCopy } = session;
  const stale = useStale(items, data);
  const { words } = useThesisNames();
  const tables = useMemo(() => (thesis ? checkThesis(thesis, items, stale, words) : []), [thesis, items, stale, words]);
  const wording = useMemo(() => (lines ? checkWording(lines, chapter, items, stale, locale) : null), [lines, chapter, items, stale, locale]);
  const changes = useMemo(() => (thesis ? changesOf(thesis, tables) : new Map<string, never>()), [thesis, tables]);
  // A tick belongs to one new number. When the result changes again, the number is no longer ticked.
  const chosen = useMemo(() => [...changes.values()].filter((c) => picked.has(c.id)), [changes, picked]);
  const mentions = useMemo(() => (thesis ? mentionsOf(thesis, chosen) : []), [thesis, chosen]);
  const edits = [...chosen.map((c) => c.edit), ...mentions.flatMap((m) => (m.edit && picked.has(m.id) ? [m.edit] : []))];
  const sure = [...changes.values()].filter((c) => c.sure);
  const hasResults = items.some((i) => i.kind === "analysis");

  const open = async () => {
    const file = await pickOpenFileDialog(t.choose, "docx", t.fileKind);
    if (file) await read(file);
  };
  const save = async () => {
    if (!thesis || !path) return;
    const [, name, ext] = /^(.*)\.([^.]+)$/.exec(thesis.fileName) ?? ["", thesis.fileName, "docx"];
    const folder = path.endsWith(thesis.fileName) ? path.slice(0, -thesis.fileName.length) : "";
    const dest = await placeToSave(t.copyTitle, `${folder}${name} - ${t.copyName}.${ext}`, ext, t.fileKind);
    if (dest) await writeCopy(dest, edits);
  };
  const totals = STATES.map((state) => ({ state, count: tables.reduce((n, table) => n + table.counts[state], 0) }));
  // Tables of words alone have nothing to check.
  const numbered = tables.map((table, index) => ({ table, index })).filter(({ table }) => STATES.some((s) => table.counts[s] > 0));
  const review = numbered.filter(({ table }) => table.counts.differs + table.counts.old > 0);
  const fine = numbered.filter(({ table }) => table.counts.differs + table.counts.old === 0 && table.counts.match > 0);
  const noSource = numbered.filter(({ table }) => table.counts.differs + table.counts.old + table.counts.match === 0);
  const nameOf = (table: CheckedTable, index: number) => table.title || t.tableNumber(index + 1);
  const counted = (table: CheckedTable) =>
    STATES.filter((s) => table.counts[s] > 0)
      .map((s) => `${t.states[s]}: ${table.counts[s]}`)
      .join(locale === "ar" ? "، " : ", ");

  const resultLink = (id: string | null) => {
    const item = items.find((i) => i.id === id);
    return (
      item && (
        <button type="button" className="link" onClick={() => onShowResult(item.id)}>
          <Mixed>{titleOf(item, locale)}</Mixed>
        </button>
      )
    );
  };
  // Three digits, also where the thesis writes two: a number that differs must be seen to differ.
  const savedText = (n: CheckedNumber) =>
    n.saved.length === 0 ? t.runAgain : n.saved.map((v) => formatNumber(n.key ?? "", v, undefined, 3)).join(t.or);
  const finding = (cell: CheckedCell, n: CheckedNumber, key: string, change: ReturnType<typeof changes.get>) => (
    <tr key={key}>
      <td>
        <Mixed>{cell.rowName}</Mixed>
        {cell.rowName && cell.columnName && " / "}
        <Mixed>{cell.columnName}</Mixed>
      </td>
      <td className="tabular">
        <bdi dir="ltr">{n.text}</bdi>
      </td>
      <td className="tabular">
        <bdi dir={n.saved.length === 1 ? "ltr" : undefined}>{savedText(n)}</bdi>
      </td>
      <td>
        <Mark state={n.state}>{t.states[n.state]}</Mark>
      </td>
      <td>{resultLink(n.itemId)}</td>
      <td>
        {change ? (
          <label className="da-check th-pick">
            <input type="checkbox" checked={picked.has(change.id)} onChange={(e) => pick([change.id], e.target.checked)} aria-label={`${t.use} ${change.edit.new}: ${cell.rowName} / ${cell.columnName}`} />
            <bdi dir="ltr" className="tabular">
              {change.edit.new}
            </bdi>
          </label>
        ) : (
          n.saved.length > 0 && <span className="sheet-meta">{t.byHand}</span>
        )}
      </td>
    </tr>
  );
  const hints = (table: CheckedTable) => {
    const ids = [...new Set(table.rows.flat().flatMap((c) => c.numbers.map((n) => n.hintItemId)).filter((id) => id !== null))].slice(0, 3);
    return (
      ids.length > 0 && (
        <p className="sheet-meta row-wrap">
          <span>{t.sameDigits}:</span>
          {ids.map((id) => (
            <React.Fragment key={id}>{resultLink(id)}</React.Fragment>
          ))}
        </p>
      )
    );
  };
  const folded = (title: string, list: typeof numbered) =>
    list.length > 0 && (
      <section className="stack">
        <h2 className="sheet-title">
          {title} ({list.length})
        </h2>
        {list.map(({ table, index }) => (
          <div key={index} id={anchor(index)}>
            <Disclosure title={nameOf(table, index)} hint={counted(table)}>
              <ThesisTableView table={table} />
              {hints(table)}
            </Disclosure>
          </div>
        ))}
      </section>
    );

  return (
    <div className="stack stack-page th-page">
      <PageHeader title={t.title} subtitle={t.subtitle} back={{ label: t.back, onClick: onBack }} />

      {error !== null && (
        <p className="callout callout-err" role="alert">
          {explainThesisError(error, locale)}
        </p>
      )}
      {!hasResults && <p className="callout callout-warn">{t.noResults}</p>}

      <section className="sheet stack" aria-busy={busy}>
        <div className="row-wrap">
          {api.isTauri() && (
            <button type="button" className={thesis ? "btn" : "btn btn-primary"} onClick={open} disabled={busy}>
              <FileSearch size={15} aria-hidden="true" />
              {busy ? t.reading : thesis ? t.chooseOther : t.choose}
            </button>
          )}
          {thesis && path && (
            <button type="button" className={edits.length > 0 ? "btn" : "btn btn-primary"} onClick={() => read(path)} disabled={busy}>
              <RefreshCw size={15} aria-hidden="true" />
              {t.again}
            </button>
          )}
        </div>
        {thesis && (
          <>
            <p>
              <strong>
                <Mixed>{thesis.fileName}</Mixed>
              </strong>
            </p>
            {numbered.length === 0 ? (
              <p>{t.noTables}</p>
            ) : (
              <ul className="th-totals" role="status">
                {totals.map(({ state, count }) => (
                  <li key={state}>
                    <Mark state={state}>{t.states[state]}</Mark> <strong className="tabular">{count}</strong>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
        <div className="sheet-meta">
          <p>{t.limits}</p>
          {thesis && <p>{t.againHint}</p>}
        </div>
      </section>

      {thesis && hasResults && !lines && <p className="callout callout-warn">{wordingText[locale].noText}</p>}
      {wording && hasResults && (
        <TextRemarks wording={wording} feminine={chapter?.feminine ?? true} hasHypotheses={chapter?.hypotheses.some((h) => h.kind !== "question") ?? false} resultLink={resultLink} />
      )}

      {doubtsIn(tables).map((d) => {
        const item = items.find((i) => i.id === d.itemId);
        const named = [...new Set(d.tables.map((i) => nameOf(tables[i], i)))];
        const about = item?.kind === "analysis" && d.doubt === "part" ? placeColumns(item.result) : [];
        const part = item?.kind === "analysis" && d.doubt === "impossible_part" ? impossiblePart(item.result) : null;
        return (
          <div key={`${d.itemId}|${d.doubt}`} className="callout callout-warn"><div className="stack">
            <p>
              <Mixed>{part ? wordingText[locale].tablesOfPart(named, part) : d.doubt === "unsettled_part" ? wordingText[locale].tablesUnsettled(named) : wordingText[locale].tablesWithheld(named, noEvidence(d.doubt === "part" || d.doubt === "impossible_part" ? "rows" : d.doubt, locale), about)}</Mixed>
            </p>
            <p>
              {t.source}: {resultLink(d.itemId)}
            </p>
          </div></div>
        );
      })}
      {numbered.length > 0 && hasResults && (
        <section className="stack">
          <h2 className="sheet-title">
            {t.toReview} ({review.length})
          </h2>
          {review.length === 0 && <p>{t.nothingToReview}</p>}
          {review.map(({ table, index }) => (
            <article key={index} id={anchor(index)} className="sheet stack" aria-label={nameOf(table, index)}>
              <div>
                <h3 className="da-table-title">{nameOf(table, index)}</h3>
                <p className="sheet-meta">{counted(table)}</p>
              </div>
              {table.allDiffer && <p className="callout callout-warn">{t.allDiffer}</p>}
              <div className="table-scroll">
                <table className="data-table th-found">
                  <thead>
                    <tr>
                      {[t.place, t.inThesis, t.inResult, t.state, t.source, t.inCopy].map((h) => (
                        <th key={h}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {table.rows.flatMap((row, r) =>
                      row.flatMap((cell, c) =>
                        cell.numbers.flatMap((n, i) => (n.state === "differs" || n.state === "old" ? [finding(cell, n, `${r}-${c}-${i}`, changes.get(`${index}/${r}/${c}/${i}`))] : [])),
                      ),
                    )}
                  </tbody>
                </table>
              </div>
              <Disclosure title={t.showTable}>
                <ThesisTableView table={table} />
              </Disclosure>
            </article>
          ))}
        </section>
      )}
      {changes.size > 0 && (
        <section className="sheet stack" aria-label={t.copyTitle}>
          <div>
            <h2 className="sheet-title">{t.copyTitle}</h2>
            <p className="sheet-meta">{t.copyHint}</p>
          </div>
          <div className="row-wrap">
            {sure.length > 0 && (
              <button type="button" className="btn btn-sm" onClick={() => pick(sure.map((c) => c.id), true)} disabled={sure.every((c) => picked.has(c.id))} title={t.oldHint}>
                <Check size={14} aria-hidden="true" />
                {t.pickOld(sure.length)}
              </button>
            )}
            {edits.length > 0 && (
              <button type="button" className="btn btn-sm" onClick={() => pick([...picked], false)}>
                {t.pickNone}
              </button>
            )}
          </div>
          {mentions.length > 0 && (
            <div className="stack">
              <div>
                <h3 className="da-table-title">{t.mentions(mentions.length)}</h3>
                <p className="sheet-meta">{t.mentionsHint}</p>
              </div>
              <ul className="th-mentions">
                {mentions.map((m) => (
                  <li key={m.id}>
                    <label className="da-check">
                      <input type="checkbox" disabled={!m.edit} checked={m.edit !== null && picked.has(m.id)} onChange={(e) => pick([m.id], e.target.checked)} />
                      <span>
                        <bdi dir={directionOn(dir, m.before + m.after)}>
                          {m.before}
                          <mark>
                            <bdi dir="ltr">{m.old}</bdi>
                          </mark>
                          {m.after}
                        </bdi>
                        <span className="sheet-meta th-became">
                          {t.became}: <bdi dir="ltr">{m.now.join(t.or)}</bdi>
                          {!m.edit && `. ${t.byHand}`}
                        </span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {api.isTauri() && (
            <div>
              <button type="button" className={edits.length > 0 ? "btn btn-primary" : "btn"} onClick={save} disabled={busy || edits.length === 0}>
                <FileDown size={15} aria-hidden="true" />
                {busy ? t.saving : t.saveCopy(edits.length)}
              </button>
            </div>
          )}
          {copy && (
            <div className="callout row-wrap">
              <SavedFiles files={[copy.path]}>{t.copied(isolated(fileNameOf(copy.path), locale), copy.count)}</SavedFiles>
              <button type="button" className="btn btn-sm" onClick={() => read(copy.path)}>
                {t.readCopy}
              </button>
            </div>
          )}
          <p className="sheet-meta">{t.notInCopy}</p>
        </section>
      )}
      {folded(t.fine, fine)}
      {folded(t.noSource, noSource)}
    </div>
  );
};
