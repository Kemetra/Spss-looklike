import React, { useEffect, useMemo, useRef, useState } from "react";
import { FolderOpen, Play, RotateCcw, X } from "lucide-react";
import { api, pickDataFileDialog } from "../api/client";
import { Comparison } from "../components/Comparison";
import { Disclosure } from "../components/Disclosure";
import { Mixed } from "../components/Mixed";
import { NameMatches } from "../components/NameMatches";
import { useI18n } from "../i18n";
import { documentText } from "../i18n/chapter";
import { explainError } from "../i18n/dataAnalysis";
import { fileNowText, sayChanged } from "../i18n/fileNow";
import { quoted, shortList } from "../i18n/mends";
import { repeatText } from "../i18n/repeat";
import { calledIn, fileColumnNames, orderOfSample, proposed, type SavedSession } from "./analysisChoices";
import { namesApart } from "./ways";
import { titleOf } from "./outputExport";
import { isLinked, reconsidered, type Chapter, type Reconsidered } from "./chapter";
import { changedSince } from "./decisions";
import { isTable } from "./joinedFit";
import { axesWithout, calledAs } from "./otherNames";
import type { OutputItem } from "./outputs";
import { CannotRepeat, columnsOf, isStep, placeOf, sameNumbers, type Renames, type Reopened, type Step } from "./repeat";
import { onlyNewerRules, sameAnswer } from "./textEvidence";
import { byFile, isOwnFile, questionsFor, type Repeated, type useRepeat } from "./useRepeat";
import { isolated } from "../i18n/direction";

type Repeat = ReturnType<typeof useRepeat>;
const NO_NAMES: Renames = {};
const isArabicSample = ({ source }: SavedSession) => source.type === "sample" && source.locale === "ar";

/** Runs the analyses of the output list again on another file, and shows the old and new numbers. */
export const RepeatPanel: React.FC<{ items: OutputItem[]; repeat: Repeat; chapter: Chapter | null; /** New names of columns that the person has given already. */ calledNow?: Renames; onData: () => void; onChapter: () => void }> = ({ items, repeat, chapter, calledNow = NO_NAMES, onData, onChapter }) => {
  const { locale } = useI18n();
  const t = repeatText[locale];
  const { file, job, done, at, state, error, asked, rest } = repeat;
  const groups = useMemo(() => byFile(items.filter(isStep)), [items]);
  const [place, setPlace] = useState("");
  const [off, setOff] = useState<string[]>([]);
  // The results that were asked for on another page are ticked, and no others.
  const [ticked, setTicked] = useState<typeof asked>(null);
  if (ticked !== asked) {
    setTicked(asked);
    const of = asked && groups.find((g) => g.some((s) => asked.includes(s.id)));
    if (of) {
      setPlace(placeOf(of[0].made.work));
      setOff(of.filter((s) => !asked.includes(s.id)).map((s) => s.id));
    }
  }
  const [path, setPath] = useState("");
  const next = items.filter(isStep).filter((s) => rest.includes(s.id));
  const others = items.filter((i) => i.kind !== "text" && i.kind !== "spss" && !isStep(i) && !isTable(i));
  const group = groups.find((g) => placeOf(g[0].made.work) === place) ?? groups[0];
  /** The made-up answers can stand in the list in two orders, and nothing else tells these results apart. */
  const inOrders = groups.filter((g) => isArabicSample(g[0].made.work)).length > 1;
  const busy = state === "opening" || state === "running";
  const reason = (e: unknown) => (e instanceof CannotRepeat ? t.reasons[e.code](e.detail) : explainError(e, locale));

  // The outcome appears where the form was, so the page and the keyboard go to it.
  const outcome = useRef<HTMLDivElement | null>(null);
  const ended = state === "stopped" || state === "finished";
  useEffect(() => {
    if (ended) outcome.current?.focus();
  }, [ended]);

  // Someone who asked on another page looks for the panel, which can stand below a long list.
  const top = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!asked) return;
    top.current?.scrollIntoView({ block: "start" });
    top.current?.focus({ preventScroll: true });
  }, [asked]);

  /** The analyses of a template have no earlier result. */
  const isFirst = job?.steps.every(({ step }) => step.result === null) ?? false;
  const heading = isFirst ? t.firstTitle : asked ? t.againTitle : t.title;
  const header = (
    <div className="out-head" ref={top} tabIndex={-1}>
      <h2 className="sheet-title out-grow">{heading}</h2>
      <button
        type="button"
        className="btn btn-sm"
        disabled={busy}
        onClick={repeat.close}
      >
        <X size={15} aria-hidden="true" />
        {t.close}
      </button>
    </div>
  );
  const notRepeated = others.length > 0 && (
    <p className="sheet-meta">
      {t.cannot} <Mixed>{others.map((i) => titleOf(i, locale)).join("، ")}</Mixed>
    </p>
  );

  if (job) {
    const title = job.steps[at]?.title ?? "";
    return (
      <section className="sheet stack" aria-label={heading}>
        {header}
        {state === "running" && (
          <div className="row-wrap" role="status">
            <progress max={job.steps.length} value={at} aria-label={heading} />
            <span>{t.running(at + 1, job.steps.length, title)}</span>
            <button type="button" className="btn btn-sm" onClick={repeat.stop}>
              {t.stop}
            </button>
          </div>
        )}
        {ended && (
          <div ref={outcome} tabIndex={-1} className={`callout ${state === "finished" ? "" : "callout-warn"}`} role="status">
            <div className="callout-lines stack">
              {state === "finished" ? (
                <p>{(isFirst ? t.finishedFirst : asked ? t.finishedAgain : t.finished)(done.length)}</p>
              ) : error === null ? (
                <p>{t.stoppedByYou(done.length)}</p>
              ) : (
                <>
                  <p>{t.stopped(title)}</p>
                  <p>{reason(error)}</p>
                  <p>{(isFirst ? t.keptFirst : t.keptSoFar)(done.length)}</p>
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
                  {error !== null && file && job.steps[at] && isOwnFile(job.steps[at].step, file) && (
                    <button type="button" className="btn btn-sm btn-primary" onClick={onData} title={t.toDataHint}>
                      {t.toData}
                    </button>
                  )}
                </div>
              )}
              {chapter && job.inPlace && <InChapter chapter={chapter} items={items} done={done} isAll={state === "finished"} />}
              {state === "finished" && next.length > 0 && (
                <div>
                  <button type="button" className="btn btn-sm" onClick={() => void repeat.show(next)}>
                    {t.next(byFile(next)[0][0].made.work.fileName)}
                  </button>
                </div>
              )}
              {state === "finished" && chapter && done.some((r) => isLinked(chapter, r.id)) && (
                <div>
                  <button type="button" className="btn btn-sm btn-primary" onClick={onChapter}>
                    {t.toChapter}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
        {done.map((r) => {
          const notices = r.notices.map((n) => (
            <p key={n.code + n.detail} className="callout callout-warn">
              {t.notices[n.code](n.detail)}
            </p>
          ));
          // A first result has nothing to stand beside, so only what has to be checked is said here.
          if (!r.before) return notices.length > 0 && <Disclosure key={r.id} title={r.title} hint={t.check} defaultOpen>{notices}</Disclosure>;
          return (
            <Disclosure key={r.id} title={r.title} hint={`${sameNumbers(r.before, r.after) ? t.identical : t.changed}${notices.length > 0 ? ` ${t.check}` : ""}`} defaultOpen={job.steps.length === 1}>
              {notices}
              <Comparison before={r.before} after={r.after} names={job.renames} />
            </Disclosure>
          );
        })}
      </section>
    );
  }

  if (!group) {
    return (
      <section className="sheet stack" aria-label={asked ? t.againTitle : t.title}>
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
    <section className="sheet stack" aria-label={asked ? t.againTitle : t.title}>
      {header}
      {!asked && <p>{t.intro}</p>}
      {groups.length > 1 && !asked && (
        <label className="row-wrap">
          {t.from}
          <select className="select" value={placeOf(group[0].made.work)} disabled={busy} onChange={(e) => setPlace(e.target.value)}>
            {groups.map((g) => {
              const { work } = g[0].made;
              return (
                <option key={placeOf(work)} value={placeOf(work)}>
                  {[work.fileName, work.sheet, inOrders && isArabicSample(work) && (orderOfSample(work) ? t.byMeaning : t.byAlphabet), t.entries(g.length)].filter(Boolean).join(" · ")}
                </option>
              );
            })}
          </select>
        </label>
      )}
      <fieldset className="da-field">
        <legend>{asked ? t.whichAgain : t.which}</legend>
        {group.map((s) => (
          <label key={s.id} className="da-check">
            <input type="checkbox" checked={!off.includes(s.id)} disabled={busy} onChange={() => setOff((all) => (all.includes(s.id) ? all.filter((x) => x !== s.id) : [...all, s.id]))} />
            <Mixed>{titleOf(s, locale)}</Mixed>
          </label>
        ))}
        {!asked && notRepeated}
      </fieldset>
      <div className="row-wrap">
        {asked ? null : api.isTauri() ? (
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
        {(!asked || error !== null) && (
          <button type="button" className="btn" disabled={busy} onClick={() => repeat.open(source, { sheet, encoding, reading }, group[0].made.work)}>
            <RotateCcw size={15} aria-hidden="true" />
            {t.sameFile}
          </button>
        )}
        {state === "opening" && <span role="status">{t.opening}</span>}
      </div>
      {error !== null && (
        <p className="callout callout-err" role="alert">
          {reason(error)}
        </p>
      )}
      {file && <Settle key={`${file.summary.token} ${chosen.map((s) => s.id).join()}`} steps={chosen} file={file} repeat={repeat} calledNow={calledNow} />}
    </section>
  );
};

/** What the new numbers mean for the results chapter: decisions that are others now, and words of the person that stand beside other numbers. */
const InChapter: React.FC<{ chapter: Chapter; items: OutputItem[]; done: Repeated[]; isAll: boolean }> = ({ chapter, items, done, isAll }) => {
  const { locale } = useI18n();
  const t = repeatText[locale].inChapter;
  const d = documentText(locale, chapter.feminine);
  const other = done.flatMap((r) => (r.before && !sameAnswer(r.before, r.after) ? [[r.id, r.before] as const] : []));
  const all = reconsidered(chapter, items, new Map(other), locale);
  const nameOf = ({ hypothesis: { kind }, n }: Reconsidered) => (kind === "question" ? d.question(n) : d.hypothesis(n));
  const changed = all.filter((x) => x.before.kind !== x.now.kind);
  const written = all.filter((x) => x.hypothesis.comment.trim() !== "");
  if (all.length === 0) return null;
  const onlyRules = done.every((r) => !r.before || sameAnswer(r.before, r.after) || onlyNewerRules(r.before, r.after));
  return (
    <>
      {changed.map((x) => (
        <p key={x.hypothesis.id}>
          <strong>{t.changed(nameOf(x))}</strong> {t.now(d.decision(x.now))} {t.before(d.decision(x.before))}
        </p>
      ))}
      {changed.length > 0 ? <p>{onlyRules ? t.sayRules : t.say}</p> : isAll && all.some((x) => x.now.kind !== "question") && <p>{t.same}</p>}
      {written.length > 0 && <p>{(onlyRules ? t.wordsRules : t.words)(written.map(nameOf).join(locale === "ar" ? "، " : ", "))}</p>}
    </>
  );
};

/** What is left to settle once the file is known: other column names, and where the results go. */
const Settle: React.FC<{ steps: Step[]; file: Reopened; repeat: Repeat; calledNow: Renames }> = ({ steps, file, repeat, calledNow }) => {
  const { locale } = useI18n();
  const t = repeatText[locale];
  const { summary, source } = file;
  const called = calledIn(summary);
  const { gone, free, suggested } = useMemo(() => questionsFor(steps, file), [steps, file]);
  // What the person said on "My data" about these columns is not asked again.
  const isKnown = (name: string) => free.includes(calledNow[name]);
  const [renames, setRenames] = useState<Renames>(() => ({ ...suggested, ...Object.fromEntries(gone.filter(isKnown).map((n) => [n, calledNow[n]])) }));
  const [agreed, setAgreed] = useState(gone.length > 0 && gone.every(isKnown));
  const own = steps.every((s) => isOwnFile(s, file));
  const [inPlace, setInPlace] = useState(own);
  const [chosenAsNow, setAsNow] = useState<boolean | null>(null);
  /** What was decided in another way since. Words that were mended count either way. */
  const changed = useMemo(() => {
    const all = own ? steps.flatMap((s) => {
      const now = repeat.todayOf(s.made);
      return now ? changedSince({ ...s.made, work: calledAs(s.made.work, renames) }, now, s.result.notes).filter((c) => c.what !== "words") : [];
    }) : [];
    return all.filter((c, i) => all.findIndex((x) => x.what === c.what && x.name === c.name) === i);
  }, [own, steps, repeat, renames]);
  const matched = Object.fromEntries(Object.entries(renames).filter(([, to]) => to));
  // The file was opened before anybody said that a column was renamed, so an axis of today can stand without it.
  const without = own ? [...new Set(steps.flatMap((s) => axesWithout(s.made, repeat.todayOf(s.made), Object.keys(matched))))] : [];
  const asNow = chosenAsNow ?? without.length === 0;
  const possible = steps.filter((s) => columnsOf(s.made).every((n) => !gone.includes(n) || matched[n]));
  // New entries get a title of their own, which has to tell two ways of one analysis apart. The file they come from is said anyway.
  const apart = namesApart(possible.map((s) => ({ ...s, title: null, result: { ...s.result, dataName: undefined, fileName: "" } })), locale);
  const lost = steps.filter((s) => !possible.includes(s));
  const needsYes = Object.keys(matched).length > 0;
  return (
    <>
      <div className="row-wrap">
        <strong>
          {t.facts(isolated(summary.fileName, locale), summary.rows, fileColumnNames(summary).length)}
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
          <NameMatches
            gone={gone}
            free={free}
            names={renames}
            called={called}
            onChange={(names) => {
              setAgreed(false);
              setRenames(names);
            }}
          />
          {lost.length > 0 && <p className="callout callout-warn">{t.leftOut(lost.map((s) => titleOf(s, locale)).join("، "))}</p>}
          {needsYes && (
            <label className="da-check">
              <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
              <span>{t.agree}</span>
            </label>
          )}
        </div>
      )}
      {changed.length > 0 && (
        <fieldset className="da-field">
          <legend>{t.decisions}</legend>
          <p className="sheet-meta">
            {t.differs} {sayChanged(changed, locale, called)}. {t.mendsStay}
          </p>
          {without.length > 0 && <p className="callout callout-warn">{fileNowText[locale].otherNames.without(shortList(without.map((n) => quoted(n, locale)), locale))}</p>}
          {[true, false].map((v) => (
            <label key={String(v)} className="da-check">
              <input type="radio" name="repeat-decisions" checked={asNow === v} onChange={() => setAsNow(v)} />
              <span>{v ? t.asNow : t.asThen}</span>
            </label>
          ))}
        </fieldset>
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
          onClick={() => repeat.start({ steps: possible.map((step) => ({ step, title: titleOf({ ...step, apart: apart.get(step.id) }, locale) })), renames: matched, inPlace, asNow: own && asNow })}
        >
          <Play size={16} aria-hidden="true" />
          {repeat.asked ? t.startAgain(possible.length) : t.start(possible.length)}
        </button>
      </div>
    </>
  );
};
