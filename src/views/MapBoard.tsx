import React, { useEffect, useState } from "react";
import { Check, CircleHelp, CircleX, Clock, LoaderCircle, Minus, Play, Undo2, type LucideIcon } from "lucide-react";
import { describingLines } from "../components/ChapterNeeds";
import { PlanSays, PlannedMethods } from "../components/PlannedMethods";
import { Disclosure } from "../components/Disclosure";
import { MiniResult } from "../components/MiniResult";
import { InOrder, Mixed, NameOption } from "../components/Mixed";
import { PageHeader } from "../components/PageHeader";
import { useI18n } from "../i18n";
import { assistantText } from "../i18n/assistant";
import { chapterNeedsText } from "../i18n/chapterNeeds";
import { dataAnalysisText, explainError } from "../i18n/dataAnalysis";
import { quoted, shortList } from "../i18n/mends";
import { questionnaireText } from "../i18n/questionnaire";
import { thesisMapText } from "../i18n/thesisMap";
import type { DatasetSummary } from "../types/dataAnalysis";
import { isScale, type Unfit } from "./axesInText";
import { namesAsked } from "./mapNames";
import { Answer, StepEditor } from "./MapParts";
import { recordOf, signed } from "./PlanPanel";
import { leftOut } from "./planText";
import { guessRange, itemColumns, questionName } from "./questionnaire";
import { NameQuestions } from "./NameQuestions";
import { NumberQuestions } from "./StepQuestions";
import { analysesIn, formOf, isReady, keysOf, type MapAnswers, type MapAxis, type MapQuestions, type MapRow, type MapStep } from "./thesisMap";
import type { OutputItem } from "./outputs";
import type { MapSession, ThesisMap } from "./useThesisMap";

/** A state in words, with its icon. */
const State: React.FC<{ icon: LucideIcon; className?: string; children: React.ReactNode }> = ({ icon: Icon, className = "tm-muted", children }) => (
  <span className={`tm-state ${className}`}>
    <Icon size={15} aria-hidden="true" />
    <span>{children}</span>
  </span>
);

/** The columns of the steps: axes filled, plain columns outlined. */
const Chips: React.FC<{ data: DatasetSummary; steps: MapStep[] }> = ({ data, steps }) => {
  // Of an analysis that several hypotheses share, a hypothesis shows its own columns.
  const keys = [...new Set(steps.flatMap((s) => keysOf((s.alone ?? s).choices)))];
  return (
    <ul className="tm-chips">
      {keys.map((key) => {
        const column = data.columns.find((c) => c.key === key);
        return (
          column && (
            <li key={key} className={column.origin?.type === "score" ? "tm-axis" : undefined}>
              <Mixed>{questionName(data, column)}</Mixed>
            </li>
          )
        );
      })}
    </ul>
  );
};

const AxisCard: React.FC<{ map: ThesisMap; axis: MapAxis; used: boolean; onItems: (items: string[]) => void }> = ({ map, axis, used, onItems }) => {
  const { locale } = useI18n();
  const t = thesisMapText[locale].map;
  const { data } = map;
  const open = map.state === "open" && !axis.own;
  const all = itemColumns(data);
  // The scores say which range they were made with, also after the rules of the guess have changed.
  const made = data.columns.find((c) => c.key === axis.key)?.origin;
  const [low, high] = made?.type === "score" ? [made.min, made.max] : guessRange(all.filter((c) => axis.items.includes(c.key)), all);
  // An item that was unticked stays on the list, so that it can come back.
  const [seen, setSeen] = useState(axis.items);
  // An item with 99 among its answers would give the axis a range that no scale has.
  const free = all.filter((c) => !seen.includes(c.key) && isScale([...all.filter((o) => axis.items.includes(o.key)), c]));
  return (
    <fieldset className="tm-axis-card">
      <legend>
        <Mixed>{axis.name}</Mixed>
      </legend>
      <p className="sheet-meta">{axis.own ? t.axisOwn : used ? t.axisMean(low, high) : t.axisUnused}</p>
      {seen.map((key) => {
        const column = data.columns.find((c) => c.key === key);
        const on = axis.items.includes(key);
        return (
          column && (
            <label key={key} className="da-check">
              <input type="checkbox" checked={on} disabled={!open || (on && axis.items.length <= 2)} onChange={(e) => onItems(e.target.checked ? [...axis.items, key] : axis.items.filter((k) => k !== key))} />
              <span>
                <Mixed>{questionName(data, column)}</Mixed> {axis.turn[key] === true && <span className="tm-muted">({t.turned})</span>}
              </span>
            </label>
          )
        );
      })}
      {open && free.length > 0 && (
        <select
          className="select"
          aria-label={`${t.addItem} ${axis.name}`}
          value=""
          onChange={(e) => {
            setSeen([...seen, e.target.value]);
            onItems([...axis.items, e.target.value]);
          }}
        >
          <option value="">{t.addItem}</option>
          {free.map((c) => (
            <NameOption key={c.key} value={c.key}>{questionName(data, c)}</NameOption>
          ))}
        </select>
      )}
    </fieldset>
  );
};

/** Several rows name one unit: whether its two people become one row, or have nothing to do with each other. It changes who is counted, so nothing runs without it. */
const PairAnswer: React.FC<{ pair: NonNullable<MapQuestions["pair"]>; answers: MapAnswers; lost?: string[]; onChange: (change: Partial<MapAnswers>) => void; onOther: () => void }> = ({ pair, answers, lost, onChange, onOther }) => {
  const { locale } = useI18n();
  const t = thesisMapText[locale].map.pair;
  const unit = quoted(pair.unit.name, locale);
  const people = pair.roles.find((c) => c.key === pair.role)?.answers.map((a) => a.text);
  return (
    <fieldset className="tm-question">
      <legend>{t.question(unit)}</legend>
      {pair.two && <label className="da-check">
        <input type="radio" name="tm-pair" checked={answers.rows === "mean"} disabled={pair.roles.length === 0} onChange={() => onChange({ rows: "mean", once: true })} />
        <span>
          {t.mean(unit)} <span className="sheet-meta">{pair.roles.length === 0 ? t.noRole : t.meanMore}</span>
        </span>
      </label>}
      {answers.rows === "mean" && (
        <label className="da-field">
          <span className="field-label">{t.role}</span>
          <select className="select" value={pair.role} onChange={(e) => onChange({ role: e.target.value })}>
            <option value="">{t.choose}</option>
            {pair.roles.map((c) => (
              <NameOption key={c.key} value={c.key}>{c.name}</NameOption>
            ))}
          </select>
        </label>
      )}
      {answers.rows === "mean" && people && <p className="sheet-meta">{t.people(people[0], people[1])}</p>}
      <label className="da-check">
        <input type="radio" name="tm-pair" checked={answers.rows === "apart"} onChange={() => onChange({ rows: "apart", once: true })} />
        <span>
          {t.apart} <span className="sheet-meta">{t.apartMore}</span>
        </span>
      </label>
      <p className="sheet-meta">
        {t.other}{" "}
        <button type="button" className="link" onClick={onOther}>
          {t.otherGo}
        </button>
      </p>
      {lost && (
        <div className="callout callout-warn" role="alert">
          <div className="callout-lines">
            <p>{t.lost}</p>
            <ul>{lost.map((text) => <li key={text}><Mixed>{text}</Mixed></li>)}</ul>
          </div>
        </div>
      )}
    </fieldset>
  );
};

/** What describes the study before the first hypothesis: one lane, taken or left as a whole. */
const BeforeLane: React.FC<{ session: MapSession; map: ThesisMap }> = ({ session, map }) => {
  const { locale } = useI18n();
  const t = chapterNeedsText[locale];
  const { map: m } = thesisMapText[locale];
  const open = map.state === "open";
  const list = open ? session.offered : map.before;
  if (list.length === 0) return null;
  const on = !open || map.describe;
  const isAxis = (name: string) => map.data.columns.some((c) => c.name === name && c.origin?.type === "score");
  const chips = [...new Set(list.flatMap((d) => d.names))].map((name) => ({ name, axis: isAxis(name) }));
  const stateOf = (steps: MapStep[]) => {
    const failed = steps.find((s) => s.state === "failed");
    if (failed) return <State icon={CircleX} className="tm-failed">{`${m.failed}: ${explainError(failed.error, locale)}`}</State>;
    const done = steps.filter((s) => s.state === "done").length;
    if (done === steps.length)
      return (
        <span className="tm-ready">
          <Check size={16} aria-hidden="true" /> {t.done}
        </span>
      );
    if (steps.some((s) => s.state === "running") || (done > 0 && map.state === "running"))
      return (
        <span className="tm-running">
          <LoaderCircle size={16} aria-hidden="true" /> {steps.length > 1 ? t.finished(done, steps.length) : m.running}
        </span>
      );
    return <State icon={Clock}>{done > 0 ? t.finished(done, steps.length) : m.next}</State>;
  };
  return (
    <div role="rowgroup" className="tm-row tm-before">
      <div role="row" className="tm-lane">
        <div role="cell" className="tm-hypothesis">
          {t.before}
          <small>{t.beforeMore}</small>
          {open && (
            <label className="da-check">
              <input type="checkbox" checked={map.describe} onChange={(e) => session.setDescribe(e.target.checked)} />
              <span>{t.beforeAdd}</span>
            </label>
          )}
        </div>
        {on ? (
          <>
            <div role="cell">
              <ul className="tm-chips">
                {chips.map(({ name, axis }) => (
                  <li key={`${axis}${name}`} className={axis ? "tm-axis" : undefined}>
                    <Mixed>{name}</Mixed>
                  </li>
                ))}
              </ul>
            </div>
            <div role="cell">
              {describingLines(list, locale).map(({ kind, title }) => (
                <div key={kind} className="tm-step">
                  <strong>{title}</strong>
                </div>
              ))}
            </div>
            <div role="cell" className="tm-states" aria-live={open ? undefined : "polite"}>
              {open && <State icon={Clock}>{m.waits}</State>}
              {(open ? [] : describingLines(list, locale)).map(({ kind }) => (
                <div key={kind}>{stateOf(list.filter((d) => d.kind === kind).map((d) => d.step))}</div>
              ))}
            </div>
          </>
        ) : (
          <div role="cell" className="tm-wide">
            <p className="tm-muted">{t.beforeOff}</p>
          </div>
        )}
      </div>
    </div>
  );
};

/** The map itself: every hypothesis with its columns, its analysis and, after the approval, its result. */
export const MapBoard: React.FC<{
  session: MapSession;
  map: ThesisMap;
  items: OutputItem[];
  busy: boolean;
  onCheck: () => void;
  /** To the question of how the rows of the file go together. */
  onRows: () => void;
  /** Prepares the data without these answers, and gives back what went wrong. */
  onNoAnswer: (answers: Unfit) => Promise<unknown>;
}> = ({ session, map, items, busy, onCheck, onRows, onNoAnswer }) => {
  const { locale } = useI18n();
  const { map: t, results } = thesisMapText[locale];
  const { kinds } = dataAnalysisText[locale];
  const { words } = questionnaireText[locale];
  const [editing, setEditing] = useState<{ row: string; at: number | null } | null>(null);
  const { questions, ready, stale } = session;
  const { data, rows, answers } = map;
  const open = map.state === "open";
  const steps = rows.flatMap((r) => r.steps);
  const used = new Set(steps.flatMap((s) => keysOf(s.choices)));
  const whole = rows.filter((r) => r.steps.length > 0 && r.steps.every((s) => isReady(data, s, { ...answers, once: answers.once ?? true })));
  const missing = open ? leftOut(map.sections, [...rows.map((r) => r.text), ...map.removed.map((r) => r.row.text)]) : [];
  const waiting = (questions?.open ?? 0) > 0;
  const shared = questions?.shared ?? [];
  const nameOf = (key: string) => data.columns.filter((c) => c.key === key).map((c) => quoted(questionName(data, c), locale))[0] ?? "";
  const unfit = map.unfit ?? [];
  const [settling, setSettling] = useState(false);
  const [notSettled, setNotSettled] = useState<unknown>(null);
  const settle = async () => {
    setSettling(true);
    setNotSettled(null);
    const error = await onNoAnswer(unfit);
    setNotSettled(error);
    if (error !== null) setSettling(false);
  };
  const free = !busy && session.busy === null;
  useEffect(() => {
    if (!settling || !stale || !free) return;
    setSettling(false);
    void session.redraw(words);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- Drawn once, when the decision is in the data.
  }, [settling, stale, free]);
  const coded = data.columns.flatMap((c) => (c.origin?.type === "coded" && map.codings.some((x) => x.columns.includes(c.origin?.type === "coded" ? c.origin.from : "")) ? [c.origin] : []));
  const scales = [...new Map(coded.map((o) => [JSON.stringify(o.answers), o.answers])).values()];

  /** The numbers that the answers in words got. Who approves the map approves them too, so they stand where the map is approved. */
  const numbersGiven = scales.length > 0 && (
      <div className="stack tm-scales">
        <h3 className="field-label">{t.numbers}</h3>
        {scales.map((scale) => (
          <p key={JSON.stringify(scale)}>
            {scale.map((a, i) => (
              <span key={i} className="tm-scale">
                <Mixed>{a.text}</Mixed> {a.value === null ? <Minus size={13} aria-hidden="true" /> : <strong>{a.value}</strong>}
              </span>
            ))}
          </p>
        ))}
      </div>
  );

  const proposedBy = map.source.from === "ai" ? "ai" : steps.some((s) => s.why) ? "app" : null;
  const reasonOf = (step: MapStep) => (step.why ? t.why[step.why] : step.reason);
  /** What stands in the place of an analysis that is not chosen yet. */
  const gapOf = (row: MapRow) => (row.lacks ? t.lacks(row.lacks) : row.missing ? t.notFound(row.missing) : row.guess ? t.partRead : t.noStep);

  /** The analyses of the hypotheses that run, or that will once the questions are answered. */
  const count = waiting ? analysesIn(whole.flatMap((r) => r.steps)).length : ready.length;
  /** What the person said about the names of the plan belongs to the plan that is approved. */
  const asked = namesAsked(map);
  const measured = asked.flatMap(({ name, key }) => {
    const items = map.axes.find((a) => a.key === key)?.items ?? [];
    const names = [key, ...items].flatMap((k) => data.columns.filter((c) => c.key === k).map((c) => questionName(data, c)));
    return key === undefined ? [] : [t.names.record(name, names[0] ?? null, names.slice(1))];
  });
  const approve = () =>
    session.approve({
      record: signed([
        recordOf(rows.map((r) => ({ ...r, steps: r.steps.map((s) => ({ ...s, reason: reasonOf(s) })) })), data, items, locale, proposedBy),
        ...(session.before.length > 0 ? ["", `${chapterNeedsText[locale].before}:`, ...describingLines(session.before, locale).map(({ title, more }) => `   ${title}. ${more.join(" ")}`)] : []),
        ...(shared.length > 0 ? ["", ...shared.map((s) => t.shared.recorded(nameOf(s.outcome), s.answer === true ? t.shared.together : t.shared.alone))] : []),
        ...(measured.length > 0 ? ["", t.names.recorded, ...measured.map((line) => `   ${line}`)] : []),
      ].join("\n"), locale),
      title: assistantText[locale].plan.recordTitle,
      words,
    });

  const stateOf = (step: MapStep) => {
    if (step.state === "done") {
      const item = items.find((i) => i.id === step.itemId);
      const about = step.alone && keysOf(step.alone.choices).flatMap((k) => data.columns.filter((c) => c.key === k).map((c) => c.name));
      return item?.kind === "analysis" ? <MiniResult result={item.result} about={about} /> : <Check size={16} aria-hidden="true" />;
    }
    if (step.state === "failed") return <State icon={CircleX} className="tm-failed">{`${t.failed}: ${explainError(step.error, locale)}`}</State>;
    if (step.state === "running")
      return (
        <span className="tm-running">
          <LoaderCircle size={16} aria-hidden="true" /> {t.running}
        </span>
      );
    if (!open) return <State icon={Clock}>{t.next}</State>;
    if (shared.some((s) => s.answer === null && s.outcome === step.choices.outcome && step.choices.kind === "regression")) return <State icon={CircleHelp}>{t.waitsAnswer}</State>;
    const fits = isReady(data, step, answers);
    if (fits) return <State icon={Clock}>{t.waits}</State>;
    return answers.once === false || !waiting ? <State icon={CircleX}>{t.cannot}</State> : <State icon={CircleHelp}>{t.waitsAnswer}</State>;
  };

  const lane = (row: MapRow) => {
    const editor = editing?.row === row.id && open ? editing : null;
    const from = editor && editor.at !== null ? row.steps[editor.at] : null;
    const Text = (
      <div role="cell" className="tm-hypothesis">
        <Mixed>{row.text}</Mixed>
        <small>{row.section ? t.from(row.section) : t.fromPlan}</small>
      </div>
    );
    return (
      <div key={row.id} role="rowgroup" className="tm-row">
        {row.steps.length === 0 ? (
          <div role="row" className="tm-lane tm-gap">
            {Text}
            <div role="cell" className="tm-wide">
              <div className={`callout ${row.lacks || (open && row.missing) ? "callout-warn" : "callout-info"} tm-missing`}>
                <span>
                  <InOrder>{open ? gapOf(row) : row.lacks ? results.notTestedLacks(row.lacks) : t.left}</InOrder>
                </span>
                {open && !editor && (
                  <span className="row-wrap">
                    <button type="button" className="btn btn-sm" onClick={() => setEditing({ row: row.id, at: null })}>
                      {t.choose}
                    </button>
                    <button type="button" className="link" onClick={() => session.removeRow(row.id)}>
                      {t.remove}
                    </button>
                  </span>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div role="row" className="tm-lane">
            {Text}
            <div role="cell">
              <Chips data={data} steps={row.steps} />
            </div>
            <div role="cell">
              {row.steps.map((step, at) => (
                <div key={at} className="tm-step">
                  <span>
                    <strong>{kinds[step.choices.kind][0]}</strong>{" "}
                    {open && (
                      <button type="button" className="link" aria-label={`${t.change}: ${kinds[step.choices.kind][0]}. ${row.text}`} onClick={() => setEditing({ row: row.id, at })}>
                        {t.change}
                      </button>
                    )}
                  </span>
                  {reasonOf(step) && <small dir="auto">{reasonOf(step)}</small>}
                </div>
              ))}
              {open && row.missing && <small className="tm-muted">{t.alsoNotFound(row.missing)}</small>}
            </div>
            <div role="cell" className="tm-states" aria-live={open ? undefined : "polite"}>
              {row.steps.map((step, at) => (
                <div key={at}>{stateOf(step)}</div>
              ))}
            </div>
          </div>
        )}
        {editor && (
          <div role="row">
            <div role="cell">
              <StepEditor
                key={`${row.id}${editor.at}`}
                data={data}
                text={row.text}
                from={from ? formOf(from.choices) : row.steps.length === 0 ? (row.guess ?? null) : null}
                onKeep={(choices) => {
                  session.setStep(row.id, editor.at, choices);
                  setEditing(null);
                }}
                onCancel={() => setEditing(null)}
                onRemove={() => {
                  session.removeRow(row.id);
                  setEditing(null);
                }}
              />
              {editor.at !== null && (
                <button type="button" className="link tm-another" onClick={() => setEditing({ row: row.id, at: null })}>
                  {t.another}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="stack stack-page tm-page">
      <PageHeader
        title={thesisMapText[locale].title}
        subtitle={
          <span role="status">
            {t.summary(rows.length, whole.length, asked.filter((n) => n.key === undefined).length)} {open && waiting && t.questionsLeft(questions!.open)}
          </span>
        }
        actions={open ? (
          <button type="button" className="btn btn-primary btn-large" disabled={busy || session.busy !== null || stale || waiting || ready.length === 0} onClick={approve}>
            <Play size={17} aria-hidden="true" />
            {t.approve(count && count + session.before.length)}
          </button>
        ) : (
          <button type="button" className="btn btn-large" onClick={map.state === "running" ? session.stop : session.restart}>
            {map.state === "running" ? t.stop : t.restart}
          </button>
        )}
      />

      {open && numbersGiven}
      {(session.error ?? notSettled) !== null && (
        <p className="callout callout-err" role="alert">
          {explainError(session.error ?? notSettled, locale)}
        </p>
      )}
      {stale && (
        <div className="callout callout-warn row-wrap" role="status">
          <span>{t.stale}</span>
          <button type="button" className="btn btn-sm" disabled={busy || session.busy !== null} onClick={() => session.redraw(words)}>
            {t.redraw}
          </button>
        </div>
      )}
      {open && !stale && unfit.length > 0 && (
        <div className="callout callout-warn row-wrap" role="status">
          <span>{t.unfit(shortList(data.columns.flatMap((c) => {
            const values = unfit.filter((u) => u.column === c.key).map((u) => `\u2066${u.value}\u2069`);
            return values.length > 0 ? [t.unfitOne(quoted(questionName(data, c), locale), shortList(values, locale))] : [];
          }), locale))}</span>
          <button type="button" className="btn btn-sm" disabled={!free || settling} onClick={() => void settle()}>
            {t.unfitNone}
          </button>
          <button type="button" className="link" onClick={onCheck}>
            {t.unfitLook}
          </button>
        </div>
      )}
      {map.source.note && open && (
        <p className="callout callout-info">
          <span>
            {t.note} <Mixed>{map.source.note}</Mixed>
          </span>
        </p>
      )}

      {open && session.file && <NameQuestions session={session} map={map} file={session.file} />}
      {open && questions && (questions.turn.length > 0 || questions.once || questions.pair || questions.twice.length > 0) && (
        <div className="tm-questions">
          {questions.turn.map(({ axis, item, answer }) => (
            <Answer key={`${axis.key}${item.key}`} name={`tm-turn-${axis.key}-${item.key}`} question={(data.found?.scores.some((s) => s.unturned.includes(item.key)) ? t.turnInFile : t.turn)(questionName(data, item), axis.name)} value={answer} yes={t.turnYes} no={t.turnNo} onChange={(v) => session.turn(item.key, v)} />
          ))}
          {questions.pair && <PairAnswer pair={questions.pair} answers={answers} lost={map.lost} onChange={session.answer} onOther={onRows} />}
          {questions.once && (
            <Answer name="tm-once" question={t.once} value={answers.once} yes={t.onceYes} no={t.onceNo} onChange={(once) => session.answer({ once })}>
              {answers.once === false && <p className="sheet-meta">{t.onceNoNote}</p>}
            </Answer>
          )}
          {questions.twice.map((q) => (
            <Answer key={q.key} name={`tm-twice-${q.key}`} question={`${q.names.join(locale === "ar" ? "، " : ", ")}: ${dataAnalysisText[locale].twiceQuestion}`} value={q.answer} yes={dataAnalysisText[locale].twiceYes} no={dataAnalysisText[locale].twiceNo} onChange={(v) => session.answer({ twice: { ...answers.twice, [q.key]: v } })} />
          ))}
        </div>
      )}
      {shared.map(({ outcome, rows: of, apart, answer }) => (
        <Answer key={outcome} name={`tm-shared-${outcome}`} question={t.shared.question(of.length, nameOf(outcome))} value={answer} yes={t.shared.together} no={t.shared.alone} onChange={(v) => session.setTogether(outcome, v)}>
          <div className="tm-means">
            {answer !== false && (
              <p>
                <strong>{t.shared.together}:</strong> {t.shared.togetherMeans}
              </p>
            )}
            {answer !== true && (
              <p>
                <strong>{t.shared.alone}:</strong> {t.shared.aloneMeans}
              </p>
            )}
            {answer === true && apart.length > 0 && <p className="tm-muted">{t.shared.apart(apart.map(nameOf))}</p>}
            {map.says ? (
              <PlanSays {...map.says} />
            ) : (
              answer === null && <p className="tm-muted">{t.shared.unsure}</p>
            )}
          </div>
        </Answer>
      ))}
      {open && questions && (questions.askRole.length > 0 || questions.suspects.length > 0) && (
        <div className="sheet stack">
          <NumberQuestions name="tm" form={questions} choices={answers} change={({ roles, noAnswer }) => session.answer({ ...(roles && { roles }), ...(noAnswer && { noAnswer }) })} />
        </div>
      )}

      <section className="sheet tm-map" role="table" aria-label={thesisMapText[locale].title}>
        <div role="rowgroup">
          <div role="row" className="tm-lane tm-heads">
            {t.heads.map((head) => (
              <div key={head} role="columnheader">
                {head}
              </div>
            ))}
          </div>
        </div>
        <BeforeLane session={session} map={map} />
        {rows.map(lane)}
      </section>

      {open && map.removed.length > 0 && (
        <div className="callout row-wrap" role="status">
          <span>{t.removed}</span>
          <button type="button" className="btn btn-sm" onClick={session.undoRemove}>
            <Undo2 size={15} aria-hidden="true" />
            {t.undo}
          </button>
        </div>
      )}
      {missing.length > 0 && (
        <section className="sheet stack" aria-label={t.leftOut}>
          <div>
            <h2 className="sheet-title">{t.leftOut}</h2>
            <p className="sheet-meta">{t.leftOutHint}</p>
          </div>
          <ul className="tm-left">
            {missing.map((h) => (
              <li key={h.text}>
                <Mixed>{h.text}</Mixed>
                <button type="button" className="btn btn-sm" aria-label={`${t.add}: ${h.text}`} onClick={() => session.addRow(h)}>
                  {t.add}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {open && <PlannedMethods methods={session.methods} onTurn={session.turnMethod} />}
      {(map.axes.length > 0 || (!open && scales.length > 0)) && (
        <Disclosure title={t.axes} hint={t.axesHint(map.axes.length)}>
          <div className="tm-axes">
            {map.axes.map((axis) => (
              <AxisCard key={axis.key} map={map} axis={axis} used={used.has(axis.key)} onItems={(list) => session.setItems(axis.key, list)} />
            ))}
          </div>
          {!open && numbersGiven}
        </Disclosure>
      )}
      {open && (
        <div className="tm-foot">
          {proposedBy && <p>{proposedBy === "ai" ? t.byAi : t.byApp}</p>}
          <p>{t.recorded}</p>
          {map.dropped > 0 && <p>{t.dropped(map.dropped)}</p>}
          {map.source.lost > 0 && <p>{t.lost(map.source.lost)}</p>}
          <button type="button" className="link" onClick={session.restart}>
            {t.restart}
          </button>
        </div>
      )}
    </div>
  );
};
