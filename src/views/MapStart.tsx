import React, { useEffect, useId, useMemo, useState } from "react";
import { Check, FileSpreadsheet, FileText, FlaskConical, ListTodo, Lock, Plus, Send, Waypoints, X, type LucideIcon } from "lucide-react";
import { loadAiSettings } from "../ai";
import { pickDataFileDialog, pickOpenFileDialog } from "../api/client";
import { AiSend, receiverOf } from "../components/AiSend";
import { Mixed } from "../components/Mixed";
import { lastPlace } from "./lastPlace";
import { PageHeader } from "../components/PageHeader";
import { useI18n } from "../i18n";
import { dataAnalysisText, explainError } from "../i18n/dataAnalysis";
import { explainThesisError } from "../i18n/thesis";
import { mapExample } from "../i18n/mapExample";
import { quoted, shortList } from "../i18n/mends";
import { oldFileText } from "../i18n/oldFile";
import { questionnaireText } from "../i18n/questionnaire";
import { thesisMapText } from "../i18n/thesisMap";
import type { AiTask } from "../types/ai";
import { fileColumnNames } from "./analysisChoices";
import { analysesForAi, byHandForAi, columnsForAi } from "./assistantPlan";
import type { Chapter } from "./chapter";
import { scoresToTake } from "./foundScores";
import { hypothesesIn, type PlanSection } from "./planText";
import { FilterNotice } from "./ScoresInFile";
import { sectionsForAi } from "./thesisMap";
import { FileFindings } from "./FileFindings";
import type { useDataAnalysis } from "./useDataAnalysis";
import type { MapSession } from "./useThesisMap";

/** More than this is more than hypotheses need, and costs the person money. */
const MOST_LETTERS = 24_000;

const FileCard: React.FC<{ icon: LucideIcon; name: string | null; label: string; hint: string; facts?: string; ready: string; disabled: boolean; onPick: () => void; onRemove?: () => void; removeLabel?: string }> = ({ icon: Icon, name, label, hint, facts, ready, disabled, onPick, onRemove, removeLabel }) => {
  const about = useId();
  return (
    <div className={`tm-file${name === null ? " tm-empty" : ""}`}>
      <button type="button" onClick={onPick} disabled={disabled} aria-label={name === null ? label : `${label}: ${name}`} aria-describedby={name === null ? about : `${about} ${about}ready`}>
        <span className="tm-file-icon">{name === null ? <Plus size={26} aria-hidden="true" /> : <Icon size={26} aria-hidden="true" />}</span>
        <strong>
          <Mixed>{name ?? label}</Mixed>
        </strong>
        <span id={about} className="tm-muted" aria-hidden="true">
          {name === null ? hint : facts}
        </span>
        {name !== null && (
          <span id={`${about}ready`} className="tm-ready" aria-hidden="true">
            <Check size={15} aria-hidden="true" /> {ready}
          </span>
        )}
      </button>
      {name !== null && onRemove && (
        <button type="button" className="tm-file-remove" onClick={onRemove} aria-label={removeLabel} title={removeLabel}>
          <X size={15} aria-hidden="true" />
        </button>
      )}
    </div>
  );
};

/** The first page of the map: the plan, the data, and what would leave the computer. */
export const MapStart: React.FC<{
  map: MapSession;
  session: ReturnType<typeof useDataAnalysis>;
  chapter: Chapter | null;
  /** The results that are there already. */
  onBack: (() => void) | null;
  /** Opens an invented study. null: the person has begun already. */
  onExample: (() => void) | null;
  onSettings: () => void;
  onData: () => void;
  /** The page with everything that was found in the answers. */
  onCheck: () => void;
}> = ({ map, session, chapter, onBack, onExample, onSettings, onData, onCheck }) => {
  const { locale } = useI18n();
  const t = thesisMapText[locale].start;
  const { words } = questionnaireText[locale];
  const [ai] = useState(loadAiSettings);
  const [pasting, setPasting] = useState(lastPlace.pasting);
  const [isSent] = useState(lastPlace.pasting);
  useEffect(() => void (lastPlace.pasting = false), []);
  const [pasted, setPasted] = useState("");
  const [choosing, setChoosing] = useState(false);
  const [notPrepared, setNotPrepared] = useState<unknown>(null);
  const { data, look } = session;
  const { plan, questionnaire, chosen } = map;
  const problem = map.error ?? session.error ?? notPrepared;
  const busy = map.busy !== null || session.busy !== null;

  // A score that counts 99 as an answer would be wrong here too, and no axis takes its place before the person says what 99 means.
  const waiting = data ? scoresToTake(data, session.preparation).filter((s) => s.outside.length > 0) : [];

  const pickPlan = async () => {
    const path = await pickOpenFileDialog(t.plan, "docx", t.planKind);
    if (path) await map.readPlan(path);
  };
  const pickQuestionnaire = async () => {
    const path = await pickOpenFileDialog(t.questionnaire, "docx", t.planKind);
    if (path) await map.readQuestionnaire(path);
  };
  const pickData = async () => {
    const path = await pickDataFileDialog(t.data);
    if (path && (await session.openAt(path)) === "look") onData();
  };

  const nameOf = (s: PlanSection) => s.title || t.noHeading;
  const letters = chosen.reduce((n, s) => n + s.lines.join("\n").length, 0);
  const unsure = plan !== null && !plan.sections.some((s) => s.kind === "hypotheses" || s.kind === "questions");
  const task = useMemo<AiTask | null>(
    () =>
      data && plan && ai.on
        ? {
            task: "map",
            language: locale,
            sections: sectionsForAi(plan.sections.filter((s) => plan.ticked.includes(s.id))),
            questionnaire: questionnaire?.lines ?? [],
            columns: columnsForAi(data),
            analyses: analysesForAi(data, dataAnalysisText[locale].kinds),
            by_hand: byHandForAi(dataAnalysisText[locale].kinds),
          }
        : null,
    [data, plan, questionnaire, ai.on, locale],
  );
  const own = chapter?.hypotheses.map((h) => h.text.trim()).filter(Boolean) ?? [];
  const nothing = !ai.on && chosen.length > 0 && hypothesesIn(chosen).length === 0;

  return (
    <div className="stack stack-page tm-start">
      <PageHeader title={t.title} subtitle={t.subtitle} back={onBack ? { label: t.back, onClick: onBack } : undefined} />

      <div className="tm-files">
        <FileCard icon={FileText} name={plan ? plan.fileName || t.pasted : null} label={t.plan} hint={t.planHint} facts={plan ? t.words(plan.words) : ""} ready={t.planReady} disabled={busy} onPick={pickPlan} onRemove={map.dropPlan} removeLabel={t.remove(t.plan)} />
        <FileCard icon={FileSpreadsheet} name={data?.fileName ?? null} label={t.data} hint={t.dataHint} facts={data ? t.dataFacts(data.rows, fileColumnNames(data).length) : ""} ready={t.dataReady} disabled={busy} onPick={pickData} />
        <FileCard icon={ListTodo} name={questionnaire?.fileName ?? null} label={t.questionnaire} hint={t.questionnaireHint} facts={questionnaire ? t.words(questionnaire.words) : ""} ready={t.dataReady} disabled={busy} onPick={pickQuestionnaire} onRemove={map.dropQuestionnaire} removeLabel={t.remove(t.questionnaire)} />
      </div>

      {onExample && (
        <div className="tm-offer">
          <button type="button" className="btn" onClick={onExample} disabled={busy}>
            <FlaskConical size={16} aria-hidden="true" />
            {mapExample[locale].open}
          </button>
          <span className="sheet-meta">{mapExample[locale].hint}</span>
        </div>
      )}

      {data?.weightedBy && <p className="callout callout-warn">{dataAnalysisText[locale].work.weighted(data.weightedBy)}</p>}
      {data && <FilterNotice data={data} preparation={session.preparation} busy={busy} onLeaveOut={(excluded) => void session.prepareWith(() => ({ excluded })).then(setNotPrepared)} />}

      <FileFindings session={session} busy={busy} onCheck={onCheck} />
      {waiting.length > 0 && (
        <p className="callout callout-warn row-wrap">
          <span>{oldFileText[locale].doubt(shortList(waiting.map((s) => quoted(s.column.name, locale)), locale))}</span>
          <button type="button" className="btn btn-sm" onClick={onData} disabled={busy}>
            {oldFileText[locale].doubtGo}
          </button>
        </p>
      )}

      {map.busy === "reading" && <p role="status">{t.reading}</p>}
      {problem !== null && (
        <p className="callout callout-err" role="alert">
          {String(problem).includes("|thesis_") ? explainThesisError(problem, locale) : explainError(problem, locale)}
        </p>
      )}
      {look && (
        <p className="callout callout-info row-wrap">
          <span>{t.several}</span>
          <button type="button" className="btn btn-sm" onClick={onData}>
            {dataAnalysisText[locale].nav}
          </button>
        </p>
      )}

      {!plan && (
        <div className="tm-paste stack">
          <div className="row-wrap">
            <button type="button" className="link" aria-expanded={pasting} onClick={() => setPasting(!pasting)}>
              {t.paste}
            </button>
            {own.length > 0 && (
              <button type="button" className="link" onClick={() => map.pastePlan(own.join("\n"))}>
                {t.fromChapter(own.length)}
              </button>
            )}
          </div>
          {pasting && (
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                map.pastePlan(pasted);
              }}
            >
              <label className="da-field">
                <span>{t.pasteLabel}</span>
                <textarea className="textarea" rows={5} dir="auto" autoFocus={isSent} value={pasted} onChange={(e) => setPasted(e.target.value)} />
              </label>
              <div>
                <button type="submit" className="btn" disabled={!pasted.trim()}>
                  {t.pasteUse}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {plan && plan.sections.length === 0 && <p className="callout callout-warn">{t.noSections}</p>}
      {plan && plan.sections.length > 0 && (
        <section className="sheet stack tm-send" aria-label={ai.on ? t.send : t.offTitle}>
          {ai.on ? (
            <div className="tm-two">
              <div>
                <h2>
                  <Send size={17} aria-hidden="true" /> {t.sent(receiverOf(ai, locale))}
                </h2>
                <ul>
                  {chosen.length > 0 && <li>{t.sentSections(chosen.map(nameOf))}</li>}
                  {data && <li>{t.sentColumns(columnsForAi(data).length)}</li>}
                  {questionnaire && <li>{t.sentQuestionnaire}</li>}
                </ul>
              </div>
              <div>
                <h2>
                  <Lock size={17} aria-hidden="true" /> {t.stays}
                </h2>
                <ul>
                  <li>{t.staysAnswers}</li>
                  {chosen.length < plan.sections.length && <li>{t.staysPlan}</li>}
                  <li>{t.staysMath}</li>
                </ul>
              </div>
            </div>
          ) : (
            <div>
              <h2>{t.offTitle}</h2>
              <p>{t.offText}</p>
            </div>
          )}

          {unsure && <p className="callout callout-warn">{t.noHypotheses}</p>}
          {plan.sections.length > 1 && (
            <div className="stack">
              <div>
                <button type="button" className="link" aria-expanded={choosing || unsure} onClick={() => setChoosing(!choosing)}>
                  {t.sections}
                </button>
              </div>
              {(choosing || unsure) && (
                <div className="tm-sections" role="group" aria-label={t.sections}>
                  {plan.sections.map((s) => (
                    <label key={s.id} className="da-check">
                      <input type="checkbox" checked={plan.ticked.includes(s.id)} disabled={busy} onChange={(e) => map.tick(s.id, e.target.checked)} />
                      <span>
                        <Mixed>{nameOf(s)}</Mixed> <span className="tm-muted">{t.sectionWords(s.lines.join(" ").split(/\s+/).length)}</span>
                      </span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          )}
          {ai.on && letters > MOST_LETTERS && <p className="callout callout-warn">{t.tooLong}</p>}
          {nothing && <p className="callout callout-warn">{t.nothing}</p>}
          {!data && <p role="status">{t.first}</p>}

          {map.busy === "drawing" ? (
            <p role="status">{t.drawing}</p>
          ) : ai.on ? (
            data &&
            chosen.length > 0 && (
              <>
                {task && <AiSend settings={ai} task={task} onReply={(reply, by) => void map.receive(reply, words, by)} own={{ exact: t.readAll, send: t.send, icon: Waypoints, disabled: busy || letters > MOST_LETTERS }} />}
                <div>
                  <button type="button" className="link" disabled={busy} onClick={() => map.drawAlone(words)}>
                    {t.alone}
                  </button>
                </div>
              </>
            )
          ) : (
            <div className="row-wrap">
              <button type="button" className="btn btn-primary btn-large" disabled={busy || !data || chosen.length === 0 || nothing} onClick={() => map.drawAlone(words)}>
                <Waypoints size={18} aria-hidden="true" />
                {t.draw}
              </button>
              <button type="button" className="link" onClick={onSettings}>
                {t.turnOn}
              </button>
            </div>
          )}
        </section>
      )}
    </div>
  );
};
