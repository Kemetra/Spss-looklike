import React, { useState } from "react";
import { Play } from "lucide-react";
import type { AiSettingsValue, AiWriter } from "../ai";
import { AiSend } from "../components/AiSend";
import { Mixed } from "../components/Mixed";
import { NotHereList } from "../components/NotHere";
import { Differences } from "../components/PlanMark";
import { useI18n } from "../i18n";
import { aiText } from "../i18n/ai";
import { assistantText } from "../i18n/assistant";
import { dataAnalysisText, explainError } from "../i18n/dataAnalysis";
import { sayWhen } from "../i18n/planRecord";
import { studyTemplateText } from "../i18n/studyTemplate";
import type { AiReply, AiTask } from "../types/ai";
import type { AnalysisKind, DatasetSummary } from "../types/dataAnalysis";
import { asksLevel, readChoices, type Choices } from "./analysisChoices";
import { analysesForAi, byHandForAi, columnsForAi, namesOf } from "./assistantPlan";
import { parseHypotheses, type Chapter } from "./chapter";
import type { OutputItem } from "./outputs";
import { isOpened, notHereIn, type Opened } from "./notHere";
import { groundOf } from "./planGround";
import { NumberQuestions, PairedQuestion, TwiceQuestion } from "./StepQuestions";
import { asksAgain, isAnother, isFor, isLeft, wordsOpen, type Plan, type PlanSession, type PlanStep, type Proposal } from "./usePlan";
import "../styles/assistant.css";

type Mode = "request" | "hypotheses";

/** Words in, and a list of proposed analyses out. */
export const AiPlanForm: React.FC<{
  settings: AiSettingsValue;
  data: DatasetSummary;
  chapter: Chapter | null;
  onProposal: (proposal: Proposal) => unknown;
  onOpen: (opened: Opened) => void;
}> = ({ settings, data, chapter, onProposal, onOpen }) => {
  const { locale } = useI18n();
  const t = assistantText[locale].plan;
  const own = chapter?.hypotheses.map((h) => h.text.trim()).filter(Boolean) ?? [];
  const [mode, setMode] = useState<Mode>("request");
  const [texts, setTexts] = useState<Record<Mode, string>>({ request: "", hypotheses: own.join("\n") });
  const [task, setTask] = useState<Extract<AiTask, { task: "plan" }> | null>(null);
  const [failed, setFailed] = useState<{ note: string; text: string; byHand: string[] } | null>(null);
  const text = texts[mode];
  const hypotheses = mode === "hypotheses" ? parseHypotheses(text) : [];

  const prepare = () => {
    setFailed(null);
    setTask({
      task: "plan",
      language: locale,
      request: mode === "request" ? text.trim() : "",
      hypotheses: hypotheses.map((h) => h.text),
      columns: columnsForAi(data),
      analyses: analysesForAi(data, dataAnalysisText[locale].kinds),
      by_hand: byHandForAi(dataAnalysisText[locale].kinds),
    });
  };
  const receive = (reply: AiReply, by: AiWriter) => {
    setTask(null);
    if (reply.type !== "plan") return;
    if (!onProposal({ from: mode, by, request: mode === "request" ? text.trim() : "", hypotheses, steps: reply.steps, dropped: reply.dropped, note: reply.note, byHand: reply.by_hand })) setFailed({ note: reply.note, text, byHand: reply.by_hand });
  };

  return (
    <section className="sheet stack as-ask" aria-label={t.title}>
      <h2 className="sheet-title">{t.title}</h2>
      <div className="row-wrap" role="radiogroup" aria-label={t.title}>
        {(["request", "hypotheses"] as const).map((m) => (
          <label key={m} className="da-check">
            <input type="radio" name="as-mode" checked={mode === m} disabled={task !== null} onChange={() => setMode(m)} />
            <span>{t.modes[m]}</span>
          </label>
        ))}
      </div>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          prepare();
        }}
      >
        <label className="field-label" htmlFor="as-request">
          {t[mode]}
        </label>
        <textarea
          id="as-request"
          className="input ai-area"
          rows={mode === "request" ? 2 : 4}
          maxLength={4000}
          dir="auto"
          placeholder={mode === "request" ? t.requestExample : t.hypothesesExample}
          value={text}
          disabled={task !== null}
          onChange={(e) => setTexts({ ...texts, [mode]: e.target.value })}
        />
        {!task && (
          <div>
            <button type="submit" className="btn" disabled={mode === "request" ? !text.trim() : hypotheses.length === 0}>
              {aiText[locale].next}
            </button>
          </div>
        )}
      </form>
      {task && <AiSend settings={settings} task={task} onReply={receive} onCancel={() => setTask(null)} />}
      {failed && (
        <div className="callout callout-warn" role="status">
          <div>
            {failed.note && <p dir="auto">{failed.note}</p>}
            <p>{t.nothing}</p>
          </div>
        </div>
      )}
      {failed && <NotHereList list={notHereIn(failed.text, locale, failed.byHand)} onOpen={onOpen} />}
    </section>
  );
};

/** One hypothesis of a note, or with `describes` what stands before them all and tests nothing. */
interface Noted {
  text: string;
  lacks?: string;
  steps: Pick<PlanStep, "choices" | "reason">[];
  describes?: true;
}
/** What is written in Output before the first result exists. `rest`: when the plan was approved whose rest this is. */
export function recordOf(planned: Noted[], data: DatasetSummary, items: OutputItem[], locale: "ar" | "en", by: "ai" | "app" | "template" | null = "ai", rest?: string): string {
  const t = assistantText[locale].plan;
  const { kinds } = dataAnalysisText[locale];
  const when = new Date().toLocaleString(locale === "ar" ? "ar-EG-u-nu-latn" : "en-GB", { dateStyle: "long", timeStyle: "short" });
  const earlier = items.filter((i) => i.kind === "analysis" && i.result.fileSha256 === data.sha256).length;
  const about = planned.filter((h) => !h.describes);
  const steps = planned.map((h) => {
    const lines = h.steps.map((s) => `   ${kinds[s.choices.kind][0]}. ${columnsOf(data, s, locale).map(([label, names]) => `${label}: ${names}`).join(locale === "ar" ? "؛ " : "; ")}.${s.reason ? ` ${s.reason}` : ""}`);
    return [h.describes ? h.text : `${about.indexOf(h) + 1}. ${h.text}`, ...(lines.length > 0 ? lines : [`   ${t.notPlanned}${h.lacks ? ` ${t.lacks(h.lacks)}` : ""}`])].join("\n");
  });
  const choices = planned.flatMap((h) => h.steps.map((s) => s.choices));
  const levels = [...new Set(choices.map((c) => (asksLevel(c) ? c.level : 95)))].sort((a, b) => a - b);
  const ground = groundOf(data, about.length, new Set(choices.map((c) => c.kind)), locale, levels.length > 0 ? levels : undefined);
  return [t.recordTime(when), ...(rest ? [t.left.record(sayWhen(rest, locale))] : []), t.recordEarlier(earlier), ...(by === null ? [] : [by === "ai" ? t.recordAi : by === "template" ? studyTemplateText[locale].record : t.recordApp]), "", ...steps, "", ...ground].join("\n");
}

/** The note of a locked plan ends with its fingerprint. Without a lock it says only what was decided. */
export const signed = (text: string, locale: "ar" | "en") => (fingerprint: string | null) => (fingerprint ? `${text}\n\n${assistantText[locale].plan.recordFingerprint(fingerprint)}` : text);

/** What the parts of a planned analysis are called. `usual`: the words of the page, where the analysis has none of its own. */
export function partNames(kind: AnalysisKind, locale: "ar" | "en", usual: { group: string; factor: string; variables: string } = assistantText[locale].plan): { outcome?: string; group: string; variables: string } {
  const t = assistantText[locale].plan;
  switch (kind) {
    case "mediation":
      return { group: usual.factor, variables: t.mediators };
    case "moderation":
      return { group: usual.factor, variables: t.moderator };
    case "factorial":
      return { group: usual.group, variables: t.second };
    case "nested":
      return { group: t.place, variables: t.factors };
    case "manova":
      return { group: usual.group, variables: t.results };
    case "mixed_design":
      return { group: usual.group, variables: t.times };
    case "partial":
      return { outcome: t.oneOfTwo, group: t.otherOfTwo, variables: t.heldConstant };
    case "blocks":
      return { group: t.entersLast, variables: t.entersFirst };
    case "turning":
      return { group: usual.factor, variables: usual.variables };
    case "many_answers":
      return { outcome: t.answered, group: usual.group, variables: t.factors };
    case "steadiness":
      return { group: usual.group, variables: t.twoTimes };
    default:
      return { group: usual.group, variables: usual.variables };
  }
}

export const columnsOf = (data: DatasetSummary, { choices }: Pick<PlanStep, "choices">, locale: "ar" | "en"): [string, string][] => {
  const t = assistantText[locale].plan;
  const { outcome, group, variables } = namesOf(data, choices);
  const names = partNames(choices.kind, locale);
  const parts: [string, string[]][] = [
    [names.outcome ?? t.outcome, outcome],
    [names.group, group],
    [names.variables, variables],
  ];
  return parts.flatMap(([label, names]): [string, string][] => (names.length > 0 ? [[label, names.join(locale === "ar" ? "، " : ", ")]] : []));
};

/** What the note of a whole plan tells. A question of a ready plan whose analysis was taken out is not in it. */
function notedIn({ hypotheses, request, template }: Plan, run: PlanStep[], locale: "ar" | "en"): Noted[] {
  if (hypotheses.length === 0) return [{ text: request || assistantText[locale].plan.card, steps: run }];
  const all = hypotheses.map((h, n): Noted => ({ ...h, steps: run.filter((s) => s.hypothesis === n + 1) }));
  if (!template) return all;
  const before = run.filter((s) => s.hypothesis === 0);
  return [...(before.length > 0 ? [{ text: studyTemplateText[locale].before, steps: before, describes: true as const }] : []), ...all.filter((h) => h.steps.length > 0).map((h) => ({ ...h, text: h.text.trim() }))];
}

/** The note for what is left of a plan that is approved again. Hypotheses that have their results already are not in it. */
function recordOfRest({ from, by, template, request, hypotheses, left }: Plan, run: PlanStep[], data: DatasetSummary, items: OutputItem[], locale: "ar" | "en"): string {
  const t = assistantText[locale].plan;
  const about = hypotheses.map((h, i) => ({ text: h.text, steps: run.filter((s) => isFor(s, i + 1)) })).filter((h) => h.steps.length > 0);
  const others = run.filter((s) => !about.some((h) => h.steps.includes(s)));
  const rest = others.length > 0 ? [{ text: about.length > 0 ? t.left.others : request || t.card, steps: others }] : [];
  return recordOf([...about, ...rest], data, items, locale, by ? "ai" : template ? "template" : from === "map" ? "app" : null, left!.at);
}

/** The proposed analyses: read, answered, approved, and then each with its result. */
export const PlanCard: React.FC<{
  session: PlanSession;
  data: DatasetSummary;
  items: OutputItem[];
  busy: boolean;
  onOpen: (choices: Choices, reason: string) => void;
  /** An analysis that no step holds: only its form, with no column in it. */
  onOther: (opened: Opened) => void;
  onShowResult: (itemId: string) => void;
}> = ({ session, data, items, busy, onOpen, onOther, onShowResult }) => {
  const { locale } = useI18n();
  const t = assistantText[locale].plan;
  const { kinds } = dataAnalysisText[locale];
  const [inChapter, setInChapter] = useState(true);
  const { plan } = session;
  if (!plan) return null;
  const open = plan.state === "open";
  const left = plan.state === "left" ? plan.left : undefined;
  const again = asksAgain(plan);
  const wanted = plan.steps.filter((s) => s.wanted);
  const words = wordsOpen(plan);
  const complete = wanted.length > 0 && wanted.every(session.isReady) && words === null;
  const own = studyTemplateText[locale];
  /** What the person wrote for a plan before this one, and has not used here yet. */
  const earlier = plan.template && open ? (session.outdated ?? []).filter((words) => !plan.hypotheses.some((h) => h.text.trim() === words)) : [];
  const missing = plan.left ? [] : plan.hypotheses.filter((_, i) => !plan.steps.some((s) => s.hypothesis === i + 1));

  // The plan can hold the analysis that answers the same question already. Then only the reason stays.
  const named = open ? notHereIn([plan.request, ...plan.hypotheses.map((h) => h.text)].join("\n"), locale, plan.byHand).map((n) => (n.open && !n.stays && plan.steps.some((s) => isOpened(n.open!, s.choices)) ? { ...n, open: null } : n)) : [];

  /** Questions about a column stand once, below the steps, for all steps that use it. */
  const forms = wanted.map((s) => readChoices(data, s.choices));
  const once = <T,>(list: T[], id: (x: T) => string) => list.filter((x, i) => list.findIndex((y) => id(y) === id(x)) === i);
  const numbers = { askRole: once(forms.flatMap((f) => f.askRole), (c) => c.key), suspects: once(forms.flatMap((f) => f.suspects), (s) => s.id) };

  return (
    <section className="sheet stack as-plan" aria-label={t.card}>
      <div>
        <h2 className="sheet-title" tabIndex={-1}>{left ? t.left.card : plan.from === "claude" ? t.fromApp(plan.by?.model ?? "") : plan.template ? own.card : t.card}</h2>
        {plan.request && (
          <p>
            {t.asked} <Mixed>{plan.request}</Mixed>
          </p>
        )}
        {open && plan.steps.length > 0 && <p className="sheet-meta">{t.review}</p>}
        {left && <p>{t.left.about(sayWhen(left.at, locale), plan.steps.filter((s) => !isLeft(s)).length, plan.steps.length)}</p>}
      </div>
      {left && again && (
        <div className="callout callout-warn" role="note">
          <div>
            <p>{t.left.first}</p>
            <ul>
              {(["stopped", "rules", "altered"] as const).map((why) => left[why] && <li key={why}>{t.left[why]}</li>)}
              {plan.steps.some((s) => isLeft(s) && s.differences?.length !== 0) && <li>{t.left.changed}</li>}
            </ul>
            {isAnother(plan) && <p>{t.left.another}</p>}
          </div>
        </div>
      )}
      {/* What to do before approving a ready plan is over once it was approved. */}
      {plan.note && (open || !plan.template) && (
        <p className="callout callout-info" dir="auto">
          {plan.note}
        </p>
      )}
      {earlier.length > 0 && (
        <div>
          <p>{own.yourWords}</p>
          <ul>
            {earlier.map((words) => (
              <li key={words}>
                <Mixed>{words}</Mixed>
              </li>
            ))}
          </ul>
        </div>
      )}
      <NotHereList list={named} onOpen={onOther} />
      <ol className="as-steps">
        {plan.steps.map((step, i) => {
          const form = readChoices(data, step.choices);
          const [name] = kinds[step.choices.kind];
          const about = plan.hypotheses.flatMap(({ text }, n) => (isFor(step, n + 1) ? [{ text, n, now: left && isLeft(step) ? left.words[n] : [] }] : []));
          const asks = form.asGroups && step.choices.paired !== false;
          const answered = !asks && !(form.maybeTwice && step.choices.askedTwice === null) && form.askRole.every((c) => step.choices.roles[c.key]);
          return (
            <li key={i} className={`as-step${step.wanted ? "" : " as-out"}`}>
              {plan.template && about.length === 0 && <p className="sheet-meta">{own.describes}</p>}
              {about.map(({ text, n, now }) => (
                <React.Fragment key={n}>
                  {plan.template && open ? (
                    <label className="as-words">
                      <span className="field-label">{own.words(n + 1)}</span>
                      <textarea className="input" rows={2} dir="auto" maxLength={600} value={text} disabled={!step.wanted} onChange={(e) => session.reword(n, e.target.value.replace(/\n/g, " "))} />
                    </label>
                  ) : (
                    <p className="as-hypothesis">
                      <Mixed>{text}</Mixed>
                    </p>
                  )}
                  {now === null ? (
                    <p className="callout callout-warn">{t.left.wordsGone}</p>
                  ) : (
                    now.map((words) => (
                      <p key={words} className="callout callout-warn">
                        <span>
                          {t.left.wordsNow} <Mixed>{words}</Mixed>
                        </span>
                      </p>
                    ))
                  )}
                </React.Fragment>
              ))}
              <div className="as-head">
                {open ? (
                  <label className="da-check">
                    <input type="checkbox" checked={step.wanted} onChange={(e) => session.editStep(i, { wanted: e.target.checked })} />
                    <strong>{name}</strong>
                  </label>
                ) : (
                  <strong>{name}</strong>
                )}
                {!open && step.wanted && (
                  <span className="sheet-meta" role="status">
                    {step.state === "running" ? t.running : step.state === "done" ? t.done : step.state === "waiting" ? (plan.state === "running" ? t.waiting : plan.state === "finished" ? t.left.notRun : "") : ""}
                  </span>
                )}
                {step.itemId && items.some((x) => x.id === step.itemId) && (
                  <button type="button" className="btn btn-sm" onClick={() => onShowResult(step.itemId!)}>
                    {t.show}
                  </button>
                )}
              </div>
              <dl className="as-columns">
                {columnsOf(data, step, locale).map(([label, names]) => (
                  <div key={label}>
                    <dt>{label}:</dt>
                    <dd>
                      <Mixed>{names}</Mixed>
                    </dd>
                  </div>
                ))}
              </dl>
              {step.reason && (
                <p className="sheet-meta" dir="auto">
                  {step.reason}
                </p>
              )}
              {step.state === "failed" && (
                <p className="callout callout-err" role="alert">
                  {explainError(step.error, locale)}
                </p>
              )}
              {left && isLeft(step) && !!step.differences?.length && (
                <div>
                  <p className="sheet-meta">{t.left.differs}</p>
                  <Differences list={step.differences} data={data} />
                </div>
              )}
              {left && isLeft(step) && !session.isReady(step) && <p className="callout callout-warn">{t.left.unfit}</p>}
              {open && step.wanted && (
                <>
                  {form.asGroups && (
                    <PairedQuestion name={`as-paired-${i}`} paired={step.choices.paired} change={(c) => session.editStep(i, { choices: { ...step.choices, ...c } })}>
                      <p className="callout callout-info">{t.paired}</p>
                    </PairedQuestion>
                  )}
                  {form.maybeTwice && <TwiceQuestion name={`as-twice-${i}`} askedTwice={step.choices.askedTwice} change={(c) => session.editStep(i, { choices: { ...step.choices, ...c } })} />}
                  {answered && !form.request && <p className="callout callout-warn">{t.incomplete}</p>}
                </>
              )}
              {(open || (left && isLeft(step))) && (
                <div>
                  <button type="button" className="link" onClick={() => onOpen(step.choices, step.reason)}>
                    {t.openForm}
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {plan.steps.length === 0 && <p className="callout callout-warn">{t.nothing}</p>}
      {plan.dropped > 0 && <p className="sheet-meta">{t.dropped(plan.dropped)}</p>}
      {missing.length > 0 && (
        <div className="callout callout-warn">
          <div>
            <p>{t.noAnalysis}</p>
            <ul>
              {missing.map((h) => (
                <li key={h.text}>
                  <Mixed>{h.text}</Mixed>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
      {open && (numbers.askRole.length > 0 || numbers.suspects.length > 0) && (
        <div className="stack" role="group" aria-label={t.questions}>
          <h3 className="field-label">{t.questions}</h3>
          <NumberQuestions
            name="as"
            form={numbers}
            choices={{ roles: Object.assign({}, ...plan.steps.map((s) => s.choices.roles)), noAnswer: Object.assign({}, ...plan.steps.map((s) => s.choices.noAnswer)) }}
            change={(patch) => session.answer(() => patch)}
          />
        </div>
      )}
      {open && plan.hypotheses.length > 0 && plan.steps.length > 0 && (
        <>
          <label className="da-check">
            <input type="checkbox" checked={inChapter} onChange={(e) => setInChapter(e.target.checked)} />
            <span>{t.inChapter}</span>
          </label>
        </>
      )}
      {open && plan.steps.length > 0 && <p className="sheet-meta">{t.recorded}</p>}
      {open && wanted.length > 0 && !complete && <p role="status">{words === null ? t.answerFirst : words === "empty" ? own.wordsEmpty : own.wordsSame}</p>}
      {plan.state === "finished" && <p role="status">{t.finished}</p>}
      {left && <p className="sheet-meta">{t.left.leaveHint}</p>}
      <div className="row-wrap">
        {left && (
          <button type="button" className="btn btn-primary" disabled={busy || session.ready.length === 0} onClick={() => session.goOn({ record: signed(recordOfRest(plan, session.ready, data, items, locale), locale), title: t.recordTitle })}>
            <Play size={15} aria-hidden="true" />
            {(again ? t.left.again : t.left.goOn)(session.ready.length)}
          </button>
        )}
        {open && plan.steps.length > 0 && (
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || !complete}
            onClick={() => session.approve({ record: signed(recordOf(notedIn(plan, wanted, locale), data, items, locale, plan.template ? "template" : "ai"), locale), title: t.recordTitle, inChapter: inChapter && plan.hypotheses.length > 0 })}
          >
            <Play size={15} aria-hidden="true" />
            {t.approve(wanted.length)}
          </button>
        )}
        {plan.state === "running" ? (
          <button type="button" className="btn" onClick={session.stop}>
            {t.stop}
          </button>
        ) : (
          <button type="button" className="btn" disabled={left && busy} onClick={() => (left ? session.leave(plan.id) : session.clear())}>
            {left ? t.left.leave : open ? t.cancel : t.close}
          </button>
        )}
      </div>
    </section>
  );
};
