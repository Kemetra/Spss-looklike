import React, { useEffect, useMemo, useRef, useState } from "react";
import { FolderOpen, Play, RotateCcw, X } from "lucide-react";
import { api, pickDataFileDialog } from "../api/client";
import { Comparison } from "../components/Comparison";
import { Disclosure } from "../components/Disclosure";
import { useI18n } from "../i18n";
import { explainError } from "../i18n/dataAnalysis";
import { repeatText } from "../i18n/repeat";
import { fileColumnNames, proposed } from "./analysisChoices";
import { titleOf } from "./outputExport";
import type { OutputItem } from "./outputs";
import { CannotRepeat, columnsOf, isStep, placeOf, sameNumbers, type Renames, type Reopened, type Step } from "./repeat";
import { byFile, isOwnFile, questionsFor, type useRepeat } from "./useRepeat";

type Repeat = ReturnType<typeof useRepeat>;

/** Runs the analyses of the output list again on another file, and shows the old and new numbers. */
export const RepeatPanel: React.FC<{ items: OutputItem[]; repeat: Repeat; onClose: () => void }> = ({ items, repeat, onClose }) => {
  const { locale } = useI18n();
  const t = repeatText[locale];
  const { file, job, done, at, state, error } = repeat;
  const groups = useMemo(() => byFile(items.filter(isStep)), [items]);
  const [place, setPlace] = useState("");
  const [off, setOff] = useState<string[]>([]);
  const [path, setPath] = useState("");
  const others = items.filter((i) => i.kind !== "text" && i.kind !== "spss" && !isStep(i));
  const group = groups.find((g) => placeOf(g[0].made.work) === place) ?? groups[0];
  const busy = state === "opening" || state === "running";
  const reason = (e: unknown) => (e instanceof CannotRepeat ? t.reasons[e.code](e.detail) : explainError(e, locale));

  // The outcome appears where the form was, so the page and the keyboard go to it.
  const outcome = useRef<HTMLDivElement | null>(null);
  const ended = state === "stopped" || state === "finished";
  useEffect(() => {
    if (ended) outcome.current?.focus();
  }, [ended]);

  const header = (
    <div className="out-head">
      <h2 className="sheet-title out-grow">{t.title}</h2>
      <button
        type="button"
        className="btn btn-sm"
        disabled={busy}
        onClick={() => {
          repeat.close();
          onClose();
        }}
      >
        <X size={15} aria-hidden="true" />
        {t.close}
      </button>
    </div>
  );
  const notRepeated = others.length > 0 && (
    <p className="sheet-meta">
      {t.cannot} <bdi>{others.map((i) => titleOf(i, locale)).join("، ")}</bdi>
    </p>
  );

  if (job) {
    const title = job.steps[at]?.title ?? "";
    return (
      <section className="sheet stack" aria-label={t.title}>
        {header}
        {state === "running" && (
          <div className="row-wrap" role="status">
            <progress max={job.steps.length} value={at} aria-label={t.title} />
            <span>{t.running(at + 1, job.steps.length, title)}</span>
            <button type="button" className="btn btn-sm" onClick={repeat.stop}>
              {t.stop}
            </button>
          </div>
        )}
        {ended && (
          <div ref={outcome} tabIndex={-1} className={`callout ${state === "finished" ? "" : "callout-warn"}`} role="status">
            {state === "finished" ? (
              <p>{t.finished(done.length)}</p>
            ) : error === null ? (
              <p>{t.stoppedByYou(done.length)}</p>
            ) : (
              <>
                <p>{t.stopped(title)}</p>
                <p>{reason(error)}</p>
                <p>{t.keptSoFar(done.length)}</p>
              </>
            )}
            {state === "stopped" && (
              <div className="row-wrap">
                <button type="button" className="btn btn-sm" onClick={() => repeat.goOn(false)}>
                  {error === null ? t.goOn : t.again}
                </button>
                {error !== null && (
                  <button type="button" className="btn btn-sm" onClick={() => repeat.goOn(true)}>
                    {t.skip}
                  </button>
                )}
              </div>
            )}
          </div>
        )}
        {done.map((r) => (
          <Disclosure key={r.id} title={r.title} hint={`${sameNumbers(r.before, r.after) ? t.identical : t.changed}${r.notices.length > 0 ? ` ${t.check}` : ""}`} defaultOpen={job.steps.length === 1}>
            {r.notices.map((n) => (
              <p key={n.code + n.detail} className="callout callout-warn">
                {t.notices[n.code](n.detail)}
              </p>
            ))}
            <Comparison before={r.before} after={r.after} names={job.renames} />
          </Disclosure>
        ))}
      </section>
    );
  }

  if (!group) {
    return (
      <section className="sheet stack" aria-label={t.title}>
        {header}
        <p>{t.nothing}</p>
        {notRepeated}
      </section>
    );
  }

  const { source, sheet, encoding, reading } = group[0].made.work;
  const chosen = group.filter((s) => !off.includes(s.id));
  const openPath = (p: string) => repeat.open({ type: "file", path: p }, { sheet, reading: proposed(reading) });
  return (
    <section className="sheet stack" aria-label={t.title}>
      {header}
      <p>{t.intro}</p>
      {groups.length > 1 && (
        <label className="row-wrap">
          {t.from}
          <select className="select" value={placeOf(group[0].made.work)} disabled={busy} onChange={(e) => setPlace(e.target.value)}>
            {groups.map((g) => {
              const { work } = g[0].made;
              return (
                <option key={placeOf(work)} value={placeOf(work)}>
                  {[work.fileName, work.sheet, t.entries(g.length)].filter(Boolean).join(" · ")}
                </option>
              );
            })}
          </select>
        </label>
      )}
      <fieldset className="da-field">
        <legend>{t.which}</legend>
        {group.map((s) => (
          <label key={s.id} className="da-check">
            <input type="checkbox" checked={!off.includes(s.id)} disabled={busy} onChange={() => setOff((all) => (all.includes(s.id) ? all.filter((x) => x !== s.id) : [...all, s.id]))} />
            <bdi>{titleOf(s, locale)}</bdi>
          </label>
        ))}
        {notRepeated}
      </fieldset>
      <div className="row-wrap">
        {api.isTauri() ? (
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            onClick={async () => {
              const picked = await pickDataFileDialog(t.otherFile);
              if (picked) await openPath(picked);
            }}
          >
            <FolderOpen size={16} aria-hidden="true" />
            {t.otherFile}
          </button>
        ) : (
          <form
            className="row-wrap"
            onSubmit={(e) => {
              e.preventDefault();
              openPath(path);
            }}
          >
            <input className="input" aria-label={t.pathLabel} placeholder={t.pathLabel} value={path} onChange={(e) => setPath(e.target.value)} />
            <button type="submit" className="btn btn-primary" disabled={busy || !path}>
              {t.useFile}
            </button>
          </form>
        )}
        <button type="button" className="btn" disabled={busy} onClick={() => repeat.open(source, { sheet, encoding, reading }, group[0].made.work)}>
          <RotateCcw size={15} aria-hidden="true" />
          {t.sameFile}
        </button>
        {state === "opening" && <span role="status">{t.opening}</span>}
      </div>
      {error !== null && (
        <p className="callout callout-err" role="alert">
          {reason(error)}
        </p>
      )}
      {file && <Settle key={`${file.summary.token} ${chosen.map((s) => s.id).join()}`} steps={chosen} file={file} repeat={repeat} />}
    </section>
  );
};

/** What is left to settle once the file is known: other column names, and where the results go. */
const Settle: React.FC<{ steps: Step[]; file: Reopened; repeat: Repeat }> = ({ steps, file, repeat }) => {
  const { locale } = useI18n();
  const t = repeatText[locale];
  const { summary, source } = file;
  const { gone, free, suggested } = useMemo(() => questionsFor(steps, file), [steps, file]);
  const [renames, setRenames] = useState<Renames>(suggested);
  const [agreed, setAgreed] = useState(false);
  const own = steps.every((s) => isOwnFile(s, file));
  const [inPlace, setInPlace] = useState(own);
  const matched = Object.fromEntries(Object.entries(renames).filter(([, to]) => to));
  const possible = steps.filter((s) => columnsOf(s.made).every((n) => !gone.includes(n) || matched[n]));
  const lost = steps.filter((s) => !possible.includes(s));
  const needsYes = Object.keys(matched).length > 0;
  return (
    <>
      <div className="row-wrap">
        <strong>
          <bdi>{t.facts(summary.fileName, summary.rows, fileColumnNames(summary).length)}</bdi>
        </strong>
        {summary.sheets.length > 1 && (
          <label className="row-wrap sheet-meta">
            {t.sheet}
            <select className="select" value={summary.sheet ?? ""} onChange={(e) => repeat.open(source, { sheet: e.target.value, reading: proposed(summary.reading) })}>
              {summary.sheets.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
        )}
      </div>
      {gone.length === 0 ? (
        <p>{t.allThere}</p>
      ) : (
        <div className="stack">
          <h3 className="da-table-title">{t.renamedTitle}</h3>
          <p>{t.renamedText}</p>
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t.oldName}</th>
                  <th>{t.newName}</th>
                </tr>
              </thead>
              <tbody>
                {gone.map((name) => (
                  <tr key={name}>
                    <td>
                      <bdi>{name}</bdi>
                    </td>
                    <td>
                      <select
                        className="select"
                        aria-label={`${t.newName}: ${name}`}
                        value={renames[name]}
                        onChange={(e) => {
                          setAgreed(false);
                          setRenames((all) => ({ ...all, [name]: e.target.value }));
                        }}
                      >
                        <option value="">{t.notThere}</option>
                        {free
                          .filter((f) => f === renames[name] || !Object.values(renames).includes(f))
                          .map((f) => (
                            <option key={f}>{f}</option>
                          ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {lost.length > 0 && <p className="callout callout-warn">{t.leftOut(lost.map((s) => titleOf(s, locale)).join("، "))}</p>}
          {needsYes && (
            <label className="da-check">
              <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
              <span>{t.agree}</span>
            </label>
          )}
        </div>
      )}
      <fieldset className="da-field">
        <legend>{t.where}</legend>
        {[true, false].map((v) => (
          <label key={String(v)} className="da-check">
            <input type="radio" name="repeat-where" checked={inPlace === v} onChange={() => setInPlace(v)} />
            <span>{v ? t.inPlace : t.beside}</span>
          </label>
        ))}
      </fieldset>
      <div>
        <button
          type="button"
          className="btn btn-primary"
          disabled={possible.length === 0 || (needsYes && !agreed)}
          onClick={() => repeat.start({ steps: possible.map((step) => ({ step, title: titleOf(step, locale) })), renames: matched, inPlace })}
        >
          <Play size={16} aria-hidden="true" />
          {t.start(possible.length)}
        </button>
      </div>
    </>
  );
};
