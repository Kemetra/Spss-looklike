import React, { useMemo, useRef, useState } from "react";
import { FolderOpen } from "lucide-react";
import { api, pickOpenFileDialog } from "../api/client";
import { Comparison } from "../components/Comparison";
import { Disclosure } from "../components/Disclosure";
import { Mixed } from "../components/Mixed";
import { useI18n } from "../i18n";
import { explainOutputError, outputsText } from "../i18n/outputs";
import { upper } from "../i18n/planRecord";
import { sayCause, sayHypothesis, twoRunsText } from "../i18n/twoRuns";
import type { VersionChanges } from "../types/dataAnalysis";
import type { Chapter } from "./chapter";
import { titleOf } from "./outputExport";
import { isFromNewerVersion, readOutputs, type OutputItem } from "./outputs";
import { compareRuns, filesToLookAt, gathered, isOther, type Pair, type Run } from "./twoRuns";
import "../styles/papers.css";

interface Earlier {
  path: string;
  run: Run;
  /** What differs between the data files, where both could be opened. */
  changes: VersionChanges[];
  /** Entries of the file that this version cannot show. */
  unread: number;
}
const fileOf = (path: string) => path.split(/[\\/]/).pop() ?? path;

/** The open thesis beside an earlier saved run of the same study. */
export const StudyRuns: React.FC<{ items: OutputItem[]; chapter: Chapter | null; path: string | null; onShowResult: (id: string) => void }> = ({ items, chapter, path, onShowResult }) => {
  const { locale } = useI18n();
  const t = twoRunsText[locale];
  const [earlier, setEarlier] = useState<Earlier | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const round = useRef(0);
  const count = (all: OutputItem[]) => all.filter((i) => i.kind !== "text").length;

  const choose = async () => {
    const chosen = await pickOpenFileDialog(t.pick, "tsout", t.kind);
    if (!chosen) return;
    const mine = ++round.current;
    setBusy(true);
    setError(null);
    setEarlier(null);
    try {
      const raw = await api.openOutputFile(chosen);
      if (isFromNewerVersion(raw)) throw new Error("data_error|output_newer|");
      const file = readOutputs(raw);
      if (!file) throw new Error("data_error|output_unreadable|");
      const run: Run = { items: file.items, chapter: file.chapter };
      // A file that is gone or cannot be read is said on the page, beside the results that it concerns.
      const looked = await Promise.all(filesToLookAt(run, { items, chapter }).map((f) => api.compareVersions(f.was, f.is, null, locale).catch(() => null)));
      if (mine === round.current) setEarlier({ path: chosen, run, changes: looked.filter((c) => c !== null), unread: file.unread.items.length });
    } catch (e) {
      if (mine === round.current) setError(e);
    } finally {
      if (mine === round.current) setBusy(false);
    }
  };

  const found = useMemo(() => earlier && compareRuns(earlier.run, { items, chapter }, earlier.changes, locale), [earlier, items, chapter, locale]);
  return (
    <div className="stack">
      <div className="sheet stack">
        <div className="pp-files">
          <section className="pp-file" aria-label={t.before}>
            <h2 className="sheet-title">{t.before}</h2>
            <p>{earlier ? <bdi title={earlier.path}>{fileOf(earlier.path)}</bdi> : <span className="sheet-meta">{t.none}</span>}</p>
            {earlier && <p className="sheet-meta">{t.results(count(earlier.run.items))}</p>}
            <div>
              <button type="button" className="btn btn-primary" onClick={choose} disabled={busy || count(items) === 0}>
                <FolderOpen size={15} aria-hidden="true" />
                {busy ? t.comparing : t.pick}
              </button>
            </div>
          </section>
          <section className="pp-file" aria-label={t.now}>
            <h2 className="sheet-title">{t.now}</h2>
            <p>{path ? <bdi title={path}>{fileOf(path)}</bdi> : <span className="sheet-meta">{t.unsaved}</span>}</p>
            <p className="sheet-meta">{t.results(count(items))}</p>
          </section>
        </div>
        {count(items) === 0 && <p>{t.nothingOpen}</p>}
        <span role="status" className="sr-only">
          {busy ? t.comparing : found ? t.summary(found.pairs.filter(isOther).length, found.pairs.length) : ""}
        </span>
      </div>
      {error !== null && (
        <p className="callout callout-err" role="alert">
          {explainOutputError(error, locale)}
        </p>
      )}
      {found && earlier && <Found found={found} feminine={chapter?.feminine ?? true} unread={earlier.unread} onShowResult={onShowResult} />}
    </div>
  );
};

const Found: React.FC<{ found: ReturnType<typeof compareRuns>; feminine: boolean; unread: number; onShowResult: (id: string) => void }> = ({ found, feminine, unread, onShowResult }) => {
  const { locale } = useI18n();
  const t = twoRunsText[locale];
  const { pairs, gone, added, hypotheses, form } = found;
  const other = pairs.filter(isOther);
  const alarms = pairs.filter((p) => p.isUnexplained);
  const title = (item: OutputItem) => titleOf(item, locale);
  const link = (item: OutputItem) => (
    <button type="button" className="link" onClick={() => onShowResult(item.id)}>
      <Mixed>{title(item)}</Mixed>
    </button>
  );
  const list = (all: Pair[], more?: (p: Pair) => string | null) => (
    <ul className="pp-list">
      {all.map((p) => (
        <li key={p.after.id}>
          {link(p.after)}
          {more?.(p) && <span className="sheet-meta"> {more(p)}</span>}
        </li>
      ))}
    </ul>
  );
  const causes = gathered(other);
  const moved = pairs.filter((p) => p.numbers === "other" && p.before.kind === "analysis");
  const open = ([["unknown", "isUnknown"], ["more", "isMore"], ["unseen", "isUnseen"], ["reordered", "isReordered"]] as const).map(([text, key]) => [text, pairs.filter((p) => p[key])] as const).filter(([, all]) => all.length > 0);

  const nothing = pairs.length > 0 && other.length === 0 && gone.length + added.length + hypotheses.length === 0;
  const isAll = nothing && open.length === 0 && unread === 0;
  return (
    <div className="stack blocks">
      <p className={isAll ? "callout callout-ok" : "callout callout-info"}>{pairs.length === 0 ? t.nothingShared : isAll ? t.allSame(pairs.length) : nothing ? t.partSame(pairs.length) : t.summary(other.length, pairs.length)}</p>
      {alarms.length > 0 && (
        <section className="callout callout-warn stack" role="alert">
          <h2 className="sheet-title">{t.unexplained}</h2>
          <p>{t.unexplainedHint}</p>
          {list(alarms, (p) => p.r && t.otherR(...p.r))}
        </section>
      )}
      {hypotheses.length > 0 && (
        <section className="sheet stack">
          <h2 className="sheet-title">{t.decisions}</h2>
          <ul className="pp-list">
            {hypotheses.map((h, i) => (
              <li key={i}>
                <Mixed>{h.text}</Mixed>
                <div className="sheet-meta">{sayHypothesis(h, locale, feminine)}</div>
              </li>
            ))}
          </ul>
        </section>
      )}
      {causes.length > 0 && (
        <section className="sheet stack">
          <h2 className="sheet-title">{t.causes}</h2>
          {causes.map(({ cause, pairs: all }, i) => (
            <div key={i}>
              <h3 className="pp-cause">
                <Mixed>{upper(sayCause(cause, locale))}</Mixed>
              </h3>
              {list(all, (p) => `(${p.numbers === "other" ? t.moved : t.still})`)}
            </div>
          ))}
        </section>
      )}
      {moved.map((p) => p.before.kind === "analysis" && p.after.kind === "analysis" && (
        <Disclosure key={p.after.id} title={t.numbers(title(p.after))}>
          <Comparison before={p.before.result} after={p.after.result} names={p.names} />
        </Disclosure>
      ))}
      {gone.length + added.length > 0 && (
        <section className="sheet stack">
          {gone.length > 0 && (
            <div>
              <h2 className="sheet-title">{t.gone}</h2>
              <ul className="pp-list">{gone.map((i) => <li key={i.id}><Mixed>{title(i)}</Mixed></li>)}</ul>
            </div>
          )}
          {added.length > 0 && (
            <div>
              <h2 className="sheet-title">{t.added}</h2>
              <ul className="pp-list">{added.map((i) => <li key={i.id}>{link(i)}</li>)}</ul>
            </div>
          )}
        </section>
      )}
      {other.length < pairs.length && !nothing && (
        <Disclosure title={t.same(pairs.length - other.length)}>{list(pairs.filter((p) => !isOther(p)))}</Disclosure>
      )}
      {form.length > 0 && (
        <section className="sheet stack">
          <h2 className="sheet-title">{t.form}</h2>
          <ul className="pp-list">{form.map((f) => <li key={f}>{t.forms[f]}</li>)}</ul>
        </section>
      )}
      {(open.length > 0 || unread > 0) && (
        <section className="sheet stack">
          <h2 className="sheet-title">{t.open}</h2>
          {unread > 0 && <p>{outputsText[locale].unread(unread)}</p>}
          {open.map(([text, all]) => (
            <div key={text}>
              <p>{t[text]}</p>
              {list(all)}
            </div>
          ))}
        </section>
      )}
      <p className="sheet-meta">{t.limits}</p>
    </div>
  );
};
