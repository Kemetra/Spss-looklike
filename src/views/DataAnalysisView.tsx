import React, { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, BookOpen, ChartColumn, ChevronDown, Copy, FileDown, FlaskConical, FolderOpen, Layers, Play, Rows3, Waypoints } from "lucide-react";
import { loadAiSettings } from "../ai";
import { api, pickDataFileDialog } from "../api/client";
import { AiResult } from "../components/AiResult";
import { PageTabs } from "../components/PageTabs";
import type { Opened } from "./notHere";
import { AiPlanForm, PlanCard } from "./PlanPanel";
import type { PlanSession } from "./usePlan";
import { NumberQuestions, PairedQuestion, TwiceQuestion } from "./StepQuestions";
import { Chooser } from "../components/Chooser";
import { WorkPanes, keep, read } from "../components/WorkPanes";
import { ResultWorkspace, type ResultTool, type ResultView } from "./ResultWorkspace";
import { RCodePanel } from "./RCodePanel";
import { aiText } from "../i18n/ai";
import { rCodeText } from "../i18n/rCode";
import { CataloguePanel, GuideFacts } from "./CataloguePanel";
import { rememberKind, type Kind } from "./catalogue";
import { GUIDE } from "./catalogueGuide";
import { draftLines, titleOf } from "./outputExport";
import { asHandedIn, withPlanLine, withoutPeople } from "./publication";
import { openEntry } from "./dataShelf";
import type { useOutputs } from "./useOutputs";
import { AskPanel } from "./AskPanel";
import { PredictPanel } from "./PredictPanel";
import { CheckupPanel } from "./CheckupPanel";
import { EventChoice, FactorialPicker, FactoringPicker } from "./ClassicPicker";
import { ApartPicker } from "./ApartPicker";
import { DetailsPicker } from "./DetailsPicker";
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
import { ColumnList } from "../components/ColumnList";
import { DotColumn } from "../components/DotColumn";
import { QuestionSentence } from "../components/QuestionSentence";
import { ColumnOptions } from "../components/ColumnOptions";
import { ColumnTray } from "../components/ColumnTray";
import type { DropPlace, DropPlaces } from "../components/useColumnDrag";
import { NextSteps } from "../components/NextSteps";
import { DataFiles, takeOut, useDataActs } from "../components/DataFiles";
import { DesignFit, DesignQuestion } from "../components/DesignQuestion";
import { sheetSays } from "./sheetDesign";
import { ChangesNote, FileNotes, NamesNote, NamesRow, PracticeNotice, TurnRound, columnLetters, isSpss } from "../components/FileNotes";
import { Mixed } from "../components/Mixed";
import { NewerFile } from "../components/NewerFile";
import { OtherNamesPanel } from "../components/OtherNamesPanel";
import { measurementsText } from "../i18n/measurements";
import type { Left } from "./measurements";
import { MOST_GROUPS } from "./moreChoices";
import { MeasurementsPanel } from "./MeasurementsPanel";
import { dataFilesText } from "../i18n/dataFiles";
import { importText } from "../i18n/import";
import { oldFileText } from "../i18n/oldFile";
import { NEW_CHAPTER, isLinked } from "./chapter";
import { haveOfPairs } from "./chapterNeeds";
import { planLine } from "./chapterPlan";
import { entryOf } from "./outputs";
import { usePlansNow } from "./plansNow";
import type { StepGoal, StepPage } from "./nextSteps";
import "../styles/ease.css";
import { FoundAxesPanel } from "./FoundAxesPanel";
import { FilterNotice } from "./ScoresInFile";
import { isDoubtful, scoresToTake } from "./foundScores";
import { MoreAbove, MoreBelow } from "./MorePicker";
import { moreText } from "../i18n/more";
import { AcceptedAnswers, RatingTaskChoice } from "./RatersPicker";
import { classicText } from "../i18n/classicAnalyses";
import { furtherText } from "../i18n/further";
import { sixQuestionsText } from "../i18n/sixQuestions";
import { studyDesignText } from "../i18n/studyDesign";
import { theoriesText } from "../i18n/theories";
import { questionnaireText } from "../i18n/questionnaire";
import { outputsText } from "../i18n/outputs";
import { numberTables, useLook } from "../look";
import type { CorrelationMethod, DataColumn, DatasetSummary, Preparation } from "../types/dataAnalysis";
import { EXAMPLES, MAX_SHARES, MIN_SIGN_ITEMS, NO_PREPARATION, asksWhatMatters, fileColumnNames, halvesOf, madeFirst, questionOf, type Choices, type FurtherKind } from "./analysisChoices";
import { buildReport } from "./analysisReport";
import { HistoryPanel } from "./HistoryPanel";
import { useDataToday } from "./filesNow";
import type { useHistory } from "./useHistory";
import { historyText } from "../i18n/history";
import { DataCheckPanel } from "./DataCheckPanel";
import { ColumnLookPanel } from "./ColumnLookPanel";
import { DataTable } from "./DataTable";
import { PairsTemplate } from "./PairsTemplate";
import { PreparePanel } from "./PreparePanel";
import { suggestAxes, suggestCodings } from "./questionnaire";
import { fileNowText, sayDecided } from "../i18n/fileNow";
import { mendsText, quoted, shortList } from "../i18n/mends";
import { repeatText } from "../i18n/repeat";
import { nameable, strayWords } from "./mends";
import type { Planning } from "./usePlanning";
import type { DataTab, useDataAnalysis } from "./useDataAnalysis";
import "../styles/data-analysis.css";
import "../styles/diagram.css";
import "../styles/questionnaire.css";
import "../styles/data-page.css";
import { saveReports } from "./saveReports";
import { tickQuestions } from "./tickQuestions";
import type { AnalysisItem } from "./outputs";
import { useItemsShown, useReport, useThesisFiles } from "./thesisFiles";
import { sayIn, translated } from "./thesisWords";
import { questionOf as sentenceOf } from "./questionSentence";
import { stillToDo } from "./stillToDo";
import { lastPlace } from "./lastPlace";
import { isBlank } from "./analysisChoices";
import { fitOf } from "./studyDesign";
import { resultForAi } from "./resultsForAi";
import { isolated } from "../i18n/direction";
import { SavedFiles } from "../components/SavedFiles";
import { WaysNote } from "../components/WaysNote";
import { useOneSave } from "../oneSave";
import { StopCalculation, StoppedNote } from "../components/StopCalculation";

const LOOK_ROWS = 8;
type ToolTab = "ask" | "checkup" | "predict" | "shake" | "axes" | "without" | "code";
type ResultTab = ResultView | ToolTab;

/** Some begin with the answer, others with the tables, and each finds the next result the same way. */
const READ_KEY = "thesis-studio-result-view";
const wayToRead = (): ResultTab => (read(READ_KEY) === "details" ? "details" : "result");

/** More columns with words among their numbers than this are named in one line. */
const MANY_STRAYS = 3;

/** `onMend`: the way to where the person says what the words mean, once the file is open. */
const StrayText: React.FC<{ columns: DataColumn[]; preparation?: Preparation; onMend?: (column: string) => void; turn?: React.ReactNode }> = ({ columns, preparation, onMend, turn }) => {
  const { locale } = useI18n();
  const t = dataAnalysisText[locale];
  const canMend = (c: DataColumn) => strayWords(c, preparation ?? NO_PREPARATION).length > 0;
  const load = importText[locale];
  const words = (c: DataColumn) => c.strayText.slice(0, 3).map((s) => isolated(s.text, locale)).join(locale === "ar" ? "، " : ", ");
  const [mendable, others] = [columns.filter(canMend), columns.filter((c) => c.strayText.length > 0 && !canMend(c))];
  const many = mendable.length + others.length > MANY_STRAYS;
  const sentences = columns.flatMap((c) => [
    ...(others.includes(c) && !many ? [t.strayText(c.name, words(c))] : []),
    ...(c.doubtfulNumber ? [t.doubtfulNumber(c.name, c.doubtfulNumber.text, String(c.doubtfulNumber.value))] : []),
  ]);
  const all = [...mendable, ...others];
  return (
    <>
      {many && turn && all.length * 2 > columns.length && (
        <div className="callout callout-warn row-wrap">
          <span>{load.maybeOnItsSide}</span>
          {turn}
        </div>
      )}
      {many && (
        <div className="callout callout-warn row-wrap">
          <span>{(onMend ? load.strayMany : load.strayManyLater)(all.length, load.names(all.map((c) => isolated(c.name, locale))))}</span>
          {onMend && mendable.length > 0 && (
            <button type="button" className="btn btn-sm" onClick={() => onMend(mendable[0].key)}>
              {mendsText[locale].goThere}
            </button>
          )}
        </div>
      )}
      {!many && mendable.map((c) => (
        <div key={c.key} className="callout callout-warn row-wrap">
          <span>{onMend ? t.strayWords(c.name, words(c)) : t.strayLater(c.name, words(c))}</span>
          {onMend && (
            <button type="button" className="btn btn-sm" onClick={() => onMend(c.key)} aria-label={`${mendsText[locale].goThere}: ${c.name}`}>
              {mendsText[locale].goThere}
            </button>
          )}
        </div>
      ))}
      {sentences.map((s) => (
        <p key={s} className="callout callout-warn">
          {s}
        </p>
      ))}
    </>
  );
};

/** The place of the result, before there is one: the answers of the columns in the question, or what the analysis needs, gives and assumes. */
const BeforeResult: React.FC<{ kind: Choices["kind"]; /** The columns that stand in the question already. */ asked: DataColumn[] }> = ({ kind, asked }) => {
  const { tx } = useI18n();
  if (asked.length > 0) {
    return (
      <section className="before-dots" aria-label={tx("The answers before the analysis", "الإجابات قبل التحليل")}>
        {asked.map((c) => (
          <DotColumn key={c.key} column={c} />
        ))}
      </section>
    );
  }
  return (
    <div className="an-before">
      {kind in GUIDE && <GuideFacts kind={kind as Kind} />}
      <p className="sheet-meta">{tx("Choose the columns, then press Run. The result appears here.", "اختر الأعمدة ثم شغّل التحليل، وستظهر النتيجة هنا.")}</p>
    </div>
  );
};

export const DataAnalysisView: React.FC<{ session: ReturnType<typeof useDataAnalysis>; history: ReturnType<typeof useHistory>; planning: Planning; /** The saved results, where the R code of the one on the page comes from, and the data files of the thesis. */ outputs: ReturnType<typeof useOutputs>; /** Begins with the questions that lead to an analysis. */ startChooser?: boolean; /** How to get R, while it is missing. */ rSetup?: React.ReactNode; onChooseAnalysis: () => void; /** Saves the open data as a file for SPSS. */ onSaveData: () => void; onShowOutputs: () => void; onPage: (page: StepPage) => void; /** The thesis map, which reads the axes from the questionnaire file. */ onMap: () => void; /** The map has a plan or hypotheses already, so nothing is pasted there. */ isMapBegun?: boolean; /** Analyses that the assistant or Claude proposed. */ plan: PlanSession; onShowResult: (id: string) => void }> = ({ session, plan, onShowResult, history, planning, outputs, startChooser, rSetup, onChooseAnalysis, onSaveData, onShowOutputs, onPage, onMap, isMapBegun = false }) => {
  const { locale, tx, dir } = useI18n();
  const Forward = dir === "rtl" ? ArrowLeft : ArrowRight;
  const t = dataAnalysisText[locale];
  const q = questionnaireText[locale];
  const more = furtherText[locale];
  const six = sixQuestionsText[locale];
  const classic = classicText[locale];
  const judge = ratersText[locale];
  const {
    data, source, look, form, choices, change, error, setError, busy, setBusy, saved, setSaved, aiDraft, setAiDraft,
    result, fresh, updating, autoUpdate, setAutoUpdate, run, runExample, startOver, lookAt, turnRound, openLooked, cancelLook, openSheet, openSample,
    offer, restore, forget, fileChanged, autosaved,
    preparation, prepareWith, lostSteps, tab, setTab, picking, setPicking, guiding, setGuiding,
  } = session;
  const { kind, method, completeRows, robust } = choices;
  const paired = form ? form.paired : choices.paired;
  const { items, chapter, liveId } = outputs;
  const load = importText[locale];
  const before = oldFileText[locale];
  /** The column whose words the person wants to give a meaning. */
  const [goTo, setGoTo] = useState<{ column: string } | null>(null);
  const acts = useDataActs(session, outputs);
  const entry = openEntry(outputs.shelf);
  const [path, setPath] = useState("");
  const [showPublished, setShowPublished] = useState(false);
  // Another kind of analysis begins with its own result, in the way that the person reads. Who comes back to a result finds the tab that was open.
  const [openTab, setOpenTab] = useState(lastPlace.tab);
  // Another file or thesis begins anew, also while this page stays open.
  const resultTab = openTab !== null && openTab === lastPlace.tab && openTab.kind === kind ? (openTab.id as ResultTab) : wayToRead();
  const setResultTab = (id: ResultTab) => {
    lastPlace.tab = { kind, id };
    setOpenTab(lastPlace.tab);
  };
  const showView = (to: ResultTab) => {
    if (to === "result" || to === "details") keep(READ_KEY, to);
    setResultTab(to);
  };
  /** The list or the work of one analysis: a new page begins at its top. */
  const page = useRef<HTMLDivElement | null>(null);
  // Braces: a new Chromium answers scrollTo with a promise, which is no clean-up for an effect.
  const moved = useRef(false);
  useEffect(() => {
    page.current?.parentElement?.scrollTo?.({ top: 0 });
    // The button that was pressed is gone, so the keyboard and the reader go on from the new title.
    if (moved.current && (!document.activeElement || document.activeElement === document.body)) {
      const title = page.current?.querySelector<HTMLElement>("h1, h2");
      title?.setAttribute("tabindex", "-1");
      title?.focus({ preventScroll: true });
    }
    moved.current = true;
  }, [picking, tab]);

  /** The choices that few people need. */
  const [moreOpen, setMoreOpen] = useState(false);
  /** Why the assistant chose the analysis that is open. */
  const [advice, setAdvice] = useState<string | null>(null);
  const [ai] = useState(loadAiSettings);
  const tableLook = useLook();
  const plans = usePlansNow();
  const report = useReport(result);
  /** The result with the names of the screen, as the list keeps one. */
  const asItem = useItemsShown(useMemo((): AnalysisItem[] => (result ? [{ id: "", kind: "analysis", title: null, addedAt: "", result, aiDraft: null, made: null }] : []), [result])) as AnalysisItem[];
  const files = useThesisFiles();

  const chooseFile = async () => {
    const file = await pickDataFileDialog(t.openFile);
    if (file) await lookAt(file);
  };

  const locateFile = async () => {
    const file = await pickDataFileDialog(t.openFile);
    if (file) await restore(file);
  };

  const columns = data?.columns ?? [];
  const halves = useMemo(() => (data ? halvesOf(data) : []), [data]);
  const ticks = useMemo(() => tickQuestions(data?.columns ?? []), [data]);
  const worded = useMemo(() => (data && !data.joined ? suggestCodings(data, preparation).flatMap((d) => d.columns) : []), [data, preparation]);
  const wordColumns = worded.length;
  const axesInNames = useMemo(() => (data && !data.joined ? suggestAxes(data, preparation).length : 0), [data, preparation]);
  /** What somebody calculated in the file before it came here. */
  const waiting = useMemo(() => (data && !data.joined ? scoresToTake(data, preparation) : []), [data, preparation]);
  const doubtful = waiting.filter((s) => isDoubtful(s.score));
  /** What the questionnaire still needs before its scores can be analysed. */
  const toPrepare = wordColumns > 0 ? { label: q.goPrepare, why: load.words(wordColumns) } : waiting.length > 0 ? { label: load.goAxes, why: before.goWhy(waiting.length) } : axesInNames > 0 ? { label: load.goAxes, why: load.axes(axesInNames) } : null;
  /** Someone who looks through new answers came for the results from before them. */
  const { old, again: calculate } = useDataToday();
  const again = old.length > 0 ? calculate : null;
  /** The part of the questionnaire's page that comes next; a new object for each press. */
  const [part, setHere] = useState(lastPlace.going);
  /** From an analysis this is another page, which begins anew. */
  const setPart = (to: NonNullable<typeof part>) => setHere((lastPlace.going = to));
  useEffect(() => {
    lastPlace.going = null;
    const place = part && document.getElementById(part.id);
    place?.scrollIntoView?.({ block: "start" });
    place?.focus({ preventScroll: true });
  }, [part]);
  const goJoin = () => {
    setTab("prepare");
    setPart({ id: "qn-join" });
  };
  const goPrepare = () => {
    setTab("prepare");
    // The right analysis depends on how the answers were collected, so nobody is led past that question.
    setPart({ id: !preparation.design ? "qn-design" : wordColumns > 0 ? "qn-coding" : "qn-axes" });
  };
  /** A question was begun and left open, for example to prepare its columns. The way on leads back to it, and says so. */
  const isLeftOpen = !picking && result === null && !isBlank(choices);
  const toAnalysis = isLeftOpen ? tx("Back to your question", "ارجع إلى سؤالك") : tx("Choose the analysis", "اختر التحليل");
  const checkFirst = tx("Or check and prepare the data below first.", "أو راجع البيانات وجهّزها أولًا من الأسفل.");
  /** Nothing was done with the file yet, so the two ways to begin stand side by side. */
  const isNewFile = data !== null && items.length === 0 && result === null && !data.joined && !isLeftOpen;
  const axes = columns.flatMap((c) => {
    const o = c.origin;
    // Axes, and their means of two people; a total has axes behind it instead of items.
    const items = o?.type === "score" || o?.type === "pair" ? o.items : [];
    const range: [number, number] | null = o?.type === "score" ? [o.min, o.max] : null;
    return items.length > 0 && !items[0].startsWith("S") ? [{ key: c.key, name: c.name, items, range }] : [];
  });
  // How far their answers may go is not known from a name, so nothing is said about it.
  const found = useMemo(() => {
    // The items of a construct count as they are, so only a score without turned items can lend its own.
    const held = waiting.filter((s) => !s.score.ofScores && s.axis.reversed.length === 0).map((s) => s.axis);
    return data ? [...held, ...suggestAxes(data, preparation)].map(({ name, items }) => ({ name, items, range: null })) : [];
  }, [data, preparation, waiting]);
  /** The way to read a table on its other side, for a file that is no SPSS file. */
  const turnOf = (path: string, summary: DatasetSummary) => !isSpss(summary.fileName) && !summary.reading?.turned && <TurnRound summary={summary} path={path} busy={busy !== null} turnRound={turnRound} />;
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

  // The answer appears beside the form, or below it in a narrow window. After Run or an example, the page goes to it; an automatic update leaves the page where it is.
  const answer = useRef<HTMLDivElement | null>(null);
  const goToAnswer = useRef(false);
  const answered = error !== null || (result !== null && fresh);
  useEffect(() => {
    if (!goToAnswer.current || !answered || busy !== null) return;
    goToAnswer.current = false;
    // Beside the choices the answer is in sight already. Under them, the page goes to it.
    const top = answer.current?.getBoundingClientRect().top ?? 0;
    if (top < 0 || top > window.innerHeight / 2) answer.current?.scrollIntoView({ block: "start" });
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
  const { stopped } = session;
  /** R works on something that belongs to this page. */
  const calculating = busy !== null && busy !== "open" && busy !== "prepare" && busy !== "save" && busy !== "published";
  /** The names of the example's constructs, in the language of the page. */
  const named = (example: Choices): Choices => ({ ...example, constructs: example.constructs.map((c, i) => ({ ...c, name: t.sample.constructs[i] })) });
  const offering = offer !== null && !data && !look;

  /** The entry of the list that holds the result on the page. */
  const made = useMemo(() => entryOf(items, result, liveId), [items, result, liveId]);
  /** The save that failed last, which another save makes old, wherever it starts. */
  const notSaved = useRef<unknown>(null);
  useOneSave(() => {
    setSaved(false);
    if (notSaved.current !== null) setError((now: unknown) => (now === notSaved.current ? null : now));
    notSaved.current = null;
  });
  /** The list keeps the accepted draft of an assistant, also after the app was closed. */
  const accepted = made?.aiDraft ? made : { aiDraft };
  const save = async () => {
    if (!result || !fresh) return;
    const inLanguage = (l: "ar" | "en") => buildReport(translated(result, sayIn(files.words, l)), l);
    setBusy("save");
    setError(null);
    try {
      const written = await files.save({
        title: t.saveWord,
        name: (l) => inLanguage(l).title,
        ext: "docx",
        write: (dest, l, say) => {
          const shown = numberTables(asHandedIn(withoutPeople(inLanguage(l))), tableLook);
          const whole = { ...shown, paragraphs: [...shown.paragraphs, ...draftLines({ ...accepted, aiDraft: accepted.aiDraft && sayIn(files.words, l)(accepted.aiDraft) }, l)] };
          return saveReports(dest, [made ? withPlanLine(whole, planLine(made, plans.standing, l, sayIn(files.words, l))) : whole], tableLook, 0, say);
        },
      });
      if (written) setSaved(written);
    } catch (e) {
      notSaved.current = e;
      setError(e);
    } finally {
      setBusy(null);
    }
  };

  /** The person reads the filled form and presses Run; a proposal never starts a calculation here. */
  const openInForm = (step: Choices, reason: string) => {
    startOver();
    change({ ...step, others: [] });
    setAdvice(reason);
  };

  /** Only the analysis, with nothing chosen in it. */
  const openKind = ({ kind, set }: Opened) => {
    setAdvice(null);
    rememberKind(kind);
    session.askNew({ ...set, kind });
  };

  const toggle = (key: string) =>
    change({ chosen: choices.chosen.includes(key) ? choices.chosen.filter((k) => k !== key) : [...choices.chosen, key] });

  const columnSelect = (id: string, label: string, value: string, list: DataColumn[], field: "outcome" | "group") => (
    <div className="da-field" data-drop={field}>
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      <select id={id} className="select" value={value} onChange={(e) => change({ [field]: e.target.value })}>
        <option value="">{t.choose}</option>
        <ColumnOptions columns={list.filter((c) => c.valid > 0)} />
      </select>
    </div>
  );

  const tools: ResultTool<ToolTab>[] = result
    ? [
        ...(result.analysis === "regression" && result.factors && result.factors.length > 0
          ? [{ id: "ask" as const, label: t.ask.title, about: "", check: false, panel: <AskPanel factors={result.factors} result={result} session={session} /> }]
          : []),
        ...(result.analysis === "regression"
          ? [
              { id: "checkup" as const, label: tx("Can it be trusted?", "هل نثق فيه؟"), about: tx("The assumptions of the regression, and people who change it alone", "افتراضات الانحدار، والأشخاص الذين يغيّرون النتيجة وحدهم"), check: true, panel: <CheckupPanel session={session} /> },
              { id: "predict" as const, label: tx("New people", "أشخاص جدد"), about: tx("How well the model guesses people it has not seen", "دقة النموذج مع أشخاص لم يرهم"), check: true, panel: <PredictPanel session={session} /> },
            ]
          : []),
        ...(canShake(result) ? [{ id: "shake" as const, label: tx("Shake the result", "رج النتيجة"), about: tx("The same question answered in other reasonable ways", "السؤال نفسه بطرق أخرى معقولة"), check: true, panel: <ShakePanel key={`shake${result.ranAt}`} result={result} session={session} /> }] : []),
        ...(result.analysis === "find_factors" ? [{ id: "axes" as const, label: tx("Make the axes", "كوّن المحاور"), about: "", check: false, panel: <FoundAxesPanel key={`axes${result.ranAt}`} result={result} session={session} /> }] : []),
        ...(result.analysis === "answer_signs" ? [{ id: "without" as const, label: tx("Without them", "من دونهم"), about: "", check: false, panel: <SignsPanel key={result.ranAt} result={result} session={session} /> }] : []),
        ...(made ? [{ id: "code" as const, label: rCodeText[locale].open, about: tx("The same numbers again, in R alone", "الأرقام نفسها مرة أخرى في برنامج R وحده"), check: true, panel: <RCodePanel key={made.id} item={made} title={titleOf(made, locale)} onClose={() => setResultTab("evidence")} /> }] : []),
      ]
    : [];
  const done = useMemo(() => new Set(items.flatMap((i) => (i.kind === "analysis" ? [i.result.analysis] : []))), [items]);
  const follow = (goal: StepGoal) => {
    if ("tab" in goal) setResultTab(goal.tab);
    else if ("page" in goal) onPage(goal.page);
    else {
      setAdvice(null);
      rememberKind(goal.kind);
      // The columns stay chosen where they fit. The person reads the form and presses Run.
      change({ kind: goal.kind, others: [] });
    }
  };
  /** Drawings and long lists of axes need the whole width, so their result comes below. */
  const wide = Boolean(form?.structure || form?.cause || form?.theories);

  const examples = source?.type === "sample" && (
    <details className="da-try">
      <summary>{t.sample.questions}</summary>
      <div className="da-examples" role="group" aria-label={t.sample.questions}>
        {EXAMPLES.map((x) => (
          <button key={x.id} type="button" className="btn btn-sm" disabled={busy !== null} onClick={thenShow(() => runExample(named(x.choices)))}>
            {t.sample.examples[x.id]}
          </button>
        ))}
      </div>
    </details>
  );

  const pickingPanel = (
    <>
      {wordColumns > 0 && (
        <div className="callout callout-info qn-hint">
          <span>{q.wordsFound(wordColumns)}</span>
          <button type="button" className="btn btn-sm" onClick={goPrepare}>
            {q.goPrepare}
          </button>
        </div>
      )}
      {data && plan.plan && <PlanCard key={plan.plan.id} session={plan} data={data} items={items} busy={busy !== null} onOpen={openInForm} onOther={openKind} onShowResult={onShowResult} />}
      {data && !plan.plan && <PairsTemplate key={`pairs ${data.token}`} data={data} design={preparation.design} have={() => haveOfPairs(chapter ?? NEW_CHAPTER, items, data, outputs.shelf.open)} busy={busy !== null} outdated={plan.outdated} onOffer={plan.offer} onJoin={goJoin} />}
      {data && ai.on && !plan.plan && <AiPlanForm key={data.token} settings={ai} data={data} chapter={chapter} onProposal={plan.propose} onOpen={openKind} />}

      <CataloguePanel
        back={
          data && (result !== null || !isBlank(choices)) && (
            <p className="row-wrap cat-open">
              <span>
                {result !== null ? tx("Open result:", "النتيجة المفتوحة:") : tx("Open question:", "السؤال المفتوح:")} <strong><Mixed>{made ? titleOf(made, locale) : t.kinds[kind][0]}</Mixed></strong>
              </span>
              <button type="button" className="link" onClick={() => setPicking(false)}>
                {tx("Back to it", "ارجع إليه")}
              </button>
            </p>
          )
        }
        onPick={(kind, set) => openKind({ kind, set })}
        actions={
          <button type="button" className="btn" onClick={() => setShowPublished(true)}>
            <BookOpen size={15} aria-hidden="true" />
            {six.published.open}
          </button>
        }
        chooser={
          <Chooser
            start={startChooser}
            onUse={openKind}
          />
        }
        examples={examples}
      />
    </>
  );

  /** The groups that can be chosen; two theories compare a few parts at most. */
  const groupList = form?.groups.filter((c) => !form.theories || c.distinct <= MAX_PARTS) ?? [];
  const holds = (list: DataColumn[]) => list.filter((c) => c.valid > 0);
  /** The same columns that each list below takes. */
  const places: DropPlaces = form
    ? {
        ...(form.single && { outcome: holds(form.outcomes) }),
        ...((form.asGroups || kind === "association" || kind === "outcomes" || kind === "nested") && { group: holds(groupList) }),
        ...(form.many && !(kind === "item_table" && axes.length === 0) && { chosen: form.options }),
      }
    : {};
  /** Why some columns of words are not in the list. Where a few groups are welcome, only those with many answers are missing. */
  const notListed = columns.filter((c) => c.kind === "text" && form && c.key !== form.outcome && c.key !== form.group && !form.listed.includes(c));
  const takesGroups = form?.listed.some((c) => c.kind === "text");
  const hiddenWords = takesGroups ? notListed.some((c) => c.distinct > MOST_GROUPS) && t.wordsHidden : notListed.length > 0 && t.textHidden;
  const drop = (place: DropPlace, key: string) => {
    if (place !== "chosen") change({ [place]: key });
    else if (form && !form.variables.includes(key)) toggle(key);
  };

  const outcomeLabel = form?.theories ? theoriesText[locale].outcome : kind === "regression" || kind === "importance" || kind === "nested" || kind === "missing_answers" ? t.pick.outcomeRegression : kind === "logistic" ? classic.logistic.outcome : kind === "association" ? t.pick.first : t.pick.outcomeCompare;
  const groupLabel = kind === "association" ? t.pick.second : kind === "outcomes" ? judge.by : kind === "nested" ? more.place : t.pick.group;
  const still = form && stillToDo(form, choices, { outcome: outcomeLabel, group: groupLabel }, t);

  /** The question as a sentence, for the analyses that have one. The form keeps every other choice. */
  const sentence = sentenceOf(kind, locale);
  const adviceNote = advice !== null && (
    <div className="callout callout-info" role="status">
      <div>
        {advice && <p dir="auto">{advice}</p>}
        <p>{aiText[locale].filled}</p>
      </div>
    </div>
  );
  const noNumbers = form?.numeric.length === 0 && kind !== "descriptives" && kind !== "item_table" && kind !== "association" && kind !== "raters" && kind !== "readers" && kind !== "many_choices" && kind !== "known_number" && kind !== "many_answers" && kind !== "weighted" && kind !== "test_items" && kind !== "answer_map" && kind !== "preferences" && kind !== "choices" && kind !== "recipes" && <p className="callout callout-warn">{t.noNumeric}</p>;
  const backLink = (
    <button type="button" className="link an-back" onClick={() => setPicking(true)}>
      <ArrowRight size={15} aria-hidden="true" />
      {tx("All analyses", "كل التحليلات")}
    </button>
  );
  const fit = data && form ? fitOf(data, preparation.design, { kind, group: form.group, second: form.second }) : null;
  /** What is wrong between this analysis and the way the answers were collected. It stands above the Run button. */
  const fitNote = data && form && (
    <DesignFit
      data={data}
      preparation={preparation}
      asked={{ kind, group: form.group, second: form.second }}
      onJoin={goJoin}
      onNested={(unit) => {
        rememberKind("nested");
        change({ kind: "nested", others: [], ...(unit && { group: unit }) });
      }}
    />
  );
  /** Groups that the file writes as 1 and 2 stand in every table like this. */
  const inGroups = form && (form.asGroups || kind === "nested" ? [form.group, form.second] : kind === "association" ? [form.group, form.outcome] : form.more && form.request?.group && choices.roles[form.group] !== "amount" ? [form.group] : kind === "logistic" ? [form.outcome] : []);
  const bare = data && inGroups && nameable(data, preparation).find((c) => inGroups.includes(c.key));
  const namesNote = bare && (
    <p className={report ? "row-wrap sheet-meta" : "callout callout-info row-wrap"}>
      <span>{mendsText[locale].namesAsk(quoted(bare.name, locale), load.names(bare.answers.slice(0, 2).map((a) => String(a.value))))}</span>
      <button type="button" className="btn btn-sm" disabled={busy !== null} onClick={() => { setTab("prepare"); setPart({ id: "qn-names", column: bare.key, file: data.sha256 }); }}>
        {mendsText[locale].namesGo}
      </button>
    </p>
  );
  /** The one answer about the whole file. While nobody gave it and the file shows a sign, it is open. */
  const collected = data && fit !== null && (
    <details key={`${data.fileName} ${fit === "unsaid"}`} className="an-more" open={fit === "unsaid" && data.designSign !== undefined && data.designSign !== null}>
      <summary>
        {studyDesignText[locale].title} {fit === "unsaid" && <span className="sheet-meta">{studyDesignText[locale].unsaid}</span>}
      </summary>
      <DesignQuestion key={JSON.stringify(preparation.design)} data={data} preparation={preparation} busy={busy !== null} says={sheetSays(planning.sheet, planning.library, data)} onSave={(design) => prepareWith(() => ({ design, words: q.words }))} onJoin={goJoin} />
    </details>
  );
  /** Whether the groups are the same people. It decides the test, so it stands with the question until it is answered. */
  const whoQuestion = form && (
    <>
      {form.asGroups && form.outcome && form.group && !data?.design && (
        <PairedQuestion name="da-paired" paired={paired} change={change}>
          <div className="callout callout-info qn-hint">
            <span>{t.pairedStop}</span>
            <button type="button" className="btn btn-sm" onClick={() => change({ kind: "repeated" })}>
              {t.pairedGo}
            </button>
          </div>
        </PairedQuestion>
      )}
      {form.maybeTwice && <TwiceQuestion name="da-twice" askedTwice={choices.askedTwice} change={change} />}
    </>
  );
  const askedAbove = sentence !== null && (!report || (form?.asGroups ? paired !== false : choices.askedTwice === null));
  const runButton = (panes?: { open: boolean; toggle: () => void }) => form && (
    <div className="row-wrap da-run">
      <button type="button" className="btn btn-primary" onClick={thenShow(run)} disabled={busy !== null || !form.request} aria-describedby={still ? "da-still" : undefined}>
        <Play size={15} aria-hidden="true" />
        {busy === "run" ? t.running : t.run}
      </button>
      {still && <p id="da-still" className="sheet-meta">{still}</p>}
      {sentence && (
        <button type="button" className="btn question-choices" aria-expanded={panes?.open ?? false} onClick={panes?.toggle}>
          {tx("Choices", "الاختيارات")}
          <ChevronDown size={15} aria-hidden="true" />
        </button>
      )}
      {(report || !still) && (
        <label className="da-check">
          <input type="checkbox" checked={autoUpdate} onChange={(e) => setAutoUpdate(e.target.checked)} />
          <span>{t.auto.label}</span>
        </label>
      )}
    </div>
  );
  /** Why questions that were answered in words are not in a list, and the way to them. */
  const withoutWorded = (list: DataColumn[]) => {
    // A column that stands in another place of the question is not missing.
    const used = form ? [form.outcome, form.group, ...form.variables] : [];
    const n = worded.filter((key) => !used.includes(key) && !list.some((c) => c.key === key)).length;
    return n > 0 ? { text: q.wordsNotHere(n), label: q.goPrepare, go: goPrepare } : undefined;
  };
  const question = sentence && form && ((panes: { open: boolean; toggle: () => void }) => (
    <section className="question" data-answered={report ? "" : undefined} aria-label={tx("The question", "السؤال")}>
      <div className="question-head">
        {backLink}
        <h1 className="page-title an-title">{t.kinds[kind][0]}</h1>
      </div>
      <QuestionSentence
        key={kind}
        words={sentence}
        guide={guiding}
        onGuided={() => setGuiding(false)}
        places={{
          outcome: { label: outcomeLabel, options: madeFirst(holds(form.outcomes)), value: form.outcome ? [form.outcome] : [], note: withoutWorded(form.outcomes), onChange: ([outcome]) => change({ outcome }) },
          group: { label: groupLabel, options: madeFirst(holds(groupList)), value: form.group ? [form.group] : [], note: withoutWorded(groupList), onChange: ([group]) => change({ group }) },
          chosen: { label: kind === "regression" ? t.pick.predictors : kind === "reliability" ? t.pick.items : t.pick.variables, options: madeFirst(form.options), value: form.variables, before: session.columnsBefore, note: withoutWorded(form.options), onChange: (chosen) => change({ chosen }) },
        }}
      />
      {adviceNote}
      {!report && fitNote}
      {!report && namesNote}
      {noNumbers}
      {askedAbove && whoQuestion}
      {runButton(panes)}
      {report && namesNote}
    </section>
  ));
  const inPlace = form && { outcome: [form.outcome], group: [form.group], chosen: form.variables };
  const inQuestion = (inPlace && sentence?.flatMap((w) => ("slot" in w ? inPlace[w.slot] : [])) || []).flatMap((key) => columns.find((c) => c.key === key) ?? []);

  const workPanel = form && (
    <WorkPanes
      wide={wide}
      alone={wide && !report && error === null}
      done={report !== null}
      setupLabel={t.step2}
      strip={t.kinds[kind][0]}
      top={question || undefined}
      needed={sentence !== null && (form.matters === "wrong" || form.askRole.some((c) => !choices.roles[c.key])) || session.reopened}
      setup={
          <section className="stack an-form" aria-label={t.step2}>
            {!sentence && (
              <div>
                {backLink}
                <h1 className="page-title an-title">{t.kinds[kind][0]}</h1>
                <p className="sheet-meta">{t.kinds[kind][1]}</p>
              </div>
            )}
            {!sentence && adviceNote}
            {kind === "item_table" && axes.length === 0 && (
              <div className="row-wrap">
                <span>{q.noAxes}</span>
                <button type="button" className="btn btn-sm" onClick={goPrepare}>
                  {q.goPrepare}
                </button>
              </div>
            )}
            {(!sentence || report) && fitNote}
            {!sentence && namesNote}
            {!sentence && noNumbers}
            {Object.keys(places).length > 0 && !places.chosen && <ColumnTray columns={madeFirst(holds(columns))} places={places} onDrop={drop} />}
            {form.theories && <TheoryQuestion choices={choices} change={change} />}
            {form.single && columnSelect("da-outcome", outcomeLabel, form.outcome, form.outcomes, "outcome")}
            {(form.asGroups || kind === "association") &&
              columnSelect("da-group", groupLabel, form.group, groupList, "group")}

            {kind === "raters" && <RatingTaskChoice form={form} choices={choices} change={change} />}
            {kind === "outcomes" && (
              <>
                {columnSelect("da-group", groupLabel, form.group, form.groups, "group")}
                <p className="sheet-meta">{judge.byHint}</p>
              </>
            )}
            {form.more && <MoreAbove form={form.more} columns={columns} choices={choices} change={change} />}
            {kind === "logistic" && <EventChoice form={form} choices={choices} change={change} />}
            {kind === "factorial" && <FactorialPicker form={form} choices={choices} change={change} />}
            {kind === "nested" && (
              <>
                {columnSelect("da-group", groupLabel, form.group, form.groups, "group")}
                <p className="sheet-meta">{form.groups.length > 0 ? more.placeHint : more.noPlaces}</p>
              </>
            )}

            {form.model && <ModelPicker model={form.model} choices={choices} change={change} />}
            {form.structure && <StructurePicker form={form.structure} choices={choices} change={change} axes={axes} found={found} />}
            {form.cause && <CauseMapPicker cause={form.cause} columns={columns} change={change} />}

            {form.many && !(kind === "item_table" && axes.length === 0) && (
              <fieldset className="da-field" data-drop="chosen">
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
                {kind === "repeated" && halves.length > 0 && (
                  <div className="row-wrap sheet-meta">
                    <span>{q.pickPair}</span>
                    {halves.map((h) => (
                      <button key={h.name} type="button" className="btn btn-sm" onClick={() => change({ chosen: h.keys })}>
                        <Mixed>{h.name}</Mixed>
                      </button>
                    ))}
                  </div>
                )}
                {form.more?.task === "ticks" && ticks.length > 0 && (
                  <div className="row-wrap sheet-meta">
                    <span>{moreText[locale].pickQuestion}</span>
                    {ticks.map(({ question, keys, accepted }) => (
                      <button key={question} type="button" className="btn btn-sm" onClick={() => change({ chosen: keys, accepted })}>
                        <Mixed>{question}</Mixed> ({keys.length})
                      </button>
                    ))}
                  </div>
                )}
                <ColumnList
                  key={kind}
                  columns={madeFirst(form.options)}
                  chosen={form.variables}
                  before={session.columnsBefore}
                  onToggle={toggle}
                  onChosen={(keys) => change({ chosen: keys })}
                  ordered={kind === "repeated" || kind === "growth" || kind === "mixed_design" || form.more?.task === "twice"}
                  all={form.asRegression ? undefined : form.options.map((c) => c.key)}
                  places={places}
                  onDrop={drop}
                />
                {kind !== "item_table" && kind !== "many_choices" && kind !== "test_items" && form.more?.task !== "pairs" && !(kind === "raters" && ["names", "experts"].includes(choices.rating)) && hiddenWords && <p className="sheet-meta">{hiddenWords}</p>}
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
                  <option value="kendall">{t.kendall}</option>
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

            {(kind === "regression" || kind === "blocks") && (
              <div className="stack" style={{ gap: 4 }}>
                <label className="da-check">
                  <input type="checkbox" checked={robust} aria-describedby="da-robust" onChange={(e) => change({ robust: e.target.checked })} />
                  <span>{t.robust}</span>
                </label>
                <span id="da-robust" className="sheet-meta">{t.robustHelp}</span>
              </div>
            )}

            {!askedAbove && whoQuestion}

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
              <details className="an-more" open={moreOpen || choices.matters !== ""} onToggle={(e) => setMoreOpen(e.currentTarget.open)}>
                <summary>
                  {tx("More choices", "اختيارات إضافية")} <span className="sheet-meta">{tx("the smallest size you care about", "أصغر مقدار يهمك")}</span>
                </summary>
                <label className="ask-part">
                  <span>{kind === "correlation" ? six.mattersR : six.matters}</span>
                  <input className="input ask-number" type="number" step="any" min="0" dir="ltr" value={choices.matters} aria-describedby="da-matters" onChange={(e) => change({ matters: e.target.value })} />
                </label>
                <span id="da-matters" className="sheet-meta">{six.mattersHelp}</span>
                {form.matters === "wrong" && <span role="status">{kind === "correlation" ? six.mattersWrongR : six.mattersWrong}</span>}
              </details>
            )}

            {collected}

            <DetailsPicker key={kind} choices={choices} model={form.model} change={change} sides={form.hasSides} />

            <NumberQuestions name="da" form={form} choices={choices} change={change} />

            {form.theories && <TheoryPicker form={form.theories} choices={choices} change={change} />}

            {!sentence && runButton()}

            {kind !== "answer_signs" && <ApartPicker key={`${kind}${data?.token}`} session={session} onShowOutputs={onShowOutputs} />}
          </section>
      }
    >
      <div className="an-answer">
            <div ref={answer}>{rSetup && String(error).includes("|r_missing|") ? null : errorMessage}</div>
            {rSetup}
            {calculating && <StopCalculation onStop={session.stop} progress={session.progress} atOnce={!report} />}
            {stopped !== null && stopped !== "published" && <StoppedNote text={stopped === "groups" ? t.stoppedGroups : undefined} />}

            {!report && error === null && busy !== "run" && <BeforeResult kind={kind} asked={inQuestion} />}
            {report && result && (
              <ResultWorkspace<ToolTab>
                report={report}
                result={result}
                fresh={fresh}
                tools={tools}
                current={resultTab}
                onSelect={showView}
                news={
                  <>
                    {Array.isArray(saved) && <SavedFiles files={saved} />}
                    {fresh && <WaysNote
                        item={made}
                        onShow={() => {
                          if (made) outputs.showWay(made.id);
                          onShowOutputs();
                        }}
                      />}
                  </>
                }
                status={updating ? t.auto.updating : saved ? t.saved : outputsText[locale].kept}
                actions={
                  <>
                    <button type="button" className="btn btn-sm" onClick={onShowOutputs}>
                      {outputsText[locale].show}
                    </button>
                    {api.isTauri() && (
                      <button type="button" className="btn btn-sm" onClick={save} disabled={busy !== null || !fresh}>
                        <FileDown size={15} aria-hidden="true" />
                        {t.saveWord}
                      </button>
                    )}
                  </>
                }
                next={
                  <NextSteps
                    result={result}
                    around={{ inChapter: made !== null && isLinked(chapter, made.id), done, tabs: new Set(tools.map((x) => x.id)) }}
                    onGo={follow}
                    busy={busy !== null || !fresh}
                  />
                }
                under={
                  fresh && (ai.on || accepted.aiDraft !== null) ? (
                    <AiResult
                      key={`${result.ranAt}:${locale}`}
                      settings={ai}
                      result={resultForAi({ result: asItem[0].result, made: made?.made ?? null }, locale)}
                      source={asItem}
                      included={accepted.aiDraft}
                      includedBy={"draftBy" in accepted ? accepted.draftBy : undefined}
                      onInclude={(text, by) => {
                        setAiDraft(text, by, made?.id);
                        setSaved(false);
                      }}
                    />
                  ) : null
                }
                draft={accepted}
                item={made}
                onSaved={() => setSaved(true)}
              />
            )}
      </div>
    </WorkPanes>
  );

  /** While a file is looked at, the page is about the file. */
  const { measuring } = session;
  const analysing = tab === "analyse" && !look && !measuring;
  const m = measurementsText[locale];
  /** The first score of each measurement, side by side in the comparison of the same people. */
  const compareTimes = (columns: string[]) => {
    change({ kind: "repeated", chosen: columns });
    setTab("analyse");
  };
  const compareLeft = ({ empty, known }: Left) => {
    change({ kind: "who_missing", task: "left", others: empty, chosen: known });
    setTab("analyse");
  };
  const notices = (
    <>
      {(fileChanged || lostSteps.length > 0) && (
        <div className="callout callout-warn">
          <div className="callout-lines">
            {fileChanged && (
              <p>
                {t.work.changed} {session.goneColumns.length > 0 && fileNowText[locale].goneColumns(shortList(session.goneColumns.map((n) => quoted(n, locale)), locale))}
              </p>
            )}
            {lostSteps.length > 0 && (
              <p>
                {fileNowText[locale].lost(shortList(lostSteps.map((s) => sayDecided(s, locale)), locale))} {lostSteps.some((s) => s.what === "words") && fileNowText[locale].lostWords}
              </p>
            )}
          </div>
        </div>
      )}
      {session.otherNamed && <OtherNamesPanel key={session.otherNamed.gone.join("|")} names={session.otherNamed} busy={busy !== null} onNames={(names) => void session.nameColumns(names)} onNone={() => void session.nameColumns(null)} />}
      {data?.weightedBy && <p className="callout callout-warn">{t.work.weighted(data.weightedBy)}</p>}
      {data && <FilterNotice data={data} preparation={preparation} busy={busy !== null} onLeaveOut={(excluded) => void prepareWith(() => ({ excluded })).then(setError)} />}
      {doubtful.length > 0 && (
        <div className="callout callout-warn row-wrap">
          <span>{before.doubt(shortList(doubtful.map((s) => quoted(s.column.name, locale)), locale))}</span>
          <button type="button" className="btn btn-sm" onClick={() => { setTab("prepare"); setPart({ id: "qn-axes" }); }} disabled={busy !== null}>
            {before.doubtGo}
          </button>
        </div>
      )}

      {session.foundBeside && <p className="callout">{load.foundBeside}</p>}
      <StrayText columns={columns} preparation={preparation} turn={data && source?.type === "file" && turnOf(source.path, data)} onMend={(column) => { setTab("check"); setGoTo({ column }); }} />
    </>
  );
  const sampleNotice = source?.type === "sample" && <p className="callout callout-warn">{t.sample.notice}</p>;

  const header = (
    <div className="page-header">
      <div>
        <h1 className="page-title">{analysing ? t.analyseTitle : t.title}</h1>
        <p className="page-subtitle">{analysing ? t.subtitle : tx("Open your file, check it and prepare it. The file itself is never changed and never leaves this computer.", "افتح ملفك وراجعه وجهّزه. الملف نفسه لا يتغير ولا يخرج من جهازك.")}</p>
      </div>
      {!look && !measuring && (
        <div className="page-actions">
          {analysing && (
            <button type="button" className="btn" onClick={() => setShowPublished(!showPublished)}>
              <BookOpen size={15} aria-hidden="true" />
              {showPublished ? six.published.back : six.published.open}
            </button>
          )}
          {data && !analysing && api.isTauri() && (
            <button type="button" className="btn" onClick={chooseFile} disabled={busy !== null}>
              <FolderOpen size={15} aria-hidden="true" />
              {t.openAnother}
            </button>
          )}
        </div>
      )}
    </div>
  );

  if (showPublished && analysing) {
    return (
      <div className="stack stack-page" ref={page}>
        {header}
        <PublishedPanel session={session} onShowOutputs={onShowOutputs} />
      </div>
    );
  }

  if (data && analysing) {
    return (
      <div className="stack an-page" ref={page}>
        {notices}
        {picking && sampleNotice}
        {picking ? pickingPanel : workPanel}
      </div>
    );
  }

  if (measuring) {
    return (
      <div className="stack stack-page" ref={page}>
        {header}
        <MeasurementsPanel session={session} outputs={outputs} />
      </div>
    );
  }

  /** The first rows. Beside the check they are open, and their headings choose a column to look at. */
  const preview = (opened: DatasetSummary, look?: { chosen: string[]; onLook: (key: string) => void }) => (
    <details key={look ? "open" : "folded"} className="da-preview" open={look !== undefined}>
      <summary>{t.showData}</summary>
      <DataTable data={opened} rows={opened.preview.length} {...look} />
      <p className="sheet-meta">{t.previewNote(opened.preview.length)}</p>
    </details>
  );

  return (
    <div className="stack stack-page data-page" ref={page}>
      {header}
      {!offering && errorMessage}
      {busy === "open" && (data || look) && (
        <p className="sheet-meta" role="status">
          {t.opening}
        </p>
      )}

      {offering && (
        <section className="sheet da-open" aria-label={t.work.title}>
          <h2 className="sheet-title">{t.work.title}</h2>
          <p>
            <Mixed>{entry?.name ?? offer.fileName}</Mixed>
            <span className="sheet-meta">
              {" "}
              {new Date(offer.savedAt).toLocaleString(locale === "ar" ? "ar-EG-u-nu-latn" : "en-GB", { dateStyle: "medium", timeStyle: "short" })}
            </span>
          </p>
          {errorMessage}
          {session.farPlace && <p className="callout callout-warn">{dataFilesText[locale].far(session.farPlace)}</p>}
          <div className="row-wrap">
            <button type="button" className="btn btn-primary" onClick={() => restore()} disabled={busy !== null}>
              {busy === "open" ? t.opening : t.work.resume}
            </button>
            {error !== null && offer.source.type === "file" && api.isTauri() && (
              <button type="button" className="btn" onClick={locateFile} disabled={busy !== null}>
                {t.work.locate}
              </button>
            )}
            <button type="button" className="btn" onClick={() => (offer.source.type === "file" ? takeOut(session, outputs) : forget())} disabled={busy !== null}>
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
              <Mixed>{look.summary.fileName}</Mixed>
            </strong>{" "}
            <span className="sheet-meta">{t.fileFacts(look.summary.rows, look.summary.columns.length)}</span>
          </p>
          <NewerFile session={session} />
          <FileNotes session={session} />
          <NamesRow session={session} />
          <div className="row-wrap">
            {look.summary.sheets.length > 1 && (
              <label className="row-wrap sheet-meta">
                {t.sheet}
                <select className="select" value={look.summary.sheet ?? ""} disabled={busy !== null} onChange={(e) => lookAt(look.path, { sheet: e.target.value })}>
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
                  onChange={(e) => lookAt(look.path, { encoding: e.target.value, reading: look.summary.reading ?? null })}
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
          {/* What is odd about the file stands before the button that takes it. */}
          {!look.summary.noticed.onItsSide && <StrayText columns={look.summary.columns} turn={turnOf(look.path, look.summary)} />}
          {!look.older && (
            <div className="row-wrap">
              <strong>{look.summary.encoding ? t.look.question : t.look.questionPlain}</strong>
              <button type="button" className="btn btn-primary" onClick={openLooked} disabled={busy !== null}>
                {busy === "open" ? t.opening : t.look.use}
              </button>
              <button type="button" className="btn" onClick={cancelLook} disabled={busy !== null}>
                {t.look.cancel}
              </button>
            </div>
          )}
          <div className="da-look">
            <DataTable data={look.summary} rows={LOOK_ROWS} />
          </div>
          {!look.older && look.summary.sheets.length > 1 && !isSpss(look.summary.fileName) && (
            <p className="callout row-wrap">
              <span>{m.sheets}</span>
              <button type="button" className="btn btn-sm" onClick={() => session.measureLooked(m.names)} disabled={busy !== null}>
                {m.sheetsGo}
              </button>
            </p>
          )}
        </section>
      )}

      {data && !look && (
        <section className="sheet data-file">
          <div className="data-file-name">
            <strong>
              <Mixed>{(source?.type === "file" && entry?.name) || data.fileName}</Mixed>
            </strong>
            {source?.type === "file" && entry?.name && <span className="sheet-meta"><Mixed>{data.fileName}</Mixed></span>}
            <span className="sheet-meta">{t.fileFacts(data.rows, fileColumnNames(data).length)}</span>
            {autosaved && <span className="sheet-meta">{t.work.saved}</span>}
          </div>
          <div className="data-tools">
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
            {source?.type === "file" && entry && (
              <button type="button" className="btn btn-sm" onClick={() => acts.ask("copy", entry)} disabled={busy !== null}>
                <Copy size={14} aria-hidden="true" />
                {dataFilesText[locale].duplicate}
              </button>
            )}
            {source?.type === "file" && !data.joined && (
              <button type="button" className="btn btn-sm" onClick={() => session.measure(m.names, entry?.combined && entry)} disabled={busy !== null}>
                <Layers size={14} aria-hidden="true" />
                {entry?.combined ? m.again : m.open}
              </button>
            )}
            {/* An SPSS file says itself where its names are. */}
            {source?.type === "file" && !isSpss(data.fileName) && (
              <button type="button" className="btn btn-sm" onClick={() => lookAt(source.path, { sheet: data.sheet, encoding: data.encoding, reading: data.reading ?? null })} disabled={busy !== null}>
                <Rows3 size={14} aria-hidden="true" />
                {load.wrongNames}
              </button>
            )}
            {api.isTauri() && (
              <button type="button" className="btn btn-sm" onClick={onSaveData} disabled={busy !== null}>
                <FileDown size={14} aria-hidden="true" />
                {t.saveSpss}
              </button>
            )}
          </div>
          {source?.type === "file" && <NamesNote quiet data={data} busy={busy !== null} onName={session.nameByQuestions} />}
          {source?.type === "file" && data.reading?.turned && <p className="sheet-meta">{load.turnedShort}</p>}
          {source?.type === "file" && data.leftBelow && data.leftBelow.length > 0 && (
            <p className="row-wrap sheet-meta">
              {load.leftBelow(load.names(data.leftBelow.map(data.reading?.turned ? columnLetters : String)), data.reading?.turned)}
              <button type="button" className="link" onClick={() => lookAt(source.path, { sheet: data.sheet, encoding: data.encoding, reading: data.reading ?? null })} disabled={busy !== null}>
                {load.leftBelowLook}
              </button>
            </p>
          )}
          {source?.type === "file" && <ChangesNote quiet changes={data.changes} />}
          {source?.type === "file" && <PracticeNotice outputs={outputs} />}
          {isNewFile ? (
            <div className="data-ways">
              <section aria-label={tx("I have written hypotheses", "عندي فرضيات مكتوبة")}>
                <h2>{tx("I have written hypotheses", "عندي فرضيات مكتوبة")}</h2>
                <p>{isMapBegun ? tx("You have begun a thesis map. Your hypotheses stand there.", "بدأت خريطة الرسالة، وفرضياتك موجودة فيها.") : tx("Paste them, and the app suggests an analysis for each. Nothing runs before you approve.", "الصقها، ويقترح البرنامج تحليل كل فرضية. لا يعمل شيء قبل موافقتك.")}</p>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={busy !== null}
                  onClick={() => {
                    lastPlace.pasting = !isMapBegun;
                    onMap();
                  }}
                >
                  <Waypoints size={16} aria-hidden="true" />
                  {isMapBegun ? tx("Back to the thesis map", "ارجع إلى خريطة الرسالة") : tx("Paste the hypotheses", "الصق الفرضيات")}
                </button>
              </section>
              <section aria-label={tx("I want to choose by myself", "أريد أن أختار بنفسي")}>
                <h2>{tx("I want to choose by myself", "أريد أن أختار بنفسي")}</h2>
                <p>{toPrepare ? toPrepare.why : checkFirst}</p>
                <div className="row-wrap">
                  {toPrepare && (
                    <button type="button" className="btn" onClick={goPrepare} disabled={busy !== null}>
                      {toPrepare.label}
                    </button>
                  )}
                  <button type="button" className="btn" onClick={onChooseAnalysis} disabled={busy !== null}>
                    {toAnalysis}
                  </button>
                </div>
              </section>
            </div>
          ) : (
            <div className="data-next">
              {toPrepare && (
                <p className="row-wrap">
                  <button type="button" className="btn btn-primary" onClick={goPrepare} disabled={busy !== null}>
                    {toPrepare.label}
                  </button>
                  <span className="sheet-meta">{toPrepare.why}</span>
                </p>
              )}
              <p className="row-wrap">
                <button type="button" className={toPrepare ? "btn" : "btn btn-primary"} onClick={onChooseAnalysis} disabled={busy !== null}>
                  <ChartColumn size={16} aria-hidden="true" />
                  {toAnalysis}
                </button>
                <span className="sheet-meta">{checkFirst}</span>
              </p>
            </div>
          )}
          {sampleNotice}
          {notices}
        </section>
      )}

      {!look && <DataFiles session={session} outputs={outputs} onAsk={acts.ask} onCompare={compareTimes} onLeft={compareLeft} />}
      {acts.dialog}

      {data && !look && (
        <PageTabs<DataTab>
          label={q.tabsLabel}
          tabs={[...(["check", "prepare"] as const).map((id) => ({ id, label: q.tabs[id] })), { id: "history" as const, label: historyText[locale].tab }]}
          current={tab}
          onSelect={(to) => { setHere(null); setTab(to); }}
        >
          {tab === "check" && <ColumnLookPanel key={`look ${data.fileName}`} data={data} table={(chosen, onLook) => preview(data, { chosen, onLook })} />}
          {tab !== "check" && preview(data)}
          {tab === "check" && <DataCheckPanel key={data.fileName} session={session} goTo={goTo} onDesign={() => { setTab("prepare"); setPart({ id: "qn-design" }); }} onCount={(outcome) => { change({ kind: "many_choices", task: "list", outcome }); setTab("analyse"); }} />}
          {tab === "prepare" && <PreparePanel session={session} planning={planning} onMap={onMap} naming={part?.file === data.sha256 ? part.column : undefined} />}
          {tab !== "history" && !data.joined && !(tab === "prepare" && toPrepare) && (
            <p className="row-wrap da-next">
              <button type="button" className="btn" onClick={tab === "check" && toPrepare ? goPrepare : again ? () => again(old) : onChooseAnalysis} disabled={busy !== null}>
                {load.next(tab === "check" && toPrepare ? toPrepare.label : again ? repeatText[locale].againTitle : toAnalysis)}
                <Forward size={16} aria-hidden="true" />
              </button>
            </p>
          )}
          {tab === "history" && <HistoryPanel session={session} history={history} />}
        </PageTabs>
      )}
    </div>
  );
};
