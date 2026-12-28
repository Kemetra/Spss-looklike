import React, { useRef, useState } from "react";
import { ArrowLeft, ArrowRight, FolderOpen, GitCompare } from "lucide-react";
import { Mixed } from "../components/Mixed";
import { PageTabs } from "../components/PageTabs";
import { api, pickDataFileDialog } from "../api/client";
import { useI18n } from "../i18n";
import { explainVersionError, versionsText } from "../i18n/versions";
import { twoRunsText } from "../i18n/twoRuns";
import type { FileVersion, VersionChanges } from "../types/dataAnalysis";
import type { Chapter } from "./chapter";
import { titleOf } from "./outputExport";
import type { OutputItem } from "./outputs";
import { proposed } from "./analysisChoices";
import { StudyRuns } from "./StudyRuns";
import { filesBehind, touchedBy } from "./versions";
import "../styles/papers.css";
import { isolated } from "../i18n/direction";

type Which = "old" | "new";
const nameOf = (path: string) => path.split(/[\\/]/).pop() ?? path;

/** What changed since: in the data file, or in the whole study between two saved runs of it. */
export const VersionsView: React.FC<{ items: OutputItem[]; chapter: Chapter | null; path: string | null; onShowResult: (id: string) => void; onBack: () => void }> = ({ items, chapter, path, onShowResult, onBack }) => {
  const { locale, dir } = useI18n();
  const [tab, setTab] = useState<"data" | "study">("data");
  const r = twoRunsText[locale];
  const t = tab === "data" ? versionsText[locale] : r;
  const Back = dir === "rtl" ? ArrowRight : ArrowLeft;
  return (
    <div className="stack stack-page">
      <div className="page-header">
        <div>
          <button type="button" className="link th-back" onClick={onBack}>
            <Back size={15} aria-hidden="true" /> {versionsText[locale].back}
          </button>
          <h1 className="page-title">{t.title}</h1>
          <p className="page-subtitle">{t.subtitle}</p>
        </div>
      </div>
      <PageTabs label={r.tabs} tabs={[{ id: "data", label: r.dataTab }, { id: "study", label: r.tab }]} current={tab} onSelect={setTab}>
        {tab === "data" ? <DataVersions items={items} onShowResult={onShowResult} /> : <StudyRuns items={items} chapter={chapter} path={path} onShowResult={onShowResult} />}
      </PageTabs>
    </div>
  );
};

const DataVersions: React.FC<{ items: OutputItem[]; onShowResult: (id: string) => void }> = ({ items, onShowResult }) => {
  const { locale } = useI18n();
  const t = versionsText[locale];
  const comma = locale === "ar" ? "، " : ", ";
  const [behind] = useState(() =>
    filesBehind(items).flatMap((w): FileVersion[] => (w.source.type === "file" ? [{ path: w.source.path, sheet: w.sheet, encoding: w.encoding, reading: w.reading ?? null }] : [])),
  );
  const [files, setFiles] = useState<Record<Which, FileVersion | null>>({ old: behind[0] ?? null, new: null });
  const [changes, setChanges] = useState<VersionChanges | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const round = useRef(0);

  const choose = (which: Which, file: FileVersion) => {
    round.current++;
    setBusy(false);
    setFiles((all) => ({ ...all, [which]: file }));
    setChanges(null);
    setError(null);
  };
  const pick = async (which: Which) => {
    const path = await pickDataFileDialog(t.pick);
    // Both versions usually keep the same sheet; without it, the first one is read.
    if (path) choose(which, { path, sheet: null, encoding: null, reading: proposed(files[which === "old" ? "new" : "old"]?.reading) });
  };
  const compare = async (by: string | null, now = files) => {
    if (!now.old || !now.new) return;
    const mine = ++round.current;
    setBusy(true);
    setError(null);
    try {
      let found: VersionChanges;
      const sheet = now.old.sheet;
      const wanted = { ...now.new, sheet: now.new.sheet ?? sheet };
      try {
        found = await api.compareVersions(now.old, wanted, by, locale);
      } catch (e) {
        if (now.new.sheet !== null || sheet === null) throw e;
        found = await api.compareVersions(now.old, now.new, by, locale);
      }
      if (mine === round.current) setChanges(found);
    } catch (e) {
      if (mine !== round.current) return;
      setChanges(null);
      setError(e);
    } finally {
      if (mine === round.current) setBusy(false);
    }
  };

  const fileBox = (which: Which) => {
    const file = files[which];
    const facts = changes?.[which];
    return (
      <section className="pp-file" aria-label={t[which]}>
        <h2 className="sheet-title">{t[which]}</h2>
        {which === "old" && behind.length > 1 && (
          <label className="field-over">
            <span className="field-label">{t.behind}</span>
            <select className="select" value={behind.findIndex((b) => b.path === file?.path && b.sheet === file?.sheet)} onChange={(e) => choose("old", behind[Number(e.target.value)])}>
              {!behind.some((b) => b.path === file?.path && b.sheet === file?.sheet) && <option value={-1} />}
              {behind.map((b, i) => (
                <option key={i} value={i}>
                  {nameOf(b.path!)}
                  {b.sheet ? ` (${b.sheet})` : ""}
                </option>
              ))}
            </select>
          </label>
        )}
        <p>{file?.path ? <bdi title={file.path}>{nameOf(file.path)}</bdi> : <span className="sheet-meta">{t.none}</span>}</p>
        {facts && facts.sheets.length > 1 && file && (
          <label className="field-over">
            <span className="field-label">{t.sheet}</span>
            <select
              className="select"
              value={facts.sheet ?? ""}
              onChange={(e) => {
                const next = { ...files, [which]: { ...file, sheet: e.target.value, reading: proposed(file.reading) } };
                setFiles(next);
                void compare(null, next);
              }}
            >
              {facts.sheets.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
        )}
        <div>
          <button type="button" className="btn" onClick={() => pick(which)} aria-label={`${t.pick}: ${t[which]}`}>
            <FolderOpen size={15} aria-hidden="true" />
            {t.pick}
          </button>
        </div>
      </section>
    );
  };

  return (
    <div className="stack">
      <div className="sheet stack">
        <div className="pp-files">
          {fileBox("old")}
          {fileBox("new")}
        </div>
        <div className="row-wrap">
          <button type="button" className="btn btn-primary" onClick={() => compare(null)} disabled={!files.old || !files.new || busy}>
            <GitCompare size={15} aria-hidden="true" />
            {busy ? t.comparing : t.compare}
          </button>
          <span role="status" className="sr-only">
            {busy ? t.comparing : changes ? t.matched(changes.matched, changes.key) : ""}
          </span>
        </div>
      </div>

      {error !== null && (
        <p className="callout callout-err" role="alert">
          {explainVersionError(error, locale)}
        </p>
      )}
      {changes && (
        <div className="stack" aria-busy={busy}>
          <Changes changes={changes} comma={comma} onBy={(by) => compare(by)} />
          <Results items={items} changes={changes} comma={comma} onShowResult={onShowResult} />
        </div>
      )}
    </div>
  );
};

const Changes: React.FC<{ changes: VersionChanges; comma: string; onBy: (by: string) => void }> = ({ changes: c, comma, onBy }) => {
  const { locale } = useI18n();
  const t = versionsText[locale];
  if (c.old.sha256 === c.new.sha256 && c.old.sheet === c.new.sheet) return <p className="callout callout-info">{t.sameFile}</p>;
  const none = c.rowsAddedTotal + c.rowsRemovedTotal + c.columnsAdded.length + c.columnsRemoved.length + c.columnsRenamed.length + c.changed.length === 0;
  const rows = (title: string, list: number[], total: number) =>
    total > 0 && (
      <p>
        <strong>{title}</strong> <span className="sheet-meta">{t.rowList(list.join(comma), total - list.length)}</span>
      </p>
    );
  const names = (title: string, list: string[]) =>
    list.length > 0 && (
      <p>
        <strong>{title}:</strong>{" "}
        {list.map((n, i) => (
          <React.Fragment key={i}>
            {i > 0 && comma}
            <Mixed>{n}</Mixed>
          </React.Fragment>
        ))}
      </p>
    );
  return (
    <section className="sheet stack">
      <p>
        {t.matched(c.matched, c.key)} {c.reordered && t.reordered}
      </p>
      {c.keys.length > 0 ? (
        <label className="field-over">
          <span className="field-label">{t.match}</span>
          <select className="select" value={c.key ?? ""} onChange={(e) => onBy(e.target.value)}>
            <option value="">{t.byContents}</option>
            {c.keys.map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
        </label>
      ) : (
        !none && <p className="sheet-meta">{t.weak}</p>
      )}
      {none && <p>{t.nothing}</p>}
      {c.rowsAddedTotal + c.rowsRemovedTotal > 0 && (
        <div>
          <h2 className="sheet-title">{t.rows}</h2>
          {rows(t.added(c.rowsAddedTotal), c.rowsAdded, c.rowsAddedTotal)}
          {rows(t.removed(c.rowsRemovedTotal), c.rowsRemoved, c.rowsRemovedTotal)}
        </div>
      )}
      {c.columnsAdded.length + c.columnsRemoved.length + c.columnsRenamed.length > 0 && (
        <div>
          <h2 className="sheet-title">{t.columns}</h2>
          {names(t.columnsAdded, c.columnsAdded)}
          {names(t.columnsRemoved, c.columnsRemoved)}
          {names(t.columnsRenamed, c.columnsRenamed.map((r) => (locale === "ar" ? `${r.from}، صار ${r.to}` : `${r.from}, now ${r.to}`)))}
        </div>
      )}
      {c.changed.length > 0 && (
        <div>
          <h2 className="sheet-title" id="pp-cells">
            {t.cells}
          </h2>
          <div className="table-scroll">
            <table className="data-table" aria-labelledby="pp-cells">
              <thead>
                <tr>
                  {[t.column, t.count, t.filled, t.emptied, t.examples].map((h) => (
                    <th key={h} scope="col">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {c.changed.map((x) => (
                  <tr key={x.name}>
                    <td>
                      <Mixed>{x.name}</Mixed>
                    </td>
                    <td className="tabular">{x.cells}</td>
                    <td className="tabular">{x.filled}</td>
                    <td className="tabular">{x.emptied}</td>
                    <td>
                      {x.examples.slice(0, 3).map((e) => (
                        <div key={e.newRow}>{t.example(e.newRow, isolated(e.before || t.blank, locale), isolated(e.after || t.blank, locale))}</div>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
};

const Results: React.FC<{ items: OutputItem[]; changes: VersionChanges; comma: string; onShowResult: (id: string) => void }> = ({ items, changes, comma, onShowResult }) => {
  const { locale } = useI18n();
  const t = versionsText[locale];
  const { touched, same, others } = touchedBy(items, changes);
  const link = (id: string, title: string) => (
    <button type="button" className="link" onClick={() => onShowResult(id)}>
      <Mixed>{title}</Mixed>
    </button>
  );
  return (
    <section className="sheet stack">
      <h2 className="sheet-title">{t.results}</h2>
      {touched.length + same.length === 0 && <p>{t.noResults}</p>}
      {touched.length > 0 && (
        <div>
          <h3 className="field-label">{t.touched(touched.length)}</h3>
          <ul className="pp-list">
            {touched.map(({ item, reasons, columns }) => (
              <li key={item.id}>
                {link(item.id, titleOf(item, locale))}
                <div className="sheet-meta">{reasons.map((r) => t.reasons[r](columns.map((c) => isolated(c, locale)).join(comma))).join(locale === "ar" ? "؛ " : "; ")}</div>
              </li>
            ))}
          </ul>
          <p className="sheet-meta">{t.how}</p>
        </div>
      )}
      {same.length > 0 && (
        <div>
          <h3 className="field-label">{t.same(same.length)}</h3>
          <ul className="pp-list">
            {same.map((i) => (
              <li key={i.id}>{link(i.id, titleOf(i, locale))}</li>
            ))}
          </ul>
          {changes.reordered && <p className="sheet-meta">{t.sameOrder}</p>}
        </div>
      )}
      {others.length > 0 && <p className="sheet-meta">{t.others(others.length)}</p>}
    </section>
  );
};
