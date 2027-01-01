import React, { useEffect, useMemo, useRef, useState } from "react";
import { Plus, Waypoints } from "lucide-react";
import { Mixed, NameOption } from "../components/Mixed";
import { useI18n } from "../i18n";
import { explainError } from "../i18n/dataAnalysis";
import { oldFileText } from "../i18n/oldFile";
import { questionnaireText } from "../i18n/questionnaire";
import { sheetDesignText } from "../i18n/sheetDesign";
import { studyDesignText } from "../i18n/studyDesign";
import { sheetSays, type SheetSays } from "./sheetDesign";
import { withMend } from "./mends";
import { designOfJoined } from "./studyDesign";
import { DesignQuestion } from "../components/DesignQuestion";
import { NameAnswers } from "../components/NameAnswers";
import { OrderAnswers } from "../components/OrderAnswers";
import { Reaches } from "../components/Reaches";
import { RulePreview } from "../components/RulePreview";
import type { Axis, DataAnalysisResult, DataColumn, DatasetSummary, Preparation } from "../types/dataAnalysis";
import { besideName, fileColumns, isTotal } from "./analysisChoices";
import { askDirections, directionsOf, sortSuggested, type TurnedAxis } from "./axisDirections";
import {
  answerRules, axisScores, blankCoding, guessRange, isAxisName, itemColumns, limitCoding, neededAnswers, nextAxisKey, otherTextColumns, questionName, suggestAxes, suggestCodings, widestRange, withAxis, type CodingDraft,
} from "./questionnaire";
import { OpenAnswersPanel } from "./OpenAnswersPanel";
import { ScoresInFile } from "./ScoresInFile";
import { KeepAsScale, UseScale } from "./UseScale";
import type { Planning } from "./usePlanning";
import type { useDataAnalysis } from "./useDataAnalysis";
import { isolated } from "../i18n/direction";

type Session = ReturnType<typeof useDataAnalysis>;
/** Applies a change to the preparation; resolves to the problem, or null. */
type Apply = (change: Partial<Preparation>) => Promise<unknown>;

const ErrorText: React.FC<{ error: unknown }> = ({ error }) => {
  const { locale } = useI18n();
  return error === null ? null : (
    <p className="callout callout-err" role="alert">
      {explainError(error, locale)}
    </p>
  );
};

const CodingForm: React.FC<{ data: DatasetSummary; draft: CodingDraft; busy: boolean; onApprove: (c: Preparation["codings"][number]) => Promise<unknown>; onCancel?: () => void }> = ({
  data, draft, busy, onApprove, onCancel,
}) => {
  const { locale } = useI18n();
  const t = questionnaireText[locale].coding;
  const [columns, setColumns] = useState(draft.columns);
  const [values, setValues] = useState(() => new Map(draft.answers.map((a) => [a.text, a.value])));
  const [error, setError] = useState<unknown>(null);
  const answers = limitCoding(data, draft, columns);
  const nameOf = (key: string) => data.columns.find((c) => c.key === key)?.name ?? key;
  const narrow = draft.narrow.filter((k) => columns.includes(k));
  const range = Array.from({ length: 11 }, (_, i) => i);
  const options = [...new Set([...range, ...[...values.values()].filter((v): v is number => typeof v === "number")])].sort((a, b) => a - b);

  return (
    <div className="qn-card stack">
      <div>
        <h3>{t.suggestion(columns.length)}</h3>
        <p className="sheet-meta">{t.hint}</p>
      </div>
      <details className="qn-columns">
        <summary>
          {t.columns}: <Mixed>{columns.slice(0, 3).map(nameOf).join(locale === "ar" ? "، " : ", ")}</Mixed>
          {columns.length > 3 && "..."}
        </summary>
        <div className="da-columns">
          {draft.columns.map((k) => (
            <label key={k} className="da-check">
              <input type="checkbox" checked={columns.includes(k)} onChange={() => setColumns(columns.includes(k) ? columns.filter((x) => x !== k) : draft.columns.filter((x) => x === k || columns.includes(x)))} />
              <Mixed>{nameOf(k)}</Mixed>
            </label>
          ))}
        </div>
      </details>
      {narrow.length > 0 && <p className="callout callout-warn">{t.narrow(narrow.map(nameOf).join(locale === "ar" ? "، " : ", "))}</p>}
      <table className="data-table qn-answers">
        <thead>
          <tr>
            <th>{t.answer}</th>
            <th>{t.count}</th>
            <th>{t.number}</th>
          </tr>
        </thead>
        <tbody>
          {answers.map((a) => {
            const value = values.get(a.text);
            return (
              <tr key={a.text}>
                <td>
                  <Mixed>{a.text}</Mixed>
                </td>
                <td className="tabular">{a.count}</td>
                <td>
                  <select
                    className="select"
                    aria-label={`${t.number}: ${a.text}`}
                    value={value === undefined ? "" : value === null ? "none" : String(value)}
                    onChange={(e) => {
                      const v = e.target.value;
                      setValues(new Map(values).set(a.text, v === "" ? undefined : v === "none" ? null : Number(v)));
                    }}
                  >
                    <option value="">{t.undecided}</option>
                    {options.map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                    <option value="none">{t.noAnswer}</option>
                  </select>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="sheet-meta">{t.unused}</p>
      <ErrorText error={error} />
      <div className="row-wrap">
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy || columns.length === 0 || answers.some((a) => values.get(a.text) === undefined)}
          onClick={async () => setError(await onApprove({ columns, answers: answers.map((a) => ({ text: a.text, value: values.get(a.text) ?? null })) }))}
        >
          {t.approve}
        </button>
        {onCancel && (
          <button type="button" className="btn" disabled={busy} onClick={onCancel}>
            {t.cancel}
          </button>
        )}
      </div>
    </div>
  );
};

const AxisForm: React.FC<{ data: DatasetSummary; start: Axis; total: boolean; busy: boolean; /** The preparation with a saved axis changed; null for a new one, on which nothing rests. */ changed: ((axis: Axis) => Preparation) | null; /** The preparation with this axis, new or not. */ next: (axis: Axis) => Preparation; onSave: (axis: Axis) => Promise<unknown>; onCancel: () => void }> = ({
  data, start, total, busy, changed, next, onSave, onCancel,
}) => {
  const { locale } = useI18n();
  const t = { ...questionnaireText[locale].axis, ...(total ? questionnaireText[locale].total : {}) };
  const old = oldFileText[locale];
  const eligible = total ? axisScores(data) : itemColumns(data);
  /** What tells an item from others: its question or short name, and whether it only repeats another one. */
  const aboutOf = (c: DataColumn) => {
    const copy = data.found?.copies.find((x) => x.column === c.key);
    const of = copy && data.columns.find((x) => x.key === copy.of)?.name;
    return [besideName(c), of && (copy.turned ? old.turnedCopyOf : old.copyOf)(isolated(of, locale))].filter(Boolean).join(". ");
  };
  const [axis, setAxis] = useState(start);
  // The range follows the chosen items until the person writes one.
  const [rangeWritten, setRangeWritten] = useState(start.items.length > 0);
  const [ends, setEnds] = useState([String(start.min), String(start.max)]);
  const [error, setError] = useState<unknown>(null);
  // What R says about the chosen items. `null`: nobody looked yet. "unknown": the answers cannot tell.
  const [ways, setWays] = useState<DataAnalysisResult | "looking" | "unknown" | null>(null);
  /** The person wants to save, and some items do not go the way that the axis says. */
  const [asking, setAsking] = useState(false);
  const itemsNow = useRef(axis.items);
  itemsNow.current = axis.items;

  const toggle = (key: string) => {
    const items = axis.items.includes(key) ? axis.items.filter((k) => k !== key) : eligible.map((c) => c.key).filter((k) => k === key || axis.items.includes(k));
    setAxis({ ...axis, items, reversed: axis.reversed.filter((k) => items.includes(k)) });
    setWays(null);
    setAsking(false);
    if (!rangeWritten && !total) setEnds(guessRange(eligible.filter((c) => items.includes(c.key)), itemColumns(data)).map(String));
  };
  const turn = (key: string) =>
    setAxis({ ...axis, reversed: axis.reversed.includes(key) ? axis.reversed.filter((k) => k !== key) : [...axis.reversed, key] });
  const write = (at: number, text: string) => {
    setRangeWritten(true);
    setEnds(ends.map((e, i) => (i === at ? text : e)));
  };

  const [min, max] = ends.map((e) => (/^-?\d+$/.test(e.trim()) ? Number(e) : null));
  /** The highest answer that anybody gave to the chosen items. */
  const highest = Math.max(...eligible.filter((c) => !total && axis.items.includes(c.key)).flatMap((c) => c.answers.map((a) => a.value)));
  /** Where a usual scale would end that goes up to it. */
  const widest = widestRange(eligible.filter((c) => !total && axis.items.includes(c.key)))[1];
  const ready = axis.name.trim() !== "" && axis.items.length > 1 && min !== null && max !== null;

  /** The answers as people gave them: an item that goes against the others may be worded in reverse. */
  const look = async (): Promise<DataAnalysisResult | null> => {
    const asked = itemsNow.current;
    setWays("looking");
    try {
      const result = await askDirections(data, asked);
      // The person may have changed the items meanwhile.
      if (itemsNow.current === asked) setWays(result ?? "unknown");
      return result;
    } catch (e) {
      setWays(null);
      throw e;
    }
  };
  const seen = ways !== null && typeof ways === "object" ? ways : null;
  const found = seen && directionsOf(seen, axis);
  const isWrong = (d: ReturnType<typeof directionsOf> | null) => d !== null && d.against.length + d.doubled.length > 0;
  const namesOf = (keys: string[]) => keys.map((k) => isolated(questionName(data, data.columns.find((c) => c.key === k)!), locale)).join(locale === "ar" ? "، " : ", ");

  const saveAs = async (reversed: string[]) => {
    if (min !== null && max !== null) setError(await onSave({ ...axis, reversed, name: axis.name.trim(), min, max }));
  };
  /** A reversed item that nobody marked makes every score wrong, and nothing in a result shows it. So the app looks before it saves. */
  const save = async () => {
    setError(null);
    // Without R, or with too few answers, there is nothing to look at, and the axis is saved all the same.
    const result = total ? null : (seen ?? (await look().catch(() => null)));
    if (result && isWrong(directionsOf(result, axis))) return setAsking(true);
    await saveAs(axis.reversed);
  };

  return (
    <div className="qn-card stack">
      <div className="da-field">
        <label className="field-label" htmlFor="qn-name">
          {t.name}
        </label>
        <input id="qn-name" className="input" value={axis.name} maxLength={120} placeholder={t.namePlace} onChange={(e) => setAxis({ ...axis, name: e.target.value })} />
      </div>
      <fieldset className="da-field">
        <legend className="field-label">{t.items}</legend>
        <p className="sheet-meta">
          {t.selected(axis.items.length)}. {total ? t.hint : t.reversedHint}
        </p>
        <div className="qn-items">
          {eligible.map((c) => {
            const chosen = axis.items.includes(c.key);
            const name = questionName(data, c);
            return (
              <div key={c.key} className="qn-item">
                <label className="da-check">
                  <input type="checkbox" checked={chosen} onChange={() => toggle(c.key)} />
                  <span>
                    <Mixed>{name}</Mixed>
                    {" "}
                    <Mixed className="sheet-meta">{aboutOf(c)}</Mixed>
                  </span>
                </label>
                {chosen && !total && (
                  <label className="da-check qn-reversed">
                    <input type="checkbox" aria-label={`${t.reversed}: ${name}`} checked={axis.reversed.includes(c.key)} onChange={() => turn(c.key)} />
                    <span>{t.reversed}</span>
                  </label>
                )}
              </div>
            );
          })}
        </div>
      </fieldset>
      {!total && (
        <>
          <div className="row-wrap">
            <button type="button" className="btn btn-sm" disabled={busy || ways === "looking" || axis.items.length < 3} onClick={() => look().catch(setError)}>
              {ways === "looking" ? t.directionRunning : t.direction}
            </button>
            <span role="status">
              {!asking && found && (isWrong(found) ? [found.against.length > 0 && t.directionFound(namesOf(found.against)), found.doubled.length > 0 && t.directionDoubled(namesOf(found.doubled))].filter(Boolean).join(" ") : t.directionNone)}
              {ways === "unknown" && t.directionUnknown}
            </span>
          </div>
          <fieldset className="da-field">
            <legend className="field-label">{t.range}</legend>
            <div className="row-wrap">
              {[t.from, t.to].map((label, i) => (
                <label key={label} className="row-wrap sheet-meta">
                  {label}
                  <input className="input qn-number" inputMode="numeric" dir="ltr" value={ends[i]} onChange={(e) => write(i, e.target.value)} />
                </label>
              ))}
            </div>
            <p className="sheet-meta">
              {t.rangeHint} {max !== null && Number.isFinite(highest) && highest < max && t.unseen(highest, max)}
              {max !== null && highest === max && widest > max && t.nobodyAbove(max, widest)}
            </p>
          </fieldset>
        </>
      )}
      <label className="row-wrap sheet-meta">
        {t.enough}
        <select className="select" value={String(axis.minAnswered)} onChange={(e) => setAxis({ ...axis, minAnswered: Number(e.target.value) })}>
          {answerRules(axis.items.length, start.minAnswered, axis.minAnswered).map((s) => {
            const [needed, of] = [neededAnswers(s, axis.items.length), axis.items.length];
            const said = t.shares[String(s)];
            return (
              <option key={s} value={String(s)}>
                {said ? (of > 1 && s < 1 ? `${said} ${t.needs(needed, of)}` : said) : t.atLeast(needed, of)}
              </option>
            );
          })}
        </select>
      </label>
      {axis.items.length > 1 && <RulePreview data={data} axis={{ ...axis, name: axis.name.trim() || "?", ...(min !== null && max !== null && { min, max }) }} next={next} />}
      {changed && ready && <Reaches next={changed({ ...axis, name: axis.name.trim(), min, max })} />}
      <ErrorText error={error} />
      {asking && found && isWrong(found) ? (
        <div className="callout callout-warn stack" role="alert">
          {found.against.length > 0 && <p>{t.askAgainst(namesOf(found.against))}</p>}
          {found.doubled.length > 0 && <p>{t.directionDoubled(namesOf(found.doubled))}</p>}
          <div className="row-wrap">
            <button type="button" className="btn" disabled={busy} onClick={() => saveAs(found.reversed)}>
              {found.doubled.length === 0 ? t.turnAndSave : found.against.length === 0 ? t.keepAndSave : t.bothAndSave}
            </button>
            <button type="button" className="btn" disabled={busy} onClick={() => saveAs(axis.reversed)}>
              {t.saveAsIs}
            </button>
            <button type="button" className="btn" disabled={busy} onClick={() => setAsking(false)}>
              {t.backToItems}
            </button>
          </div>
        </div>
      ) : (
        <div className="row-wrap">
          <button type="button" className="btn btn-primary" disabled={busy || !ready || ways === "looking"} onClick={save} aria-describedby={ready ? undefined : "qn-still"}>
            {ways === "looking" ? t.directionRunning : t.save}
          </button>
          <button type="button" className="btn" disabled={busy} onClick={onCancel}>
            {t.cancel}
          </button>
          {!ready && (
            <p id="qn-still" className="sheet-meta">
              {axis.items.length < 2 ? t.needItems : axis.name.trim() === "" ? t.needName : t.needRange}
            </p>
          )}
        </div>
      )}
    </div>
  );
};

/** One row for each unit that two people answered about. It begins with what the person said about the rows. */
const JoinSection: React.FC<{ data: DatasetSummary; design: Preparation["design"]; busy: boolean; apply: Apply; says: SheetSays | null }> = ({ data, design, busy, apply, says }) => {
  const { locale } = useI18n();
  const t = questionnaireText[locale].joined;
  const file = fileColumns(data);
  const together = design && (design.rows === "pairs" || design.rows === "times") ? design : null;
  const answersOf = (role: string) => file.find((c) => c.key === role)?.answers.map((a) => a.text) ?? [];
  const bothOf = (role: string) => (answersOf(role).length === 2 ? answersOf(role) : ["", ""]);
  // The sheet for the answers names the two people of its own pairs, and which of them comes first.
  const told = together?.unit && says?.offers.some((o) => o.rows === "pairs" && o.unit === together.unit) ? says.role : null;
  const first = { unit: together?.unit ?? "", role: told?.key ?? ((together?.unit && data.designSign?.unit === together.unit && data.designSign.role) || "") };
  const [keys, setKeys] = useState(first);
  const [people, setPeople] = useState<string[]>(told?.people ?? bothOf(first.role));
  const [error, setError] = useState<unknown>(null);
  const roles = answersOf(keys.role);
  const pick = (label: string, value: string, options: [string, string][], onChange: (v: string) => void) => (
    <label className="row-wrap sheet-meta">
      {label}
      <select className="select" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{t.choose}</option>
        {options.map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
  const names = (columns: DatasetSummary["columns"]): [string, string][] => columns.map((c) => [c.key, c.name]);

  return (
    <details id="qn-join" className="sheet qn-join" aria-label={t.title} open={Boolean(together?.unit)}>
      <summary className="sheet-title">{t.title}</summary>
      <div className="stack">
        <p className="sheet-meta">{t.hint}</p>
        {pick(t.unit, keys.unit, names(file.filter((c) => c.distinct > 1 && c.key !== keys.role)), (unit) => setKeys({ ...keys, unit }))}
        {pick(t.role, keys.role, names(file.filter((c) => c.distinct > 1 && c.distinct <= 10 && c.answers.length > 0 && c.key !== keys.unit)), (role) => {
          setKeys({ ...keys, role });
          setPeople(bothOf(role));
        })}
        {roles.length > 0 &&
          [t.first, t.second].map((label, i) => (
            <React.Fragment key={label}>
              {/* Choosing the other person's role swaps the two. */}
              {pick(label, people[i], roles.map((r) => [r, r]), (v) => setPeople(people.map((p, n) => (n === i ? v : v !== "" && p === v ? people[i] : p))))}
            </React.Fragment>
          ))}
        {told && keys.unit === first.unit && keys.role === told.key && people.every((p, i) => p === told.people[i]) && <p className="sheet-meta">{sheetDesignText[locale].join(...told.people)}</p>}
        <p className="sheet-meta">{t.gives}</p>
        <ErrorText error={error} />
        <div>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || !keys.unit || !keys.role || people.includes("")}
            onClick={async () => setError(await apply({ joined: { ...keys, first: people[0], second: people[1] }, design: designOfJoined(design, keys.unit) }))}
          >
            {t.apply}
          </button>
        </div>
      </div>
    </details>
  );
};

/** An axis that waits for one answer, with the answers of its items as R saw them. */
type Seen = TurnedAxis & { seen: string };
const answersOf = (data: DatasetSummary, { items }: Axis) => JSON.stringify(data.columns.filter((c) => items.includes(c.key)).map(({ key, origin, valid, answers }) => [key, origin, valid, answers]));

/** The axes that the column names show: all at once, or one by one. What was done is said here also when none is left. */
const SuggestedAxes: React.FC<{ data: DatasetSummary; axes: Axis[]; busy: boolean; onMake: (axes: Axis[]) => Promise<unknown>; onReview: (axis: Axis) => void }> = ({ data, axes, busy, onMake, onReview }) => {
  const { locale } = useI18n();
  const t = questionnaireText[locale].axis;
  const [looked, setLooked] = useState<number | null>(null);
  /** How many were made, and the names of those that wait for the person. "changed": the data changed before anything was made. */
  const [done, setDone] = useState<{ made: number; turned: Seen[]; open: string[] } | "changed" | null>(null);
  const [error, setError] = useState<unknown>(null);
  // Looking takes some seconds. What it finds is about these columns, so it is dropped when they are gone.
  const now = useRef<string | null>(data.token);
  useEffect(() => {
    now.current = data.token;
    return () => {
      now.current = null;
    };
  }, [data.token]);
  const goOn = () => {
    if (document.activeElement === null || document.activeElement === document.body) document.getElementById("qn-axes")?.focus({ preventScroll: true });
  };
  const makeAll = async () => {
    const { token } = data;
    // Those that wait for an answer were looked at, and keep their question.
    const before = { made: 0, turned: asked, open: [] };
    setError(null);
    setDone(before);
    setLooked(0);
    const { ready, turned, open } = await sortSuggested(data, others, (n) => now.current === token && setLooked(n));
    setLooked(null);
    if (now.current !== token) return setDone("changed");
    const problem = ready.length > 0 ? await onMake(ready) : null;
    setError(problem);
    setDone(problem === null ? { made: ready.length, turned: [...before.turned, ...turned.map((one) => ({ ...one, seen: answersOf(data, one.axis) }))], open: open.map((a) => a.name) } : before);
    // The button that was pressed may be gone, and the keyboard goes on from here.
    goOn();
  };
  /** One answer about the items that go against the rest makes the axis. */
  const answer = async ({ axis: before, against }: TurnedAxis, isReversed: boolean) => {
    const axis = liveOf(before);
    if (!axis) return;
    setError(null);
    setError(await onMake([isReversed ? { ...axis, reversed: axis.items.filter((k) => against.includes(k)) } : axis]));
    goOn();
  };
  const working = busy || looked !== null;
  const left = done === null || done === "changed" ? [] : axes.filter((a) => done.open.includes(a.name));
  /** The same axis as it is suggested now. */
  const liveOf = ({ name, items, min, max }: Axis) => axes.find((a) => a.name === name && a.items.join() === items.join() && a.min === min && a.max === max);
  // The question is about the answers that R looked at. With other numbers, or other people, it is asked anew.
  const asked = done === null || done === "changed" ? [] : done.turned.filter(({ axis, seen }) => liveOf(axis) !== undefined && seen === answersOf(data, axis));
  const others = axes.filter((a) => !asked.some(({ axis }) => axis.name === a.name));
  const comma = locale === "ar" ? "، " : ", ";
  const said = looked !== null ? t.looking(looked, others.length) : done === "changed" ? t.dataChanged : done ? [done.made > 0 && t.made(done.made), left.length > 0 && t.leftOpen(left.map((a) => isolated(a.name, locale)).join(comma))].filter(Boolean).join(" ") : "";
  return (
    <div className="stack">
      <ErrorText error={error} />
      <p role="status" className={left.length > 0 && looked === null ? "callout callout-info" : "sheet-meta"} hidden={said === "" && axes.length === 0}>
        {said}
      </p>
      {asked.map((one) => {
        const names = one.against.map((k) => isolated(questionName(data, data.columns.find((c) => c.key === k)!), locale)).join(comma);
        return (
          <div key={one.axis.name} className="callout callout-info stack" role="group" aria-label={one.axis.name}>
            <p><strong><Mixed>{t.askReversed(names, isolated(one.axis.name, locale), one.against.length)}</Mixed></strong></p>
            <div className="row-wrap">
              <button type="button" className="btn" disabled={working} onClick={() => answer(one, true)}>{t.reversedYes(one.against.length)}</button>
              <button type="button" className="btn" disabled={working} onClick={() => answer(one, false)}>{t.reversedNo}</button>
              <button type="button" className="btn" disabled={working} onClick={() => onReview(one.axis)}>{t.reversedLook}</button>
            </div>
          </div>
        );
      })}
      {others.length > 0 && <p>{t.suggested}</p>}
      {others.length > 1 && left.length < others.length && (
        <div className="row-wrap">
          <button type="button" className="btn btn-primary" disabled={working} onClick={makeAll}>
            {t.makeAll(others.length)}
          </button>
          <span className="sheet-meta">{t.makeAllHint}</span>
        </div>
      )}
      {others.length > 0 && (
        <div className="row-wrap">
          {others.map((a) => (
            <button key={a.name} type="button" className="btn" disabled={working} onClick={() => onReview(isAxisName(a.name) ? a : { ...a, name: "" })}>
              {t.review(a.name, a.items.length)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

/** Fewer items than this are quicker to put together by hand. */
const SHORT_WAY = 6;

export const PreparePanel: React.FC<{ session: Session; planning: Planning; onMap: () => void; /** A column whose numbers the person wants to name. */ naming?: string }> = ({ session, planning, onMap, naming }) => {
  const { locale } = useI18n();
  const q = questionnaireText[locale];
  const { data, preparation, prepareWith, busy, change, setTab } = session;
  const [byHand, setByHand] = useState<string | null>(null);
  const [editing, setEditing] = useState<Axis | null>(null);
  const [editingTotal, setEditingTotal] = useState(false);
  const [editingNew, setEditingNew] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const suggested = useMemo(() => (data ? suggestCodings(data, preparation) : []), [data, preparation]);
  const axes = useMemo(() => (data ? suggestAxes(data, preparation) : []), [data, preparation]);
  const says = useMemo(() => data && sheetSays(planning.sheet, planning.library, data), [data, planning.sheet, planning.library]);
  if (!data) return null;

  const working = busy !== null;
  const apply = (patch: Partial<Preparation> | ((now: Preparation) => Partial<Preparation>)) => {
    setError(null);
    return prepareWith((now) => ({ ...(typeof patch === "function" ? patch(now) : patch), words: q.words }));
  };
  const list = (parts: string[]) => parts.join(locale === "ar" ? "، " : ", ");
  const collected = (
    <section className="sheet stack" aria-labelledby="qn-design">
      <h2 id="qn-design" className="sheet-title" tabIndex={-1}>{studyDesignText[locale].title}</h2>
      <DesignQuestion
        key={`${data.fileName} ${JSON.stringify(preparation.design)}`}
        data={data}
        preparation={preparation}
        busy={working}
        says={says}
        onSave={(design) => apply({ design })}
        onJoin={() => {
          const step = document.getElementById("qn-join");
          step?.scrollIntoView?.({ block: "start" });
          step?.querySelector("summary")?.focus({ preventScroll: true });
        }}
      />
    </section>
  );
  if (data.joined) {
    const t = q.joined;
    const { unit, units, leftOut, leftOutTotal, otherRows } = data.joined;
    return (
      <div className="stack qn">
        <ErrorText error={error} />
        <section id="qn-join" tabIndex={-1} className="sheet stack" aria-label={t.title}>
          <h2 className="sheet-title">{t.done(units, unit)}</h2>
          {leftOutTotal > 0 && (
            <div>
              <p>{t.leftOut(leftOutTotal)}</p>
              <p className="sheet-meta">
                {list(leftOut.map((u) => t.leftOutUnit(u.unit, u.rows.join(locale === "ar" ? "، " : ", "))))}
                {leftOutTotal > leftOut.length && "..."}
              </p>
            </div>
          )}
          {otherRows > 0 && <p>{t.otherRows(otherRows)}</p>}
          <p className="sheet-meta">{t.locked}</p>
          <div>
            <button type="button" className="btn" disabled={working} onClick={async () => setError(await apply({ joined: null }))}>
              {t.undo}
            </button>
          </div>
        </section>
        {preparation.design && collected}
      </div>
    );
  }
  const others = otherTextColumns(data, preparation, suggested);
  const columnOf = (key: string) => data.columns.find((c) => c.key === key);
  const itemsOf = (key: string) => {
    const origin = columnOf(key)?.origin;
    return origin?.type === "score" ? origin.items : [];
  };
  const analyse = (kind: "item_table" | "reliability", chosen: string[]) => {
    change({ kind, chosen });
    setTab("analyse");
  };
  const isSaved = (axis: Axis) => preparation.axes.some((a) => a.key === axis.key);
  const changed = (axis: Axis): Preparation => ({ ...preparation, axes: withAxis(preparation.axes, axis, false) });
  const saveAxis = async (axis: Axis) => {
    const problem = await apply(({ axes }) => ({ axes: withAxis(axes, axis, editingNew) }));
    if (problem === null) setEditing(null);
    return problem;
  };
  const edit = (axis: Axis, total: boolean) => {
    setEditing(axis);
    setEditingTotal(total);
    setEditingNew(!isSaved(axis));
  };
  const empty = (minAnswered: number): Axis => ({ key: nextAxisKey(preparation.axes), name: "", items: [], reversed: [], min: 1, max: 5, minAnswered });
  /** A questionnaire of which nothing is made yet, and nobody works on a part of it. */
  const shortWay = preparation.axes.length === 0 && !editing && !byHand && itemColumns(data).length + suggested.flatMap((s) => s.columns).length >= SHORT_WAY;
  const codedKeys = (columns: string[]) => columns.map((k) => `C${k.slice(1)}`);

  return (
    <div className="stack qn">
      <ErrorText error={error} />
      {shortWay && (
        <div className="callout callout-info row-wrap">
          <span>{q.shortWay}</span>
          <button type="button" className="btn btn-sm" onClick={onMap}>
            <Waypoints size={15} aria-hidden="true" />
            {q.shortWayGo}
          </button>
        </div>
      )}
      {collected}
      {planning.library && !editing && !byHand && <UseScale key={data.fileName} data={data} preparation={preparation} library={planning.library} busy={working} apply={apply} />}
      <section className="sheet stack" aria-label={q.coding.title}>
        <h2 id="qn-coding" className="sheet-title" tabIndex={-1}>{q.coding.title}</h2>
        {suggested.length === 0 && !byHand && <p className="sheet-meta">{preparation.codings.length > 0 ? q.coding.allDone : q.coding.none}</p>}
        {preparation.codings.length > 0 && (
          <ul className="qn-list">
            {preparation.codings.map((c) => {
              const inUse = preparation.axes.some((a) => a.items.some((k) => codedKeys(c.columns).includes(k)));
              return (
                <li key={c.columns.join()}>
                  <div>
                    <strong>{list(c.answers.map((a) => `${a.text} = ${a.value ?? q.coding.noAnswer}`))}</strong>
                    <p className="sheet-meta">
                      {q.coding.done(c.columns.length)}
                      {inUse && `. ${q.coding.inUse}`}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={working || inUse}
                    onClick={async () => setError(await apply(({ codings }) => ({ codings: codings.filter((x) => x !== c) })))}
                  >
                    {q.coding.undo}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {suggested.map((draft) => (
          <CodingForm key={draft.columns.join()} data={data} draft={draft} busy={working} onApprove={(c) => apply(({ codings }) => ({ codings: [...codings, c] }))} />
        ))}
        {byHand && (
          <CodingForm
            key={byHand}
            data={data}
            draft={blankCoding(data, preparation, byHand)}
            busy={working}
            onApprove={async (c) => {
              const problem = await apply(({ codings }) => ({ codings: [...codings, c] }));
              if (problem === null) setByHand(null);
              return problem;
            }}
            onCancel={() => setByHand(null)}
          />
        )}
        {!byHand && others.length > 0 && (
          <label className="row-wrap sheet-meta">
            {q.coding.other}
            <select className="select" value="" onChange={(e) => setByHand(e.target.value)}>
              <option value="">{q.coding.undecided}</option>
              {others.map((c) => (
                <NameOption key={c.key} value={c.key}>{c.name}</NameOption>
              ))}
            </select>
          </label>
        )}
      </section>

      <section className="sheet stack" aria-label={q.axis.title}>
        <div>
          <h2 id="qn-axes" className="sheet-title" tabIndex={-1}>{q.axis.title}</h2>
          <p className="sheet-meta">{q.axis.hint}</p>
        </div>
        {preparation.axes.length > 0 && (
          <ul className="qn-list">
            {preparation.axes.map((a) => {
              const column = columnOf(a.key);
              const origin = column?.origin?.type === "score" ? column.origin : null;
              const total = isTotal(a);
              const partOf = preparation.axes.filter((x) => x.items.includes(a.key));
              return (
                <li key={a.key}>
                  <div>
                    <strong>
                      <Mixed>{a.name}</Mixed>
                    </strong>
                    <p className="sheet-meta">
                      {total ? q.total.summary(list(a.items.map((k) => columnOf(k)?.name ?? k))) : q.axis.summary(a.items.length, a.min, a.max)}. {origin && (total ? q.total : q.axis).scored(column!.valid, origin.partial, origin.unscored)}
                    </p>
                    {partOf.length > 0 && <p className="sheet-meta">{q.total.inUse(list(partOf.map((x) => `«${x.name}»`)))}</p>}
                    {a.reversed.length > 0 && (
                      <p className="sheet-meta">{q.axis.reversedItems(list(a.reversed.map((k) => questionName(data, columnOf(k)!))))}</p>
                    )}
                  </div>
                  <div className="row-wrap">
                    <button type="button" className="btn btn-sm" disabled={working} onClick={() => analyse("item_table", total ? [...a.items, a.key] : [a.key])}>
                      {total ? q.total.table : q.axis.table}
                    </button>
                    {!total && (
                      <button type="button" className="btn btn-sm" disabled={working} onClick={() => analyse("reliability", itemsOf(a.key))}>
                        {q.axis.reliability}
                      </button>
                    )}
                    <button type="button" className="btn btn-sm" disabled={working} onClick={() => edit(a, total)}>
                      {q.axis.edit}
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={working || partOf.length > 0}
                      onClick={async () => {
                        if (editing?.key === a.key) setEditing(null);
                        setError(await apply(({ axes }) => ({ axes: axes.filter((x) => x !== a) })));
                      }}
                    >
                      {q.axis.remove}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {preparation.axes.length > 0 && !editing && <p className="sheet-meta">{q.axis.used}</p>}
        {!editing && <KeepAsScale data={data} preparation={preparation} planning={planning} />}
        {editing ? (
          <AxisForm key={editing.key + editing.name + editingTotal} data={data} start={editing} total={editingTotal} busy={working} changed={editingNew ? null : changed} next={changed} onSave={saveAxis} onCancel={() => setEditing(null)} />
        ) : itemColumns(data).length < 2 ? (
          <p className="sheet-meta">{q.axis.needNumbers}</p>
        ) : (
          <>
            <ScoresInFile
              data={data}
              preparation={preparation}
              busy={working}
              onAxes={async (all) => setError(await apply({ axes: all }))}
              onLook={edit}
              onMissing={async (more) => setError(await apply(({ missing }) => ({ missing: [...missing, ...more] })))}
              onAnswers={() => setTab("check")}
            />
            <SuggestedAxes key={data.fileName} data={data} axes={axes} busy={working} onMake={(made) => apply((now) => ({ axes: made.reduce((all, a) => withAxis(all, a, true), now.axes) }))} onReview={(a) => edit(a, false)} />
            <div className="row-wrap">
              <button
                type="button"
                className="btn"
                disabled={working}
                onClick={() => edit(empty(0.8), false)}
              >
                <Plus size={15} aria-hidden="true" />
                {q.axis.create}
              </button>
              {axisScores(data).length > 1 && (
                <button type="button" className="btn" disabled={working} onClick={() => edit(empty(1), true)}>
                  <Plus size={15} aria-hidden="true" />
                  {q.total.create}
                </button>
              )}
            </div>
          </>
        )}
      </section>
      <OpenAnswersPanel session={session} />
      <NameAnswers key={`names ${data.fileName} ${naming ?? ""}`} data={data} preparation={preparation} busy={working} start={naming} onMend={(mend) => apply((now) => withMend(now, mend))} />
      <OrderAnswers key={`order ${data.fileName}`} data={data} preparation={preparation} busy={working} onSave={({ orders }) => apply({ orders })} />
      <JoinSection key={`join ${preparation.design?.rows} ${preparation.design?.unit}`} data={data} design={preparation.design} busy={working} apply={apply} says={says} />
    </div>
  );
};
