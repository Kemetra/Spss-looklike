import React, { useMemo, useState } from "react";
import { BookOpenText, Check, CircleAlert, Combine, Lock, MessageSquareQuote, Plus, RefreshCw, Rows3, Send, Undo2, Users, Waypoints, type LucideIcon } from "lucide-react";
import { loadAiSettings } from "../ai";
import { AiSend, receiverOf } from "../components/AiSend";
import { ChangeLine } from "../components/ChangeLine";
import { JoinAnswers } from "../components/JoinAnswers";
import { Mixed, NameOption } from "../components/Mixed";
import { NotHereList } from "../components/NotHere";
import { useI18n } from "../i18n";
import { assistantText } from "../i18n/assistant";
import { commentsText } from "../i18n/comments";
import { chapterNeedsText } from "../i18n/chapterNeeds";
import { dataAnalysisText, explainError } from "../i18n/dataAnalysis";
import { mapChangeText } from "../i18n/mapChange";
import { quoted } from "../i18n/mends";
import { whoIsOut } from "../i18n/questionnaire";
import { thesisMapText } from "../i18n/thesisMap";
import type { AiTask } from "../types/ai";
import type { DatasetSummary, Preparation } from "../types/dataAnalysis";
import { fileColumns, type Choices } from "./analysisChoices";
import { isToldByParts, namesOf, type PlannedKind } from "./assistantPlan";
import { NEW_CHAPTER, kindOf, type Chapter } from "./chapter";
import { after } from "./commentReading";
import type { CommentCard, Desk } from "./comments";
import { Answer, StepEditor } from "./MapParts";
import { changeTask, describes, hasSeen, isAgreement, isThere, joins, scalesOf, studyForAi, type ChangeOf, type Effect, type MapChange } from "./mapChange";
import { groupable, joinOf } from "./mends";
import { notHereIn } from "./notHere";
import { titleOfResult } from "./outputExport";
import type { OutputItem } from "./outputs";
import { isQuestion } from "./questionOrRequest";
import { columnsOf, signed } from "./PlanPanel";
import { itemColumns, questionName } from "./questionnaire";
import { NumberQuestions } from "./StepQuestions";
import { formOf, sameKeys } from "./thesisMap";
import type { ChangeSession, Draft } from "./useMapChange";

type Locale = "ar" | "en";
const listed = (names: string[], locale: Locale) => names.join(locale === "ar" ? "، " : ", ");

/** A hypothesis in the app's own words, from the analysis and the names of its columns. */
export function sentenceOf(data: DatasetSummary, choices: Choices, locale: Locale): string {
  const { outcome, group, variables } = namesOf(data, choices);
  return mapChangeText[locale].sentence(choices.kind as PlannedKind, outcome[0] ?? "", group[0] ?? "", variables);
}

/** The axis that a check of items is about, by the items that it has now. */
const axisOf = (data: DatasetSummary, choices: Choices) =>
  isAgreement(choices) ? data.columns.find((c) => c.origin?.type === "score" && !c.origin.total && sameKeys(c.origin.items, choices.chosen))?.name : undefined;
/** The axis of a check that is made anew because its items change. */
const renewedName = ({ choices }: ChangeOf<"test">, effect: Effect, locale: Locale) => quoted(axisOf(effect.data, choices) ?? "", locale);

/** A change in words: what it is, and what stands under it. */
function wordsOf(change: MapChange, data: DatasetSummary, preparation: Preparation, effect: Effect | null, chapter: Chapter, items: OutputItem[], locale: Locale): { title: string; more: string[] } {
  const t = mapChangeText[locale];
  /** Items by the words of the question, also where their answers are read as numbers. */
  const nameOf = (key: string) => {
    const column = data.columns.find((c) => c.key === key);
    return column ? questionName(data, column) : key;
  };
  switch (change.type) {
    case "leave_out": {
      const { column, answers, below, above } = change;
      const who = [...answers.map((text) => ({ text })), ...(below === null ? [] : [{ text: String(below), side: "below" as const }]), ...(above === null ? [] : [{ text: String(above), side: "above" as const }])];
      if (who.length === 0) return { title: column ? `${t.leaveOutOpen}: ${nameOf(column)}` : t.leaveOutOpen, more: [] };
      const said = listed(who.map((w) => whoIsOut(nameOf(column), w, locale)), locale);
      const n = effect?.out[change.id];
      return { title: `${n === undefined ? t.leaveOutOpen : t.leaveOut(n)}: ${said}`, more: effect && n ? [t.peopleLine(effect.people.before, effect.people.after)] : [] };
    }
    case "bring_back":
      return { title: t.bringBack(nameOf(change.column)), more: effect ? [t.peopleLine(effect.people.before, effect.people.after)] : [] };
    case "join": {
      const column = data.columns.find((c) => c.key === change.column);
      if (!column || !joins(change, data)) return { title: column ? `${t.joinOpen}: ${column.name}` : t.joinOpen, more: [] };
      const to = change.to.trim();
      const mend = joinOf(column, change.texts, to);
      const said = (text: string) => quoted(text, locale);
      const all = (texts: string[]) => listed(texts.map(said), locale);
      const n = effect?.joined[change.id];
      return {
        title: mend.type === "same" && mend.grouped ? t.join(said(column.name), all(change.texts), said(to)) : t.joinWays(said(column.name), all(change.texts.filter((x) => x !== to)), said(to)),
        more: n ? [t.joinCount(n)] : [],
      };
    }
    case "scale": {
      const added = Object.keys(change.turn).map(nameOf);
      return {
        title: t.scale(preparation.axes.find((a) => a.key === change.key)?.name ?? ""),
        more: [...(added.length > 0 ? [t.adds(listed(added, locale))] : []), ...(change.remove.length > 0 ? [t.removes(listed(change.remove.map(nameOf), locale))] : [])],
      };
    }
    case "test": {
      const parts = columnsOf(data, change, locale).map(([label, names]) => `${label}: ${names}`);
      const about = chapter.hypotheses.find((h) => h.id === change.hypothesis);
      const kind = dataAnalysisText[locale].kinds[change.choices.kind][0];
      if (!about && describes(change)) {
        const axis = axisOf(data, change.choices);
        const names = listed(change.choices.chosen.map(nameOf), locale);
        return { title: `${kind}: ${axis ?? names}`, more: [...(axis ? [names] : []), ...(change.instead ? [chapterNeedsText[locale].renewed(quoted(axis ?? names, locale))] : []), ...(change.reason ? [change.reason] : [])] };
      }
      // A hypothesis without a result gets its first analysis, not another one.
      const first = about && !about.results.some((l) => items.some((i) => i.id === l.itemId));
      const head = about ? (first ? thesisMapText[locale].map.editor(about.text) : `${t.other}: ${about.text}`) : `${kindOf(change.text) === "question" ? t.newQuestion : t.newHypothesis}: ${change.text}`;
      return { title: head, more: [`${kind}. ${parts.join(locale === "ar" ? "؛ " : "; ")}`, ...(change.reason ? [change.reason] : [])] };
    }
  }
}

const whenOf = (locale: Locale) => new Date().toLocaleString(locale === "ar" ? "ar-EG-u-nu-latn" : "en-GB", { dateStyle: "long", timeStyle: "short" });
/** What is kept in Output about the change, before anything of it runs. */
function recordOf(draft: Draft, data: DatasetSummary, preparation: Preparation, effect: Effect, chapter: Chapter, items: OutputItem[], locale: Locale): string {
  const { record: t } = mapChangeText[locale];
  const changes = draft.changes.map((c, i) => {
    const { title, more } = wordsOf(c, data, preparation, effect, chapter, items, locale);
    return [`${i + 1}. ${title}`, ...(c.type === "test" || c.type === "scale" ? more.map((m) => `   ${m}`) : [])].join("\n");
  });
  return [
    t.time(whenOf(locale)),
    ...(hasSeen(chapter, items, data) ? [t.seen] : []),
    ...(draft.request.trim() ? [t.request(draft.request.trim())] : []),
    ...(draft.why.trim() ? [t.why(draft.why.trim())] : []),
    "",
    t.changes,
    ...changes,
    ...effect.renewed.map((r) => chapterNeedsText[locale].renews(renewedName(r, effect, locale))),
    ...(effect.people.before === effect.people.after ? [] : ["", t.people(effect.people.before, effect.people.after)]),
  ].join("\n");
}
export const recordOfReturn = (request: string, locale: Locale) => {
  const { record: t } = mapChangeText[locale];
  return { record: [t.back(whenOf(locale), request), t.backMore].join("\n"), title: t.backTitle };
};

/** Who is left out: a column, and its answers or a limit. */
const OutEditor: React.FC<{ data: DatasetSummary; change: ChangeOf<"leave_out">; onChange: (next: Partial<ChangeOf<"leave_out">>) => void }> = ({ data, change, onChange }) => {
  const t = mapChangeText[useI18n().locale];
  const columns = fileColumns(data).filter((c) => c.answers.length > 1 || c.kind === "numeric");
  const column = columns.find((c) => c.key === change.column);
  // A number that was typed half is no limit yet.
  const [typed, setTyped] = useState({ below: change.below?.toString() ?? "", above: change.above?.toString() ?? "" });
  const limit = (side: "below" | "above") => (
    <label className="da-field ch-limit">
      <span>{t[side]}</span>
      <input
        className="input"
        type="number"
        step="any"
        dir="ltr"
        value={typed[side]}
        onChange={(e) => {
          setTyped({ ...typed, [side]: e.target.value });
          onChange({ [side]: e.target.value === "" || !Number.isFinite(Number(e.target.value)) ? null : Number(e.target.value) });
        }}
      />
    </label>
  );
  return (
    <div className="stack ch-editor">
      <label className="da-field">
        <span>{t.column}</span>
        <select
          className="select"
          value={change.column}
          onChange={(e) => {
            setTyped({ below: "", above: "" });
            onChange({ column: e.target.value, answers: [], below: null, above: null, unknown: [] });
          }}
        >
          <option value="">{t.pick}</option>
          {columns.map((c) => (
            <NameOption key={c.key} value={c.key}>{c.name}</NameOption>
          ))}
        </select>
      </label>
      {column?.kind === "numeric" && (
        <div className="row-wrap">
          {limit("below")}
          {limit("above")}
        </div>
      )}
      {column && column.answers.length > 1 && (
        <fieldset className="da-field">
          <legend>{t.answers}</legend>
          <div className="tm-columns">
            {column.answers.map((a) => (
              <label key={a.text} className="da-check">
                <input type="checkbox" checked={change.answers.includes(a.text)} onChange={(e) => onChange({ answers: column.answers.map((x) => x.text).filter((x) => (x === a.text ? e.target.checked : change.answers.includes(x))), unknown: [] })} />
                <span>
                  <Mixed>{a.text}</Mixed> <span className="tm-muted">({a.count})</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
    </div>
  );
};

/** The items of an axis, ticked as they would be. */
const ScaleEditor: React.FC<{ data: DatasetSummary; preparation: Preparation; change: ChangeOf<"scale">; free: Preparation["axes"]; onChange: (next: Partial<ChangeOf<"scale">>) => void }> = ({ data, preparation, change, free, onChange }) => {
  const { locale } = useI18n();
  const t = mapChangeText[locale];
  const axis = preparation.axes.find((a) => a.key === change.key);
  const added = Object.keys(change.turn);
  const now = [...(axis?.items ?? []).filter((k) => !change.remove.includes(k)), ...added];
  const flip = (key: string) => {
    if (axis?.items.includes(key)) return onChange({ remove: change.remove.includes(key) ? change.remove.filter((k) => k !== key) : [...change.remove, key] });
    onChange({ turn: added.includes(key) ? Object.fromEntries(Object.entries(change.turn).filter(([k]) => k !== key)) : { ...change.turn, [key]: null } });
  };
  return (
    <div className="stack ch-editor">
      <label className="da-field">
        <span>{t.scaleOpen}</span>
        <select className="select" value={change.key} onChange={(e) => onChange({ key: e.target.value, turn: {}, remove: [] })}>
          {[...(axis ? [axis] : []), ...free].map((a) => (
            <NameOption key={a.key} value={a.key}>{a.name}</NameOption>
          ))}
        </select>
      </label>
      <fieldset className="da-field">
        <legend>{t.scaleKeep}</legend>
        <div className="tm-columns">
          {itemColumns(data).map((c) => (
            <label key={c.key} className="da-check">
              <input type="checkbox" checked={now.includes(c.key)} disabled={now.includes(c.key) && now.length <= 2} onChange={() => flip(c.key)} />
              <Mixed>{questionName(data, c)}</Mixed>
            </label>
          ))}
        </div>
      </fieldset>
    </div>
  );
};

/** A request from its words to a list of changes, and from the list to the new numbers. */
export const ChangeView: React.FC<{
  session: ChangeSession;
  draft: Draft;
  chapter: Chapter | null;
  items: OutputItem[];
  comments: Desk;
  data: DatasetSummary | null;
  preparation: Preparation;
  busy: boolean;
  onData: () => void;
  onSettings: () => void;
  /** The text asks about the results, and changes nothing. */
  onQuestion: (question: string) => void;
  onAnswer: (card: CommentCard) => void;
  onComments: (id: string) => void;
}> = ({ session, draft, chapter: saved, items, comments, data, preparation, busy, onData, onSettings, onQuestion, onAnswer, onComments }) => {
  const { locale } = useI18n();
  const t = mapChangeText[locale];
  const m = thesisMapText[locale].map;
  const { kinds } = dataAnalysisText[locale];
  const chapter = saved ?? NEW_CHAPTER;
  const [ai] = useState(loadAiSettings);
  const [editing, setEditing] = useState<string | null>(null);
  const about = chapter.hypotheses.find((h) => h.id === draft.about);
  const [adding, setAdding] = useState(about !== undefined);
  const { effect, questions, looking } = session;
  const { state, changes, request } = draft;
  const words = state === "words";
  const open = state === "open";
  const task = useMemo<AiTask | null>(() => (words && data && ai.on && request.trim() ? changeTask(request, studyForAi(chapter, items, data, preparation, kinds, locale)) : null), [words, data, ai.on, request, chapter, items, preparation, kinds, locale]);

  const back = [...new Set((preparation.excluded ?? []).flatMap((e) => (e.type === "rows" ? [] : [e.column])))].filter((c) => !changes.some((x) => x.type === "bring_back" && x.column === c));
  const start = (change: MapChange) => {
    session.add(change);
    setEditing(change.id);
  };
  const id = () => crypto.randomUUID();
  const nameOf = (key: string) => data?.columns.find((c) => c.key === key)?.name ?? key;

  /** The hypothesis whose own analysis the chapter asked for. */
  const tested = changes.filter((c): c is ChangeOf<"test"> => c.type === "test").find((c) => c.hypothesis !== null && c.text)?.text;
  const Quote = (
    <section className="sheet ch-request">
      <MessageSquareQuote size={22} aria-hidden="true" />
      <div>
        <p className="tm-muted">{draft.from === "supervisor" ? t.supervisor : draft.from === "chapter" ? t.chapterNeeds : t.yours}</p>
        {words ? (
          <textarea className="textarea" rows={3} dir={request ? "auto" : undefined} aria-label={t.yours} placeholder={t.example} value={request} onChange={(e) => session.say(e.target.value)} />
        ) : (
          <p className="ch-words" dir="auto">
            {request.trim() || (draft.from !== "chapter" ? t.title : about ? about.text : (tested ?? t.completes))}
          </p>
        )}
      </div>
    </section>
  );
  const head = (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">{thesisMapText[locale].title}</h1>
          <p className="page-subtitle">{t.subtitle}</p>
        </div>
      </div>
      {Quote}
      {session.error !== null && (
        <p className="callout callout-err" role="alert">
          {explainError(session.error, locale)}
        </p>
      )}
    </>
  );
  /** The assistant reads the results for a question, so there must be some. */
  const canAsk = ai.on && items.some((i) => i.kind === "analysis");
  const isAsk = canAsk && request.trim() && (
    <button
      type="button"
      className="link"
      onClick={() => {
        session.close();
        onQuestion(request.trim());
      }}
    >
      {assistantText[locale].ask.isQuestion}
    </button>
  );
  const leave = () => {
    session.close();
    if (draft.comment) onComments(draft.comment);
  };
  const nothing = (
    <button type="button" className="btn btn-large" onClick={leave}>
      {t.nothing}
    </button>
  );

  if (!data)
    return (
      <div className="stack stack-page tm-page">
        {head}
        <div className="callout callout-info row-wrap">
          <span>{t.noData}</span>
          <button type="button" className="btn btn-sm" onClick={onData}>
            {t.openData}
          </button>
        </div>
        <div>{nothing}</div>
      </div>
    );

  if (words)
    return (
      <div className="stack stack-page tm-page">
        {head}
        <section className="sheet stack">
          {ai.on ? (
            <>
              <div className="tm-two tm-send">
                <div>
                  <h2>
                    <Send size={18} aria-hidden="true" /> {t.words.sent(receiverOf(ai, locale))}
                  </h2>
                  <ul>
                    <li>{t.words.sentRequest}</li>
                    {chapter.hypotheses.length > 0 && <li>{t.words.sentStudy(chapter.hypotheses.length)}</li>}
                    <li>{t.words.sentColumns(data.columns.length)}</li>
                  </ul>
                </div>
                <div>
                  <h2>
                    <Lock size={18} aria-hidden="true" /> {t.words.stays}
                  </h2>
                  <ul>
                    <li>{t.words.staysAnswers}</li>
                    <li>{t.words.staysNumbers}</li>
                    <li>{t.words.staysMath}</li>
                  </ul>
                </div>
              </div>
              {task && <AiSend settings={ai} task={task} onReply={(reply, by) => reply.type === "change" && session.receive(reply, (choices) => sentenceOf(data, choices, locale), locale, by)} own={{ exact: t.words.readAll, send: t.words.send, icon: Waypoints, disabled: busy }} />}
              <div className="row-wrap">
                <button type="button" className="link" onClick={session.byHand}>
                  {t.words.byHand}
                </button>
                {isAsk}
                <button type="button" className="link" onClick={leave}>
                  {t.nothing}
                </button>
              </div>
            </>
          ) : (
            <>
              <div>
                <h2 className="sheet-title">{t.words.offTitle}</h2>
                <p>{t.words.offText}</p>
              </div>
              <div className="row-wrap">
                <button type="button" className="btn btn-primary btn-large" onClick={session.byHand}>
                  <Rows3 size={18} aria-hidden="true" />
                  {t.words.offButton}
                </button>
                {nothing}
                <button type="button" className="link" onClick={onSettings}>
                  {thesisMapText[locale].start.turnOn}
                </button>
              </div>
            </>
          )}
        </section>
      </div>
    );

  if (!open) {
    const failed = Object.values(draft.progress).some((p) => p.state === "failed");
    const c = commentsText[locale].asked;
    const comment = comments.find((x) => x.id === draft.comment);
    const next = comment ? after(comments, comment.id, (x) => (session.asks(x) ?? 0) > 0) : [];
    const line = (key: string, icon: LucideIcon, title: string, old: boolean) => {
      const p = draft.progress[key];
      return (
        p && (
          <ChangeLine key={key} icon={p.state === "failed" ? CircleAlert : p.state === "done" ? Check : icon} title={title}>
            {p.state === "failed" ? <p className="tm-failed">{`${old ? t.failed : t.failedNew} ${explainError(p.error, locale)}`}</p> : <p className="tm-muted">{p.state === "done" ? t.worked : p.state === "running" ? t.running : t.next}</p>}
          </ChangeLine>
        )
      );
    };
    return (
      <div className="stack stack-page tm-page">
        {head}
        <section className="sheet stack">
          <h2 className="ch-title" role="status">
            {state === "running" ? t.runningTitle : failed ? t.finished : t.finishedAll}
          </h2>
          {state === "finished" && (
            <>
              {comment && <p className={`callout ${comment.state === "done" ? "callout-ok" : "callout-warn"}`}>{comment.state === "done" ? c.answered : c.leftOpen}</p>}
              <div className="row-wrap">
                {next.length > 0 && (
                  <button type="button" className="btn btn-primary btn-large" onClick={() => onAnswer(next[0])}>
                    {c.next(next.length)}
                  </button>
                )}
                {comment && (
                  <button type="button" className={`btn btn-large${next.length > 0 ? "" : " btn-primary"}`} onClick={leave}>
                    {c.see}
                  </button>
                )}
                <button type="button" className={`btn btn-large${comment ? "" : " btn-primary"}`} onClick={session.close}>
                  {t.results}
                </button>
              </div>
            </>
          )}
          <ul className="ch-list">
            {(effect?.again ?? []).map((s) => {
              const { choices } = s.made.work;
              // Only the result itself knows the columns of an analysis that no step can name.
              return line(s.id, RefreshCw, isToldByParts(choices) ? `${kinds[choices.kind][0]}: ${listed(columnsOf(data, { choices }, locale).map(([, names]) => names), locale)}` : titleOfResult(s.result, locale), true);
            })}
            {(effect?.renewed ?? []).map((r) => line(r.id, RefreshCw, chapterNeedsText[locale].renews(renewedName(r, effect!, locale)), true))}
            {changes.map((c) => c.type === "test" && line(c.id, Plus, wordsOf(c, data, preparation, effect, chapter, items, locale).title, false))}
          </ul>
        </section>
      </div>
    );
  }

  const seen = hasSeen(chapter, items, data);
  const tests = changes.filter((c): c is ChangeOf<"test"> => c.type === "test");
  /** Axes without a change of their own yet. */
  const free = scalesOf(preparation).filter((a) => !changes.some((c) => c.type === "scale" && c.key === a.key));
  const touches = changes.some((c) => c.type !== "test") || (changes.length === 0 && !about);
  /** What the chapter calls exploratory: not a description, and not the first analysis of a hypothesis that it has. */
  const explores = tests.some((c) => (c.hypothesis === null ? !describes(c) : (chapter.hypotheses.find((h) => h.id === c.hypothesis)?.results.length ?? 0) > 0));
  /** The hypothesis that this page was opened for, until it has its analysis. */
  const first = about && !tests.some((c) => c.hypothesis === about.id) ? about : undefined;
  const inGroups = groupable(data, preparation);
  const icons: Record<MapChange["type"], LucideIcon> = { leave_out: Users, bring_back: Undo2, join: Combine, scale: Rows3, test: Plus };
  const editorOf = (c: MapChange) => {
    if (c.type === "leave_out") return <OutEditor data={data} change={c} onChange={(next) => session.patch<"leave_out">(c, next)} />;
    if (c.type === "join")
      return (
        <div className="stack ch-editor">
          <JoinAnswers columns={inGroups} value={c} used={changes.flatMap((o) => (o.type === "join" && o.id !== c.id && o.column === c.column ? o.texts : []))} onChange={({ column, texts, to }) => session.patch<"join">(c, { column, texts, to, unknown: [] })} />
        </div>
      );
    if (c.type === "scale") return <ScaleEditor data={data} preparation={preparation} change={c} free={free} onChange={(next) => session.patch<"scale">(c, next)} />;
    if (c.type === "test")
      return (
        <div className="stack ch-editor">
          {c.hypothesis === null && !describes(c) && (
            <label className="da-field">
              <span>{t.newText}</span>
              <input className="input" dir="auto" value={c.text} onChange={(e) => session.patch<"test">(c, { text: e.target.value })} />
            </label>
          )}
          <StepEditor
            data={effect?.data ?? data}
            text={c.text}
            from={formOf(c.choices)}
            onKeep={(choices) => {
              // Words that the app made follow the analysis. Words of the person stay.
              session.patch<"test">(c, { choices, reason: "", ...(c.hypothesis === null && c.text === sentenceOf(data, c.choices, locale) && { text: sentenceOf(data, choices, locale) }) });
              setEditing(null);
            }}
            onCancel={() => setEditing(null)}
          />
        </div>
      );
    return null;
  };

  return (
    <div className="stack stack-page tm-page">
      {head}
      <section className="sheet stack">
        <h2 className="ch-title">{t.title}</h2>
        <div className="ch-split">
          <div className="stack">
            {draft.cannot.length > 0 && (
              <div className="callout callout-warn ch-cannot">
                <span>{t.cannot}</span>
                <ul>
                  {draft.cannot.map((c) => (
                    <li key={c}>
                      <Mixed>{c}</Mixed>{" "}
                      {/* The changes stay on the map meanwhile. */}
                      {canAsk && isQuestion(c) && (
                        <button type="button" className="link" onClick={() => onQuestion(c)}>
                          {assistantText[locale].ask.askIt}
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <NotHereList list={notHereIn(request, locale)} />
            {draft.note && (
              <p className="callout callout-info">
                <span>
                  {t.note} <Mixed>{draft.note}</Mixed>
                </span>
              </p>
            )}
            {changes.length === 0 && !adding && <p>{t.empty}</p>}
            <ul className="ch-list">
              {changes.map((c) => {
                const { title, more } = wordsOf(c, data, preparation, effect, chapter, items, locale);
                const on = editing === c.id;
                return (
                  <ChangeLine
                    key={c.id}
                    icon={icons[c.type]}
                    title={title}
                    more={more}
                    actions={
                      <>
                        {c.type !== "bring_back" && (
                          <button type="button" className="link" aria-expanded={on} aria-label={`${on ? t.done : t.edit}: ${title}`} onClick={() => setEditing(on ? null : c.id)}>
                            {on ? t.done : t.edit}
                          </button>
                        )}
                        <button type="button" className="link" aria-label={`${t.drop}: ${title}`} onClick={() => session.drop(c.id)}>
                          {t.drop}
                        </button>
                      </>
                    }
                  >
                    {(c.type === "leave_out" || c.type === "join") && c.unknown.length > 0 && <p className="callout callout-warn">{t.unknown(listed(c.unknown, locale), nameOf(c.column))}</p>}
                    {c.type === "test" && isThere(session.steps, c.choices) && <p className="callout callout-info">{t.there}</p>}
                    {(on || ((c.type === "leave_out" || c.type === "join") && c.unknown.length > 0)) && editorOf(c)}
                    {c.type === "scale" &&
                      Object.entries(c.turn).map(([key, answer]) => {
                        const column = data.columns.find((x) => x.key === key);
                        return column && <Answer key={key} name={`ch-turn-${c.id}-${key}`} question={m.turn(questionName(data, column), preparation.axes.find((a) => a.key === c.key)?.name ?? "")} value={answer} yes={m.turnYes} no={m.turnNo} onChange={(v) => session.patch<"scale">(c, { turn: { ...c.turn, [key]: v } })} />;
                      })}
                  </ChangeLine>
                );
              })}
              {effect && changes.length > 0 && (
                <>
                  {effect.again.length > 0 && <ChangeLine icon={RefreshCw} title={t.again(effect.again.length)} more={effect.groups.map((g) => t.groups(g.name, g.before, g.after))} />}
                  {effect.renewed.map((r) => (
                    <ChangeLine key={r.id} icon={RefreshCw} title={chapterNeedsText[locale].renews(renewedName(r, effect, locale))} />
                  ))}
                  {effect.again.length === 0 && effect.groups.length > 0 && <ChangeLine icon={Users} title={effect.groups.map((g) => t.groups(g.name, g.before, g.after)).join(" ")} />}
                  {(effect.again.length > 0 || tests.length > 0) && <ChangeLine icon={BookOpenText} title={t.chapter} more={effect.again.length > 0 ? [t.chapterMore] : []} />}
                </>
              )}
            </ul>
            {effect && effect.left > 0 && <p className="callout callout-warn">{t.left(effect.left)}</p>}
            {adding && (
              <div className="sheet-inset">
                <StepEditor
                  data={effect?.data ?? data}
                  text={first?.text ?? t.editor}
                  from={first && draft.tried ? formOf(draft.tried) : null}
                  onKeep={(choices) => {
                    session.add({ id: id(), type: "test", hypothesis: first?.id ?? null, text: first?.text ?? sentenceOf(data, choices, locale), choices, reason: "" });
                    setAdding(false);
                  }}
                  onCancel={() => setAdding(false)}
                />
              </div>
            )}
            <div className="row-wrap" role="group" aria-label={t.add}>
              <button type="button" className="btn btn-sm" onClick={() => start({ id: id(), type: "leave_out", column: "", answers: [], below: null, above: null, unknown: [] })}>
                <Users size={15} aria-hidden="true" />
                {t.addOut}
              </button>
              <button type="button" className="btn btn-sm" disabled={adding} onClick={() => setAdding(true)}>
                <Plus size={15} aria-hidden="true" />
                {t.addTest}
              </button>
              {inGroups.length > 0 && (
                <button type="button" className="btn btn-sm" onClick={() => start({ id: id(), type: "join", column: inGroups.length === 1 ? inGroups[0].key : "", texts: [], to: "", unknown: [] })}>
                  <Combine size={15} aria-hidden="true" />
                  {t.addJoin}
                </button>
              )}
              {free.length > 0 && (
                <button type="button" className="btn btn-sm" onClick={() => start({ id: id(), type: "scale", key: free[0].key, turn: {}, remove: [] })}>
                  <Rows3 size={15} aria-hidden="true" />
                  {t.addScale}
                </button>
              )}
              {back.map((column) => (
                <button key={column} type="button" className="btn btn-sm" onClick={() => session.add({ id: id(), type: "bring_back", column })}>
                  <Undo2 size={15} aria-hidden="true" />
                  {t.addBack}: {nameOf(column)}
                </button>
              ))}
            </div>
            {questions && (questions.once || questions.twice.length > 0) && (
              <div className="tm-questions">
                {questions.once && <Answer name="ch-once" question={m.once} value={draft.answers.once} yes={m.onceYes} no={m.onceNo} onChange={(once) => session.answer({ once })} />}
                {questions.twice.map((q) => (
                  <Answer key={q.key} name={`ch-twice-${q.key}`} question={`${listed(q.names, locale)}: ${dataAnalysisText[locale].twiceQuestion}`} value={q.answer} yes={dataAnalysisText[locale].twiceYes} no={dataAnalysisText[locale].twiceNo} onChange={(v) => session.answer({ twice: { ...draft.answers.twice, [q.key]: v } })} />
                ))}
              </div>
            )}
            {questions && (questions.askRole.length > 0 || questions.suspects.length > 0) && <NumberQuestions name="ch" form={questions} choices={draft.answers} change={({ roles, noAnswer }) => session.answer({ ...(roles && { roles }), ...(noAnswer && { noAnswer }) })} />}
          </div>
          <div className="stack ch-side">
            {seen && (touches || explores) && (
              <div className="callout callout-warn ch-honest">
                <strong>{t.honesty}</strong>
                <span>{touches ? t.honestyText : t.honestyNew}</span>
              </div>
            )}
            {touches && (
              <label className="da-field">
                <span>{t.why}</span>
                <textarea className="textarea" rows={3} dir={draft.why ? "auto" : undefined} placeholder={t.whyHint} value={draft.why} onChange={(e) => session.setWhy(e.target.value)} />
                <span className="sheet-meta">{t.whyEmpty}</span>
              </label>
            )}
            <p className="tm-muted">{t.kept}</p>
            {draft.dropped > 0 && <p className="tm-muted">{t.dropped(draft.dropped)}</p>}
          </div>
        </div>
        <div className="row-wrap">
          <button
            type="button"
            className="btn btn-primary btn-large"
            disabled={!session.ready || busy}
            onClick={() => effect && void session.approve({ record: signed(recordOf(draft, data, preparation, effect, chapter, items, locale), locale), title: t.record.title, locale })}
          >
            <Check size={18} aria-hidden="true" />
            {t.approve}
          </button>
          {draft.from !== "chapter" && (
            <button type="button" className="btn btn-large" onClick={session.rewrite}>
              {t.rewrite}
            </button>
          )}
          {nothing}
          <span className="tm-muted" role="status">
            {looking ? t.looking : !session.ready && changes.length > 0 ? t.finishFirst : ""}
          </span>
        </div>
      </section>
    </div>
  );
};
