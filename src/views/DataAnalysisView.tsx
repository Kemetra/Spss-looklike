import React, { useEffect, useMemo, useRef, useState } from "react";
import { BookOpen, FileDown, FlaskConical, FolderOpen, Play } from "lucide-react";
import { loadAiSettings, resultForAi } from "../ai";
import { api, pickDataFileDialog, pickSaveFileDialog } from "../api/client";
import { AiResult } from "../components/AiResult";
import { PageTabs } from "../components/PageTabs";
import { AiSuggest, type Suggestion } from "../components/AiSuggest";
import { Chooser } from "../components/Chooser";
import { ReportBody } from "../components/ReportBody";
import { AskPanel } from "./AskPanel";
import { PredictPanel } from "./PredictPanel";
import { CheckupPanel } from "./CheckupPanel";
import { EventChoice, FactorialPicker, FactoringPicker } from "./ClassicPicker";
import { ShakePanel, canShake } from "./ShakePanel";
import { PublishedPanel } from "./PublishedPanel";
import { SignsPanel } from "./SignsPanel";
import { CauseMapPicker } from "./CauseMapPicker";
import { FurtherPicker } from "./FurtherPicker";
import { ModelPicker } from "./ModelPicker";
import { StructurePicker } from "./StructurePicker";
import { TheoryPicker, TheoryQuestion } from "./TheoryPicker";
import { MAX_PARTS } from "./theories";
import { useI18n } from "../i18n";
import { dataAnalysisText, explainError } from "../i18n/dataAnalysis";
import { ratersText } from "../i18n/raters";
import { FoundAxesPanel } from "./FoundAxesPanel";
import { MoreAbove, MoreBelow } from "./MorePicker";
import { moreText } from "../i18n/more";
import { AcceptedAnswers, RatingTaskChoice } from "./RatersPicker";
import { classicText } from "../i18n/classicAnalyses";
import { furtherText } from "../i18n/further";
import { sixQuestionsText } from "../i18n/sixQuestions";
import { theoriesText } from "../i18n/theories";
import { questionnaireText } from "../i18n/questionnaire";
import { outputsText } from "../i18n/outputs";
import { numberTables, useLook } from "../look";
import type { CorrelationMethod, DataColumn, DatasetSummary } from "../types/dataAnalysis";
import { EXAMPLES, KINDS, MAX_SHARES, MIN_SIGN_ITEMS, asksWhatMatters, fileColumnNames, groupOptions, needsForm, questionOf, type Choices, type FurtherKind, type Role } from "./analysisChoices";
import { buildReport } from "./analysisReport";
import { HistoryPanel } from "./HistoryPanel";
import type { useHistory } from "./useHistory";
import { historyText } from "../i18n/history";
import { DataCheckPanel } from "./DataCheckPanel";
import { PreparePanel } from "./PreparePanel";
import { suggestCodings } from "./questionnaire";
import type { Planning } from "./usePlanning";
import type { DataTab, useDataAnalysis } from "./useDataAnalysis";
import "../styles/data-analysis.css";
import "../styles/diagram.css";
import "../styles/questionnaire.css";

const LOOK_ROWS = 8;

const DataTable: React.FC<{ data: DatasetSummary; rows: number }> = ({ data, rows }) => {
  const { locale } = useI18n();
  const t = dataAnalysisText[locale];
  return (
    <div className="table-scroll">
      <table className="data-table">
        <thead>
          <tr>
            {data.columns.map((c) => (
              <th key={c.key} title={c.description ?? undefined}>
                <bdi>{c.name}</bdi>
                <div className="sheet-meta">
                  {c.kind === "numeric" ? t.number : t.text}
                  {c.missing > 0 && `${locale === "ar" ? "،" : ","} ${t.missingCount(c.missing)}`}
                  {c.origin && `${locale === "ar" ? "،" : ","} ${questionnaireText[locale].added}`}
                </div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.preview.slice(0, rows).map((row, i) => (
            <tr key={i}>
              {row.map((cell, j) => (
                <td key={j}>
                  <bdi>{cell}</bdi>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

const StrayText: React.FC<{ columns: DataColumn[] }> = ({ columns }) => {
  const { locale } = useI18n();
  return columns
    .filter((c) => c.strayText.length > 0)
    .map((c) => (
      <p key={c.key} className="callout callout-warn">
        {dataAnalysisText[locale].strayText(c.name, c.strayText.join(locale === "ar" ? "، " : ", "))}
      </p>
    ));
};

export const DataAnalysisView: React.FC<{ session: ReturnType<typeof useDataAnalysis>; history: ReturnType<typeof useHistory>; planning: Planning; onShowOutputs: () => void }> = ({ session, history, planning, onShowOutputs }) => {
  const { locale } = useI18n();
  const t = dataAnalysisText[locale];
  const q = questionnaireText[locale];
  const more = furtherText[locale];
  const six = sixQuestionsText[locale];
  const classic = classicText[locale];
  const judge = ratersText[locale];
  const {
    data, source, look, form, choices, change, error, setError, busy, setBusy, saved, setSaved, aiDraft, setAiDraft,
    result, fresh, updating, autoUpdate, setAutoUpdate, run, runExample, startOver, lookAt, openLooked, cancelLook, openSheet, openSample,
    offer, restore, forget, fileChanged, autosaved,
    preparation, lostSteps, tab, setTab,
  } = session;
  const { kind, method, completeRows, robust, paired, roles, noAnswer } = choices;
  const [path, setPath] = useState("");
  const [showPublished, setShowPublished] = useState(false);

  const [ai] = useState(loadAiSettings);
  const tableLook = useLook();
  const report = useMemo(() => (result ? buildReport(result, locale) : null), [result, locale]);

  const chooseFile = async () => {
    const file = await pickDataFileDialog(t.openFile);
    if (file) await lookAt(file);
  };

  const locateFile = async () => {
    const file = await pickDataFileDialog(t.openFile);
    if (file) await restore(file);
  };

  const columns = data?.columns ?? [];
  const wordColumns = useMemo(() => (data && !data.joined ? suggestCodings(data, preparation).flatMap((d) => d.columns).length : 0), [data, preparation]);
  const axes = columns.flatMap((c) => {
    const o = c.origin;
    // Axes, and their means of two people; a total has axes behind it instead of items.
    const items = o?.type === "score" || o?.type === "pair" ? o.items : [];
    const range: [number, number] | null = o?.type === "score" ? [o.min, o.max] : null;
    return items.length > 0 && !items[0].startsWith("S") ? [{ key: c.key, name: c.name, items, range }] : [];
  });
  const openControl = api.isTauri() ? (
    <button type="button" className="btn btn-primary" onClick={chooseFile} disabled={busy !== null}>
      <FolderOpen size={16} aria-hidden="true" />
      {busy === "open" ? t.opening : t.openFile}
    </button>
  ) : (
    <form
      className="row-wrap"
      onSubmit={(e) => {
        e.preventDefault();
        lookAt(path);
      }}
    >
      <input className="input" aria-label={t.pathLabel} placeholder={t.pathLabel} value={path} onChange={(e) => setPath(e.target.value)} />
      <button type="submit" className="btn btn-primary" disabled={busy !== null || !path}>
        {t.open}
      </button>
    </form>
  );

  // The answer appears below the form. After Run or an example, the page goes to it; an automatic update leaves the page where it is.
  const answer = useRef<HTMLDivElement | null>(null);
  const goToAnswer = useRef(false);
  const answered = error !== null || (result !== null && fresh);
  useEffect(() => {
    if (!goToAnswer.current || !answered || busy !== null) return;
    goToAnswer.current = false;
    answer.current?.scrollIntoView({ block: "start" });
  }, [answered, busy]);
  const thenShow = (start: () => unknown) => () => {
    goToAnswer.current = true;
    start();
  };

  const errorMessage = error !== null && (
    <p className="callout callout-err" role="alert">
      {explainError(error, locale)}
    </p>
  );
  /** The names of the example's constructs, in the language of the page. */
  const named = (example: Choices): Choices => ({ ...example, constructs: example.constructs.map((c, i) => ({ ...c, name: t.sample.constructs[i] })) });
  const offering = offer !== null && !data && !look;

  /** How saving the data went, shown beside its button on every tab until the data changes. */
  const [savedData, setSavedData] = useState<{ token: string; file?: string; error?: unknown } | null>(null);
  const saveData = async () => {
    if (!data) return;
    const dest = await pickSaveFileDialog(t.saveSpss, `${data.fileName.replace(/\.[^.]+$/, "")}.sav`, "sav", "SPSS");
    if (!dest) return;
    setBusy("save");
    setSavedData(null);
    try {
      await api.saveDataset(data.token, dest);
      setSavedData({ token: data.token, file: dest.split(/[\\/]/).pop() ?? dest });
    } catch (e) {
      setSavedData({ token: data.token, error: e });
    } finally {
      setBusy(null);
    }
  };

  const save = async () => {
    if (!report || !fresh) return;
    const name = `${report.title.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80)}.docx`;
    const dest = await pickSaveFileDialog(t.saveWord, name, "docx");
    if (!dest) return;
    setBusy("save");
    setError(null);
    try {
      const shown = numberTables(report, tableLook);
      await api.exportAnalysisDocx(dest, aiDraft ? { ...shown, paragraphs: [...shown.paragraphs, aiDraft] } : shown, tableLook);
      setSaved(true);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(null);
    }
  };

  /** Fills the form if every choice is one the person could have made. Returns whether it did. */
  const applySuggestion = (s: Suggestion): boolean => {
    const next = KINDS.find((k) => k === s.analysis);
    const allowed = (key: string, list: DataColumn[]) => list.some((c) => c.key === key && c.valid > 0);
    const numeric = columns.filter((c) => c.kind === "numeric");
    const scores = columns.filter((c) => c.origin?.type === "score");
    const needsNumbers = next === "repeated" || next === "correlation" || next === "reliability";
    if (
      !next ||
      (s.outcome !== null && !allowed(s.outcome, next === "association" ? groupOptions(columns, "") : numeric)) ||
      (s.group !== null && !allowed(s.group, groupOptions(columns, s.outcome ?? ""))) ||
      !s.variables.every((v) => allowed(v, next === "item_table" ? scores : needsNumbers ? numeric : columns))
    ) {
      return false;
    }
    // The person reads the filled form and presses Run; a suggestion never starts a calculation.
    startOver();
    change({
      kind: next,
      outcome: s.outcome ?? "",
      group: s.group ?? "",
      chosen: s.variables,
      // Only the person knows whether the same people were measured twice.
      paired: null,
    });
    return true;
  };

  const toggle = (key: string) =>
    change({ chosen: choices.chosen.includes(key) ? choices.chosen.filter((k) => k !== key) : [...choices.chosen, key] });

  const columnSelect = (id: string, label: string, value: string, list: DataColumn[], field: "outcome" | "group") => (
    <div className="da-field">
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      <select id={id} className="select" value={value} onChange={(e) => change({ [field]: e.target.value })}>
        <option value="">{t.choose}</option>
        {list
          .filter((c) => c.valid > 0)
          .map((c) => (
            <option key={c.key} value={c.key}>
              {c.name}
              {c.description ? ` - ${c.description}` : ""}
            </option>
          ))}
      </select>
    </div>
  );

  const analysePanel = (
    <>
      {wordColumns > 0 && (
        <div className="callout callout-info qn-hint">
          <span>{q.wordsFound(wordColumns)}</span>
          <button type="button" className="btn btn-sm" onClick={() => setTab("prepare")}>
            {q.goPrepare}
          </button>
        </div>
      )}
      {data && ai.on && (
        <AiSuggest
          key={data.token}
          settings={ai}
          columns={columns.filter((c) => c.valid > 0)}
          analyses={KINDS.filter((k) => !needsForm(k)).filter((k) => k !== "item_table" || axes.length > 0).map((k) => ({ id: k, purpose: `${t.kinds[k][0]}. ${t.kinds[k][1]}` }))}
          onSuggestion={applySuggestion}
        />
      )}

      {form && (
        <div className="da-setup">
          <section className="sheet">
            <h2 className="sheet-title">{t.step1}</h2>
            <Chooser
              onUse={({ kind: next, set }) => {
                change({ others: [], ...set, kind: next });
                document.querySelector<HTMLInputElement>(`input[name="analysis-kind"][value="${next}"]`)?.focus();
              }}
            />
            <div className="da-kinds" role="radiogroup" aria-label={t.step1}>
              {KINDS.map((k) => (
                <label key={k} className="da-kind">
                  <input type="radio" name="analysis-kind" value={k} checked={kind === k} onChange={() => change({ kind: k, others: [] })} />
                  <span>
                    <strong>{t.kinds[k][0]}</strong>
                    <span className="sheet-meta">{t.kinds[k][1]}</span>
                  </span>
                </label>
              ))}
            </div>
          </section>

          <section className="sheet stack">
            <h2 className="sheet-title">{t.step2}</h2>
            {kind === "item_table" && axes.length === 0 && (
              <div className="row-wrap">
                <span>{q.noAxes}</span>
                <button type="button" className="btn btn-sm" onClick={() => setTab("prepare")}>
                  {q.goPrepare}
                </button>
              </div>
            )}
            {form.numeric.length === 0 && kind !== "descriptives" && kind !== "item_table" && kind !== "association" && kind !== "raters" && kind !== "readers" && kind !== "many_choices" && kind !== "known_number" && kind !== "many_answers" && kind !== "weighted" && kind !== "test_items" && kind !== "answer_map" && kind !== "preferences" && kind !== "choices" && kind !== "recipes" && <p className="callout callout-warn">{t.noNumeric}</p>}
            {form.theories && <TheoryQuestion choices={choices} change={change} />}
            {form.single && columnSelect("da-outcome", form.theories ? theoriesText[locale].outcome : kind === "regression" || kind === "importance" || kind === "nested" || kind === "missing_answers" ? t.pick.outcomeRegression : kind === "logistic" ? classic.logistic.outcome : kind === "association" ? t.pick.first : t.pick.outcomeCompare, form.outcome, form.outcomes, "outcome")}
            {(form.asGroups || kind === "association") &&
              columnSelect("da-group", kind === "association" ? t.pick.second : t.pick.group, form.group, form.groups.filter((c) => !form.theories || c.distinct <= MAX_PARTS), "group")}

            {kind === "raters" && <RatingTaskChoice form={form} choices={choices} change={change} />}
            {kind === "outcomes" && (
              <>
                {columnSelect("da-group", judge.by, form.group, form.groups, "group")}
                <p className="sheet-meta">{judge.byHint}</p>
              </>
            )}
            {form.more && <MoreAbove form={form.more} columns={columns} choices={choices} change={change} />}
            {kind === "logistic" && <EventChoice form={form} choices={choices} change={change} />}
            {kind === "factorial" && <FactorialPicker form={form} choices={choices} change={change} />}
            {kind === "nested" && (
              <>
                {columnSelect("da-group", more.place, form.group, form.groups, "group")}
                <p className="sheet-meta">{form.groups.length > 0 ? more.placeHint : more.noPlaces}</p>
              </>
            )}

            {form.model && <ModelPicker model={form.model} choices={choices} change={change} />}
            {form.structure && <StructurePicker form={form.structure} choices={choices} change={change} axes={axes} />}
            {form.cause && <CauseMapPicker cause={form.cause} columns={columns} change={change} />}

            {form.many && !(kind === "item_table" && axes.length === 0) && (
              <fieldset className="da-field">
                <legend className="field-label">
                  {form.more ? (form.more.task === "twice" ? moreText[locale].twice : form.more.task === "pairs" ? moreText[locale].pairs : moreText[locale].list[form.more.kind]) : kind === "nested" ? more.factors : kind === "growth" ? more.waves : kind === "profiles" ? more.answers : kind === "readers" ? more.judged : form.asRegression ? t.pick.predictors : kind === "reliability" ? t.pick.items : kind === "item_table" ? t.pick.axes : kind === "repeated" ? t.pick.measurements : kind === "answer_signs" ? six.signs.items : kind === "find_factors" ? classic.factors.items : kind === "raters" ? (choices.rating === "experts" ? judge.items : judge.judges) : kind === "outcomes" ? judge.results : t.pick.variables}
                </legend>
                {form.theories && <p className="sheet-meta">{theoriesText[locale].factorListHint}</p>}
                {kind === "find_factors" && <p className="sheet-meta">{classic.factors.hint}</p>}
                {kind === "raters" && choices.rating !== "experts" && <p className="sheet-meta">{judge.judgesHint}</p>}
                {kind === "outcomes" && <p className="sheet-meta">{judge.resultsHint}</p>}
                {form.more && (
                  <>
                    {moreText[locale].hint[form.more.kind] && <p className="sheet-meta">{moreText[locale].hint[form.more.kind]}</p>}
                    <p className="sheet-meta">{form.more.tooMany ? moreText[locale].tooMany(form.more.most) : form.more.exact ? moreText[locale].exactly(form.more.exact) : moreText[locale].least(form.more.least)}</p>
                  </>
                )}
                {kind === "importance" && <p className="sheet-meta">{six.sharesLimit(MAX_SHARES)}</p>}
                {kind === "answer_signs" && (
                  <>
                    <p className="sheet-meta">{six.signs.hint(MIN_SIGN_ITEMS)}</p>
                    {axes.length > 0 ? (
                      <button type="button" className="btn btn-sm" onClick={() => change({ chosen: axes.flatMap((a) => a.items.map((i) => questionOf(i, form.options))) })}>
                        {six.signs.allAxes}
                      </button>
                    ) : (
                      <p className="sheet-meta">{six.signs.axesHint}</p>
                    )}
                  </>
                )}
                {(kind === "reliability" || (kind === "steadiness" && form.more?.task === "once")) && axes.length > 0 && (
                  <div className="row-wrap sheet-meta">
                    <span>{q.pickAxis}</span>
                    {axes.map((a) => (
                      <button key={a.key} type="button" className="btn btn-sm" onClick={() => change({ chosen: a.items })}>
                        {a.name}
                      </button>
                    ))}
                  </div>
                )}
                <div className="row-wrap sheet-meta">
                  <span>{t.selected(form.variables.length)}</span>
                  {!form.asRegression && (
                    <button type="button" className="btn btn-sm" onClick={() => change({ chosen: form.options.map((c) => c.key) })}>
                      {t.selectAll}
                    </button>
                  )}
                  <button type="button" className="btn btn-sm" onClick={() => change({ chosen: [] })}>
                    {t.clear}
                  </button>
                </div>
                <div className="da-columns">
                  {form.options.map((c) => (
                    <label key={c.key} className="da-check">
                      <input type="checkbox" checked={form.variables.includes(c.key)} onChange={() => toggle(c.key)} />
                      <span>
                        <bdi>{c.name}</bdi>
                        {(kind === "repeated" || kind === "growth" || kind === "mixed_design" || form.more?.task === "twice") && form.variables.includes(c.key) && <span className="sheet-meta"> ({form.variables.indexOf(c.key) + 1})</span>}
                        {c.description && <span className="sheet-meta"> {c.description}</span>}
                      </span>
                    </label>
                  ))}
                </div>
                {kind !== "item_table" && kind !== "many_choices" && kind !== "test_items" && form.more?.task !== "pairs" && !(kind === "raters" && ["names", "experts"].includes(choices.rating)) && columns.some((c) => c.kind === "text" && c.key !== form.outcome && c.key !== form.group && !form.listed.includes(c)) && <p className="sheet-meta">{t.textHidden}</p>}
              </fieldset>
            )}

            {kind === "raters" && <AcceptedAnswers form={form} choices={choices} change={change} />}
            {form.more && <MoreBelow form={form.more} columns={columns} choices={choices} change={change} />}
            {kind === "find_factors" && <FactoringPicker form={form} choices={choices} change={change} />}

            {form.further && <FurtherPicker kind={kind as FurtherKind} form={form.further} variables={form.variables} columns={columns} choices={choices} change={change} />}

            {kind === "correlation" && (
              <div className="da-field">
                <label className="field-label" htmlFor="da-method">
                  {t.method}
                </label>
                <select id="da-method" className="select" value={method} onChange={(e) => change({ method: e.target.value as CorrelationMethod })}>
                  <option value="pearson">{t.pearson}</option>
                  <option value="spearman">{t.spearman}</option>
                </select>
                <label className="da-check">
                  <input type="checkbox" checked={completeRows} onChange={(e) => change({ completeRows: e.target.checked })} />
                  <span>{t.completeRows}</span>
                </label>
              </div>
            )}

            {kind === "outcomes" && (
              <label className="da-check">
                <input type="checkbox" checked={completeRows} onChange={(e) => change({ completeRows: e.target.checked })} />
                <span>{t.completeRows}</span>
              </label>
            )}

            {kind === "regression" && (
              <div className="stack" style={{ gap: 4 }}>
                <label className="da-check">
                  <input type="checkbox" checked={robust} aria-describedby="da-robust" onChange={(e) => change({ robust: e.target.checked })} />
                  <span>{t.robust}</span>
                </label>
                <span id="da-robust" className="sheet-meta">{t.robustHelp}</span>
              </div>
            )}

            {form.asGroups && form.outcome && form.group && (
              <fieldset className="da-question">
                <legend>{t.pairedQuestion}</legend>
                {[false, true].map((v) => (
                  <label key={String(v)} className="da-check">
                    <input type="radio" name="da-paired" checked={paired === v} onChange={() => change({ paired: v })} />
                    <span>{v ? t.pairedYes : t.pairedNo}</span>
                  </label>
                ))}
                {paired && (
                  <div className="callout callout-info qn-hint">
                    <span>{t.pairedStop}</span>
                    <button type="button" className="btn btn-sm" onClick={() => change({ kind: "repeated" })}>
                      {t.pairedGo}
                    </button>
                  </div>
                )}
              </fieldset>
            )}

            {form.maybeTwice && (
              <fieldset className="da-question">
                <legend>{t.twiceQuestion}</legend>
                {[false, true].map((v) => (
                  <label key={String(v)} className="da-check">
                    <input type="radio" name="da-twice" checked={choices.askedTwice === v} onChange={() => change({ askedTwice: v })} />
                    <span>{v ? t.twiceYes : t.twiceNo}</span>
                  </label>
                ))}
              </fieldset>
            )}

            {((kind === "compare_groups" && form.group && !paired) || kind === "repeated") && (
              <fieldset className="da-question">
                <legend>{t.compareBy}</legend>
                {[false, true].map((v) => (
                  <label key={String(v)} className="da-check">
                    <input type="radio" name="da-ranks" checked={choices.ranks === v} onChange={() => change({ ranks: v })} />
                    <span>
                      {v ? t.ranks : t.averages}
                      <span className="sheet-meta"> {v ? t.ranksHint : t.averagesHint}</span>
                    </span>
                  </label>
                ))}
                {kind === "compare_groups" && !choices.ranks && form.threeGroups && (
                  <label className="da-check">
                    <input type="checkbox" checked={choices.scheffe} onChange={(e) => change({ scheffe: e.target.checked })} />
                    <span>{t.scheffe}</span>
                  </label>
                )}
              </fieldset>
            )}

            {asksWhatMatters(choices) && (form.outcome || form.variables.length > 1) && !(kind === "compare_groups" && paired) && (
              <div className="stack" style={{ gap: 4 }}>
                <label className="ask-part">
                  <span>{kind === "correlation" ? six.mattersR : six.matters}</span>
                  <input className="input ask-number" type="number" step="any" min="0" dir="ltr" value={choices.matters} aria-describedby="da-matters" onChange={(e) => change({ matters: e.target.value })} />
                </label>
                <span id="da-matters" className="sheet-meta">{six.mattersHelp}</span>
                {form.matters === "wrong" && <span role="status">{kind === "correlation" ? six.mattersWrongR : six.mattersWrong}</span>}
              </div>
            )}

            {form.askRole.length > 0 && (
              <fieldset className="da-question">
                <legend>{t.codeQuestion}</legend>
                <p className="sheet-meta">{t.codeHint}</p>
                {form.askRole.length > 1 && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => change({ roles: { ...roles, ...Object.fromEntries(form.askRole.map((c) => [c.key, "amount" as Role])) } })}
                  >
                    {t.allAmounts}
                  </button>
                )}
                {form.askRole.map((c) => (
                  <div key={c.key} className="da-role" role="radiogroup" aria-label={c.name}>
                    <bdi>{c.name}</bdi>
                    {(["amount", "code"] as Role[]).map((role) => (
                      <label key={role} className="da-check">
                        <input
                          type="radio"
                          name={`da-role-${c.key}`}
                          checked={roles[c.key] === role}
                          onChange={() => change({ roles: { ...roles, [c.key]: role } })}
                        />
                        <span>{t[role]}</span>
                      </label>
                    ))}
                  </div>
                ))}
              </fieldset>
            )}

            {form.suspects.length > 0 && (
              <fieldset className="da-question">
                <legend>{t.missingQuestion}</legend>
                {form.suspects.map((s) => (
                  <label key={s.id} className="da-check">
                    <input
                      type="checkbox"
                      checked={noAnswer[s.id] ?? false}
                      onChange={(e) => change({ noAnswer: { ...noAnswer, [s.id]: e.target.checked } })}
                    />
                    <span>{t.missingItem(s.column.name, `\u2066${s.value}\u2069`)}</span>
                  </label>
                ))}
              </fieldset>
            )}

            {form.theories && <TheoryPicker form={form.theories} choices={choices} change={change} />}

            <div className="row-wrap da-run">
              <button type="button" className="btn btn-primary" onClick={thenShow(run)} disabled={busy !== null || !form.request}>
                <Play size={15} aria-hidden="true" />
                {busy === "run" ? t.running : t.run}
              </button>
              <label className="da-check">
                <input type="checkbox" checked={autoUpdate} onChange={(e) => setAutoUpdate(e.target.checked)} />
                <span>{t.auto.label}</span>
              </label>
            </div>
          </section>
        </div>
      )}

      <div ref={answer}>{errorMessage}</div>

      {report && (
        <section className={`sheet stack${fresh ? "" : " da-stale"}`} aria-label={t.result} aria-busy={!fresh}>
          <div className="sheet-header da-result-header">
            <h2 className="sheet-title">{report.title}</h2>
            <div className="row-wrap">
              <span role="status">{updating ? t.auto.updating : saved ? t.saved : ""}</span>
              {api.isTauri() && (
                <button type="button" className="btn" onClick={save} disabled={busy !== null || !fresh}>
                  <FileDown size={15} aria-hidden="true" />
                  {t.saveWord}
                </button>
              )}
            </div>
          </div>
          <p className="row-wrap sheet-meta">
            {outputsText[locale].kept}
            <button type="button" className="btn btn-sm" onClick={onShowOutputs}>
              {outputsText[locale].show}
            </button>
          </p>
          <ReportBody report={report} />
        </section>
      )}

      {result?.analysis === "regression" && result.factors && result.factors.length > 0 && <AskPanel factors={result.factors} result={result} session={session} />}
      {result?.analysis === "regression" && <CheckupPanel session={session} />}
      {result?.analysis === "regression" && <PredictPanel session={session} />}
      {result && canShake(result) && <ShakePanel key={`shake${result.ranAt}`} result={result} session={session} />}
      {result?.analysis === "find_factors" && <FoundAxesPanel key={`axes${result.ranAt}`} result={result} session={session} />}
      {result?.analysis === "answer_signs" && <SignsPanel key={result.ranAt} result={result} session={session} />}

      {report && result && fresh && ai.on && (
        <AiResult
          key={`${result.ranAt}:${locale}`}
          settings={ai}
          result={resultForAi(report, result.fileName)}
          included={aiDraft}
          onInclude={(text) => {
            setAiDraft(text);
            setSaved(false);
          }}
        />
      )}
    </>
  );

  const header = (
    <div className="page-header">
      <div>
        <h1 className="page-title">{t.title}</h1>
        <p className="page-subtitle">{t.subtitle}</p>
      </div>
      {!look && (
        <div className="page-actions">
          <button type="button" className="btn" onClick={() => setShowPublished(!showPublished)}>
            <BookOpen size={15} aria-hidden="true" />
            {showPublished ? six.published.back : six.published.open}
          </button>
          {data && !showPublished && api.isTauri() && (
            <button type="button" className="btn" onClick={chooseFile} disabled={busy !== null}>
              <FolderOpen size={15} aria-hidden="true" />
              {t.openAnother}
            </button>
          )}
        </div>
      )}
    </div>
  );

  if (showPublished && !look) {
    return (
      <div className="stack stack-page">
        {header}
        <PublishedPanel session={session} onShowOutputs={onShowOutputs} />
      </div>
    );
  }

  return (
    <div className="stack stack-page">
      {header}

      {offering && (
        <section className="sheet da-open" aria-label={t.work.title}>
          <h2 className="sheet-title">{t.work.title}</h2>
          <p>
            <bdi>{offer.fileName}</bdi>
            <span className="sheet-meta">
              {" "}
              {new Date(offer.savedAt).toLocaleString(locale === "ar" ? "ar-EG-u-nu-latn" : "en-GB", { dateStyle: "medium", timeStyle: "short" })}
            </span>
          </p>
          {errorMessage}
          <div className="row-wrap">
            <button type="button" className="btn btn-primary" onClick={() => restore()} disabled={busy !== null}>
              {busy === "open" ? t.opening : t.work.resume}
            </button>
            {error !== null && offer.source.type === "file" && api.isTauri() && (
              <button type="button" className="btn" onClick={locateFile} disabled={busy !== null}>
                {t.work.locate}
              </button>
            )}
            <button type="button" className="btn" onClick={forget} disabled={busy !== null}>
              {t.work.forget}
            </button>
          </div>
          <p className="sheet-meta">{t.work.note}</p>
        </section>
      )}

      {!data && !look && (
        <section className="sheet da-open">
          {openControl}
          <p className="sheet-meta">{t.openHint}</p>
          <button type="button" className="btn" onClick={() => openSample(locale)} disabled={busy !== null}>
            <FlaskConical size={15} aria-hidden="true" />
            {t.sample.open}
          </button>
          <p className="sheet-meta">{t.sample.hint}</p>
        </section>
      )}

      {look && (
        <section className="sheet stack" aria-label={t.look.title}>
          <h2 className="sheet-title">{t.look.title}</h2>
          <p>
            <strong>
              <bdi>{look.summary.fileName}</bdi>
            </strong>{" "}
            <span className="sheet-meta">{t.fileFacts(look.summary.rows, look.summary.columns.length)}</span>
          </p>
          <div className="da-look">
            <DataTable data={look.summary} rows={LOOK_ROWS} />
          </div>
          <StrayText columns={look.summary.columns} />
          <div className="row-wrap">
            {look.summary.sheets.length > 1 && (
              <label className="row-wrap sheet-meta">
                {t.sheet}
                <select className="select" value={look.summary.sheet ?? ""} disabled={busy !== null} onChange={(e) => lookAt(look.path, e.target.value)}>
                  {look.summary.sheets.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
            )}
            {look.summary.encoding && (
              <label className="row-wrap sheet-meta">
                {t.look.letters}
                <select
                  className="select"
                  value={look.summary.encoding}
                  disabled={busy !== null}
                  onChange={(e) => lookAt(look.path, null, e.target.value)}
                >
                  {[...new Set([...Object.keys(t.look.encodings), look.summary.encoding])].map((e) => (
                    <option key={e} value={e}>
                      {t.look.encodings[e] ?? e}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          <div className="row-wrap">
            <strong>{look.summary.encoding ? t.look.question : t.look.questionPlain}</strong>
            <button type="button" className="btn btn-primary" onClick={openLooked} disabled={busy !== null}>
              {busy === "open" ? t.opening : t.look.use}
            </button>
            <button type="button" className="btn" onClick={cancelLook} disabled={busy !== null}>
              {t.look.cancel}
            </button>
          </div>
        </section>
      )}

      {data && !look && (
        <section className="sheet">
          <div className="row-wrap">
            <strong>
              <bdi>{data.fileName}</bdi>
            </strong>
            <span className="sheet-meta">{t.fileFacts(data.rows, fileColumnNames(data).length)}</span>
            {autosaved && <span className="sheet-meta">{t.work.saved}</span>}
            {data.sheets.length > 1 && (
              <label className="row-wrap sheet-meta">
                {t.sheet}
                <select className="select" value={data.sheet ?? ""} disabled={busy !== null} onChange={(e) => openSheet(e.target.value)}>
                  {data.sheets.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
            )}
            {api.isTauri() && (
              <button type="button" className="btn btn-sm" onClick={saveData} disabled={busy !== null}>
                <FileDown size={14} aria-hidden="true" />
                {t.saveSpss}
              </button>
            )}
          </div>
          {savedData?.token === data.token &&
            (savedData.file ? (
              <p className="sheet-meta" role="status">
                {t.savedSpss(`\u2068${savedData.file}\u2069`)}
              </p>
            ) : (
              <p className="callout callout-err" role="alert">
                {explainError(savedData.error, locale)}
              </p>
            ))}
          {source?.type === "sample" && <p className="callout callout-warn">{t.sample.notice}</p>}
          {fileChanged && <p className="callout callout-warn">{t.work.changed}</p>}
          {lostSteps > 0 && <p className="callout callout-warn">{q.lost(lostSteps)}</p>}
          <StrayText columns={columns} />
          <details className="da-preview">
            <summary>{t.showData}</summary>
            <DataTable data={data} rows={data.preview.length} />
            <p className="sheet-meta">{t.previewNote(data.preview.length)}</p>
          </details>
          {source?.type === "sample" && (
            <div className="da-examples" role="group" aria-label={t.sample.questions}>
              <span>{t.sample.questions}</span>
              {EXAMPLES.map((x) => (
                <button key={x.id} type="button" className="btn btn-sm" disabled={busy !== null} onClick={thenShow(() => runExample(named(x.choices)))}>
                  {t.sample.examples[x.id]}
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {data && !look && (
        <PageTabs<DataTab>
          label={q.tabsLabel}
          tabs={[...(["check", "prepare", "analyse"] as const).map((id) => ({ id, label: q.tabs[id] })), { id: "history" as const, label: historyText[locale].tab }]}
          current={tab}
          onSelect={setTab}
        >
          {tab === "check" && <DataCheckPanel key={data.fileName} session={session} />}
          {tab === "prepare" && <PreparePanel session={session} planning={planning} />}
          {tab === "history" && <HistoryPanel session={session} history={history} />}
          {tab === "analyse" && <div className="stack stack-page">{analysePanel}</div>}
        </PageTabs>
      )}

      {(!data || look) && <div>{!offering && errorMessage}</div>}
    </div>
  );
};
