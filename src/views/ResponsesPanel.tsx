import React, { useCallback, useEffect, useRef, useState } from "react";
import { ChartColumn, FilePlus2 } from "lucide-react";
import { api, pickResponsesDialog, pickSaveFileDialog } from "../api/client";
import { BarsFigure } from "../components/BarsFigure";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { Mixed, NameOption } from "../components/Mixed";
import { useI18n } from "../i18n";
import { clockText, explainResponsesError, responsesText } from "../i18n/responses";
import type { Added, Addition, Following, Progress } from "../types/responses";
import { CoveragePanel } from "./CoveragePanel";
import { mainNumber } from "./planning";
import { additionTo, daysLeft, fileOf, formName, lastDays, localDay, paceOf, personOf, personValue, readFollowings, readTarget, withLog } from "./responses";
import { newId } from "./scales";
import type { Planning } from "./usePlanning";
import "../styles/papers.css";
import { isolated } from "../i18n/direction";

const DAYS_SHOWN = 14;

/** The responses of a questionnaire that is open: one file of all of them, and how many are still needed. */
export const ResponsesPanel: React.FC<{ planning: Planning; onAnalyse: (path: string) => void }> = ({ planning, onAnalyse }) => {
  const { locale } = useI18n();
  const quote = (text: string) => isolated(text, locale);
  const t = responsesText[locale];
  /** null until the saved list was read, so that an empty one never replaces it. */
  const [all, setAll] = useState<Following[] | null>(null);
  const [current, setCurrent] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ id: string; now: Progress } | null>(null);
  /** The file could not be read, for one questionnaire. */
  const [lost, setLost] = useState<{ id: string; error: unknown } | null>(null);
  const [look, setLook] = useState<{ how: Addition; added: Added } | null>(null);
  const [busy, setBusy] = useState<"look" | "add" | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [done, setDone] = useState<number | null>(null);
  const [forgetting, setForgetting] = useState(false);
  const round = useRef(0);

  useEffect(() => {
    api.loadPlan("responses").then((raw) => {
      const saved = readFollowings(raw);
      latest.current = saved;
      setAll(saved);
      setCurrent(saved.at(-1)?.id ?? null);
    }, setError);
  }, []);

  const now = all?.find((f) => f.id === current) ?? null;
  // Writes follow one another, so an older list can never land after a newer one.
  const writes = useRef<Promise<unknown>>(Promise.resolve());
  /** The list as it is now, also for what finishes later than it began. */
  const latest = useRef<Following[]>([]);
  const keep = (next: Following[]) => {
    latest.current = next;
    setAll(next);
    writes.current = writes.current.then(() => api.savePlan("responses", { v: 1, all: next })).catch(setError);
  };
  const change = (patch: Partial<Following>) => {
    if (now) keep(latest.current.map((f) => (f.id === now.id ? { ...f, ...patch } : f)));
  };

  const { id, path, group, sha256 } = now ?? { id: null, path: "", group: "", sha256: "" };
  const refresh = useCallback(() => {
    if (id === null) return;
    let still = true;
    api.responsesProgress(path, group || null).then(
      (found) => {
        if (!still) return;
        setProgress({ id, now: found });
        setLost(null);
      },
      (e) => still && setLost({ id, error: e }),
    );
    return () => {
      still = false;
    };
    // `sha256`: the file was just written.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, path, group, sha256]);
  useEffect(refresh, [refresh]);

  const reset = () => {
    round.current += 1;
    setLook(null);
    setBusy(null);
    setError(null);
    setDone(null);
  };
  /** Reads an export and says what adding it would do. Writes nothing. */
  const see = async (how: Addition, following?: Following | null) => {
    const mine = ++round.current;
    setBusy("look");
    setError(null);
    setDone(null);
    try {
      const added = await api.previewResponses(how);
      if (mine !== round.current) return;
      // Corrections made by hand in the file are not lost without a word.
      const byHand = following && added.look.base !== following.sha256;
      setLook({ how: byHand ? { ...how, edited: "old" } : how, added });
    } catch (e) {
      if (mine !== round.current) return;
      // The column that named each person is gone from the file, so the choice is made again.
      if (how.person.type === "column" && String(e).includes("responses_no_column")) return void see({ ...how, person: { type: "auto" } }, following);
      setError(e);
    } finally {
      if (mine === round.current) setBusy(null);
    }
  };
  const pick = async (to: Following | null) => {
    const file = await pickResponsesDialog(t.pickFile);
    if (!file) return;
    reset();
    await see(additionTo(to, file), to);
  };
  const add = async () => {
    if (!look) return;
    const { how } = look;
    const name = formName(how.file);
    const place = how.start ? await pickSaveFileDialog(t.look.saveTitle, `${t.look.fileName(name)}.xlsx`, "xlsx", "Excel") : how.path;
    if (!place) return;
    setBusy("add");
    setError(null);
    try {
      const { added, sha256 } = await api.addResponses({ ...how, path: place }, look.added.look);
      const entry = { at: new Date().toISOString(), fileName: added.fileName, before: added.before, after: added.after };
      const kept = { person: how.person, keep: how.keep, sha256 };
      if (how.start) {
        const fresh: Following = { id: newId(), name, path: place, target: "", group: "", groupTarget: "", log: [], ...kept };
        // A new file over an old one ends the following of the old one.
        keep([...latest.current.filter((f) => f.path !== place), withLog(fresh, entry)]);
        setCurrent(fresh.id);
      } else {
        keep(latest.current.map((f) => (f.path === place ? withLog({ ...f, ...kept }, entry) : f)));
      }
      setLook(null);
      setDone(added.after);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(null);
    }
  };
  const locate = async () => {
    const found = await pickResponsesDialog(t.locate);
    if (found) change({ path: found });
  };

  const shown = progress && progress.id === id ? progress.now : null;
  const missing = lost && lost.id === id ? lost.error : null;
  const problem = error !== null && (
    <p className="callout callout-err" role="alert">
      {explainResponsesError(error, locale)}
    </p>
  );
  const canPick = api.isTauri();

  return (
    <div className="stack stack-page">
      <section className="sheet stack">
        <p>{t.hint}</p>
        <p className="sheet-meta">{t.how}</p>
        {!canPick && <p className="callout">{t.desktopOnly}</p>}
        <div className="row-wrap">
          {all && all.length > 1 && (
            <label className="row-wrap sheet-meta">
              {t.which}
              <select
                className="select"
                value={current ?? ""}
                disabled={busy === "add"}
                onChange={(e) => {
                  reset();
                  setCurrent(e.target.value);
                }}
              >
                {all.map((f) => (
                  <NameOption key={f.id} value={f.id}>{f.name}</NameOption>
                ))}
              </select>
            </label>
          )}
          {all && canPick && (
            <button type="button" className={all.length === 0 ? "btn btn-primary" : "btn"} disabled={busy !== null} onClick={() => pick(null)}>
              <FilePlus2 size={15} aria-hidden="true" />
              {all.length === 0 ? t.begin : t.another}
            </button>
          )}
        </div>
      </section>

      {!look && problem}
      {busy === "look" && !look && <p role="status">{t.reading}</p>}
      {look && <Look look={look} name={look.how.start ? null : (now?.name ?? null)} written={now?.sha256 ?? ""} busy={busy} problem={problem} onChange={see} onEdited={(edited) => setLook({ ...look, how: { ...look.how, edited } })} onAdd={add} onCancel={reset} />}
      {done !== null && (
        <p className="callout callout-ok" role="status">
          {t.look.done(done)}
        </p>
      )}

      {now && !(look && look.how.start) && (
        <section className="sheet stack" aria-label={t.progress}>
          <h2 className="sheet-title">
            {t.progress} <Mixed className="sheet-meta">{now.name}</Mixed>
          </h2>
          {missing !== null && (
            <div className="callout callout-err" role="alert">
              <div className="stack">
                <span>{explainResponsesError(missing, locale)}</span>
                {canPick && (
                  <div>
                    <button type="button" className="btn btn-sm" onClick={locate}>
                      {t.locate}
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
          {shown && missing === null && <Reached key={now.id} following={now} progress={shown} calculated={mainNumber(planning.sampled?.result ?? null)} onChange={change} />}
          <div className="row-wrap">
            {canPick && (
              <button type="button" className="btn btn-primary" disabled={busy !== null || missing !== null} onClick={() => pick(now)}>
                <FilePlus2 size={15} aria-hidden="true" />
                {t.add}
              </button>
            )}
            <button type="button" className="btn" disabled={busy !== null || missing !== null} onClick={() => onAnalyse(now.path)}>
              <ChartColumn size={15} aria-hidden="true" />
              {t.analyse}
            </button>
            <button type="button" className="btn" disabled={busy !== null} onClick={() => setForgetting(true)}>
              {t.forget}
            </button>
          </div>
          <p className="sheet-meta">{t.repeatHint}</p>
          <p className="sheet-meta">
            {t.fileAt}: <bdi title={now.path}>{fileOf(now.path)}</bdi>
          </p>
          {now.log.length > 0 && (
            <details>
              <summary className="pl-summary">{t.log}</summary>
              <ul className="pp-list">
                {[...now.log].reverse().map((l) => (
                  <li key={l.at}>{t.logLine(new Date(l.at).toLocaleString(locale === "ar" ? "ar-EG-u-nu-latn" : "en-GB", { dateStyle: "medium", timeStyle: "short" }), quote(l.fileName), l.after - l.before, l.after)}</li>
                ))}
              </ul>
            </details>
          )}
        </section>
      )}
      {now && missing === null && shown && !look && <CoveragePanel key={now.id} planning={planning} following={now} sha256={shown.sha256} onChange={(coverage) => change({ coverage })} />}
      <ConfirmDialog
        open={forgetting && now !== null}
        title={t.forget}
        description={now ? t.forgetSure(now.name) : ""}
        confirmLabel={t.forget}
        cancelLabel={t.cancel}
        tone="danger"
        onCancel={() => setForgetting(false)}
        onConfirm={() => {
          setForgetting(false);
          if (!all || !now) return;
          reset();
          const rest = all.filter((f) => f.id !== now.id);
          keep(rest);
          setCurrent(rest.at(-1)?.id ?? null);
        }}
      />
    </div>
  );
};

/** The count against the target, by group and by day. */
const Reached: React.FC<{ following: Following; progress: Progress; calculated: number | null; onChange: (patch: Partial<Following>) => void }> = ({ following: f, progress: p, calculated, onChange }) => {
  const { locale } = useI18n();
  const t = responsesText[locale];
  const target = readTarget(f.target);
  const each = readTarget(f.groupTarget);
  const pace = paceOf(p.days, localDay(new Date(f.log.at(-1)?.at ?? Date.now())));
  const days = lastDays(p.days, DAYS_SHOWN);
  const bad = (text: string, read: number | null) => text.trim() !== "" && read === null;
  const dayName = (text: string) => new Date(`${text}T00:00:00Z`).toLocaleDateString(locale === "ar" ? "ar-EG-u-nu-latn" : "en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  return (
    <>
      <div className="rs-count">
        <p className="rs-number">{target === null ? t.count(p.rows) : t.of(p.rows, target)}</p>
        {target !== null && (
          <>
            <progress className="rs-bar" value={Math.min(p.rows, target)} max={target} aria-label={t.progress} />
            <p>{p.rows >= target ? t.reached : t.left(target - p.rows)}</p>
          </>
        )}
        {pace !== null && pace > 0 && <p className="sheet-meta">{t.pace(pace >= 10 ? String(Math.round(pace)) : String(Math.round(pace * 10) / 10), target === null ? null : daysLeft(p.rows, target, pace))}</p>}
        {pace === 0 && (target === null || p.rows < target) && <p className="sheet-meta">{t.quiet}</p>}
        {p.halfEmpty > 0 && <p className="sheet-meta">{t.halfEmpty(p.halfEmpty)}</p>}
      </div>
      <div className="da-field">
        <label className="field-label" htmlFor="rs-target">
          {t.target}
        </label>
        <div className="row-wrap">
          <input id="rs-target" className="input pl-number" inputMode="numeric" dir="ltr" value={f.target} aria-invalid={bad(f.target, target)} aria-describedby="rs-target-hint" onChange={(e) => onChange({ target: e.target.value })} />
          {calculated !== null && calculated !== target && (
            <button type="button" className="btn btn-sm" onClick={() => onChange({ target: String(calculated) })}>
              {t.takeTarget(calculated)}
            </button>
          )}
        </div>
        <div id="rs-target-hint" className="sheet-meta pl-hint">
          {bad(f.target, target) ? t.badTarget : t.targetHint}
        </div>
      </div>
      {p.groupColumns.length > 0 && (
        <div className="row-wrap sheet-meta">
          <label className="row-wrap">
            {t.group}
            <select className="select rs-select" value={p.groupColumns.includes(f.group) ? f.group : ""} onChange={(e) => onChange({ group: e.target.value })}>
              <option value="">{t.noGroup}</option>
              {p.groupColumns.map((c) => (
                <NameOption key={c} value={c}>{c}</NameOption>
              ))}
            </select>
          </label>
          {p.groups.length > 0 && (
            <label className="row-wrap">
              {t.groupTarget}
              <input className="input pl-number" inputMode="numeric" dir="ltr" value={f.groupTarget} aria-invalid={bad(f.groupTarget, each)} onChange={(e) => onChange({ groupTarget: e.target.value })} />
            </label>
          )}
        </div>
      )}
      {p.groups.length > 0 && (
        <BarsFigure
          bars={{
            caption: f.group,
            max: Math.max(each ?? 0, ...p.groups.map((g) => g.count)),
            bars: p.groups.map((g) => ({
              name: g.text || t.noAnswer,
              value: g.count,
              text: each === null || g.text === "" ? String(g.count) : `${t.of(g.count, each)}${g.count < each ? `${locale === "ar" ? "، " : ", "}${t.groupLeft(each - g.count)}` : ""}`,
            })),
          }}
        />
      )}
      {days.length > 1 && <BarsFigure bars={{ caption: t.byDay, max: Math.max(...days.map((d) => d.count)), bars: days.map((d) => ({ name: dayName(d.text), value: d.count, text: String(d.count) })) }} />}
    </>
  );
};

/** What an export brings, before anything is written. */
const Look: React.FC<{
  look: { how: Addition; added: Added };
  name: string | null;
  /** The file of all responses as the app last wrote it. */
  written: string;
  busy: "look" | "add" | null;
  problem: React.ReactNode;
  onChange: (how: Addition) => void;
  onEdited: (edited: Addition["edited"]) => void;
  onAdd: () => void;
  onCancel: () => void;
}> = ({ look: { how, added: a }, name, written, busy, problem, onChange, onEdited, onAdd, onCancel }) => {
  const { locale } = useI18n();
  const quote = (text: string) => isolated(text, locale);
  const t = responsesText[locale].look;
  const place = useRef<HTMLElement>(null);
  // Newer browsers return a promise here, which must not become the effect's clean-up.
  useEffect(() => {
    place.current?.scrollIntoView?.({ block: "nearest" });
  }, []);
  const comma = locale === "ar" ? "، " : ", ";
  const names = (list: string[]) => list.map(quote).join(comma);
  const fresh = a.after - a.before;
  const waiting = busy !== null;
  const value = personValue(how.person, a.personColumn);
  const lines = [
    a.known > 0 && t.known(a.known),
    a.repeated > 0 && t.repeated(a.repeated),
    a.samePerson > 0 && t.samePerson(a.samePerson, a.personColumn && quote(a.personColumn)),
    a.twins > 0 && t.twins(a.twins),
    a.gone > 0 && t.gone(a.gone, a.goneRows.join(comma) + (a.gone > a.goneRows.length ? "…" : "")),
    a.clockMinutes !== 0 && t.clock(clockText(a.clockMinutes, locale)),
    ...a.columnsRenamed.map((r) => t.renamed(quote(r.from), quote(r.to))),
    a.columnsAdded.length > 0 && t.added(names(a.columnsAdded)),
    a.columnsMissing.length > 0 && t.missing(names(a.columnsMissing)),
  ].filter((l): l is string => typeof l === "string");
  return (
    <section ref={place} className="sheet stack" aria-label={t.title} aria-busy={waiting}>
      <h2 className="sheet-title">
        {t.title} <Mixed className="sheet-meta">{a.fileName}</Mixed>
      </h2>
      {name !== null && <Mixed className="sheet-meta">{name}</Mixed>}
      <p className="rs-number" role="status">
        {how.start && a.after === a.fileRows ? t.first(a.after) : fresh > 0 ? t.fresh(fresh, a.after) : fresh < 0 ? t.fewer(a.before, a.after) : t.nothing}
      </p>
      {lines.length > 0 && (
        <ul className="pp-list">
          {lines.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      )}
      {a.columnsAdded.length > 0 && a.columnsMissing.length > 0 && <p className="callout callout-warn">{t.split}</p>}
      {a.timeColumn === null && <p className="callout callout-warn">{t.noTime}</p>}
      {!how.start && a.look.base !== written && <p className="callout">{t.touched}</p>}
      {a.edited > 0 && (
        <fieldset className="da-question">
          <legend>{t.edited(a.edited)}</legend>
          <ul className="pp-list sheet-meta">
            {a.editedCells.map((c, i) => (
              <li key={i}>{t.example(c.row, quote(c.column), quote(c.before || t.blank), quote(c.after || t.blank))}</li>
            ))}
          </ul>
          {(["new", "old"] as const).map((e) => (
            <label key={e} className="da-check">
              <input type="radio" name="rs-edited" checked={how.edited === e} disabled={waiting} onChange={() => onEdited(e)} />
              <span>{e === "new" ? t.editedNew : t.editedOld}</span>
            </label>
          ))}
        </fieldset>
      )}
      <div className="row-wrap sheet-meta">
        <label className="row-wrap">
          {t.person}
          <select className="select rs-select" value={value} disabled={waiting} onChange={(e) => onChange({ ...how, person: personOf(e.target.value) })}>
            {a.personColumns.map((c) => (
              <NameOption key={c} value={`c:${c}`}>{t.byColumn(c)}</NameOption>
            ))}
            <option value="answers">{t.byAnswers}</option>
            <option value="nobody">{t.nobody}</option>
          </select>
        </label>
        {value !== "nobody" && a.timeColumn !== null && (
          <label className="row-wrap">
            {t.keep}
            <select className="select" value={how.keep} disabled={waiting} onChange={(e) => onChange({ ...how, keep: e.target.value === "last" ? "last" : "first" })}>
              <option value="first">{t.keepFirst}</option>
              <option value="last">{t.keepLast}</option>
            </select>
          </label>
        )}
        {a.sheets.length > 1 && (
          <label className="row-wrap">
            {t.sheet}
            <select className="select" value={a.sheet ?? ""} disabled={waiting} onChange={(e) => onChange({ ...how, sheet: e.target.value })}>
              {a.sheets.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
        )}
      </div>
      {problem}
      <div className="row-wrap">
        <button type="button" className="btn btn-primary" disabled={waiting} onClick={onAdd}>
          {busy === "add" ? t.adding : how.start ? t.save : t.add}
        </button>
        <button type="button" className="btn" disabled={busy === "add"} onClick={onCancel}>
          {responsesText[locale].cancel}
        </button>
      </div>
    </section>
  );
};
