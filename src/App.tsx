import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { I18nProvider, savedLocale, useI18n } from "./i18n";
import { loadAiSettings } from "./ai";
import { api, pickAnyFileDialog, pickDataFileDialog, pickOpenFileDialog } from "./api/client";
import type {
  AdapterSummary,
  DemoFixture,
  FocusTarget,
  NavSection,
  RunRecord,
  RuntimeSnapshot,
  Workspace,
  WorkspaceOverview,
} from "./types/domain";
import { AppShell, STUDY_SECTIONS, type MenuId } from "./components/AppShell";
import { RSetup } from "./components/RSetup";
import { FileMenu } from "./components/FileMenu";
import { FindBox, type Place } from "./components/FindBox";
import { RequestButton } from "./components/RequestButton";
import { DataAnalysisView } from "./views/DataAnalysisView";
import { NumberChecksView } from "./views/NumberChecksView";
import { OutputsList, OutputsView } from "./views/OutputsView";
import { ScriptsView } from "./views/ScriptsView";
import { entryFor, isFar, openEntry } from "./views/dataShelf";
import { DataTodayContext, useFilesNow, type DataToday } from "./views/filesNow";
import { isItemOutOfDate, type AnalysisItem, type OutputItem } from "./views/outputs";
import { isStep, type Step } from "./views/repeat";
import { sharesUnsaid } from "./views/sharedUnsaid";
import { hypothesesOn, touchedBy, unsureOf, wouldBeUnsure, wouldTouch } from "./views/touched";
import { samePlace } from "./recentTheses";
import { useDataAnalysis } from "./views/useDataAnalysis";
import { useHistory } from "./views/useHistory";
import { useOutputs } from "./views/useOutputs";
import { useRepeat } from "./views/useRepeat";
import { ThesisView } from "./views/ThesisView";
import { PlanView } from "./views/PlanView";
import { workFor } from "./views/planRest";
import { usePlanning } from "./views/usePlanning";
import { ChapterView } from "./views/ChapterView";
import { ReportingView } from "./views/ReportingView";
import type { ReportPlace } from "./views/toReport";
import { VivaView } from "./views/VivaView";
import { PapersView } from "./views/PapersView";
import { VersionsView } from "./views/VersionsView";
import type { CommentCard } from "./views/comments";
import { CommentsView } from "./views/CommentsView";
import { sentenceOf } from "./views/ChangeView";
import { PriorStudiesView } from "./views/PriorStudiesView";
import { WordsView } from "./views/WordsView";
import { AskResultsView } from "./views/AskResultsView";
import { NO_TALK, type ResultsTalk } from "./views/askStudy";
import { isQuestion } from "./views/questionOrRequest";
import { ThesisMapView } from "./views/ThesisMapView";
import { PlansContext, usePlans } from "./views/plansNow";
import { allToday } from "./views/readToday";
import { usePlan } from "./views/usePlan";
import { forgetPlaces, lastPlace } from "./views/lastPlace";
import { useMapChange } from "./views/useMapChange";
import { useThesisMap } from "./views/useThesisMap";
import { answerCall } from "./views/claudeTools";
import { useClaudeLink } from "./views/useClaudeLink";
import { ThesisNamesProvider } from "./views/thesisFiles";
import { itemsIn } from "./views/thesisWords";
import { DataNotice } from "./components/DataNotice";
import { PageGuard } from "./components/PageGuard";
import { ThesisNotices } from "./components/ThesisNotices";
import { fileNameOf } from "./components/SavedFiles";
import { TemplateSave } from "./components/TemplateSave";
import { TemplateStart, type Beginning } from "./components/TemplateStart";
import { templateText } from "./i18n/template";
import { takeLook } from "./look";
import { TEMPLATE_EXTENSION, readTemplate, type Template } from "./views/template";
import { useClosing } from "./views/useClosing";
import { droppedAs, firstToOpen, useFileDrop } from "./views/useFileDrop";
import { useTheses } from "./views/useTheses";
import { thesesText } from "./i18n/theses";
import { useDataForSpss } from "./views/useDataForSpss";
import { useThesis } from "./views/useThesis";
import { useScripts } from "./views/useScripts";
import { explainOutputError, outputsText } from "./i18n/outputs";
import { ResearchView } from "./views/ResearchView";
import { AnalysisMonitorView } from "./views/AnalysisMonitorView";
import { ResultsCompareView } from "./views/ResultsCompareView";
import { EvidenceReportsView } from "./views/EvidenceReportsView";
import { SettingsView } from "./views/SettingsView";
import { HomeView } from "./views/HomeView";
import { WritingView } from "./views/WritingView";
import { fileColumnNames, isSameSample, type Made } from "./views/analysisChoices";
import { isOpenData } from "./views/choicesAgain";
import { rememberKind } from "./views/catalogue";
import { titleOf } from "./views/outputExport";
import { assistantText } from "./i18n/assistant";
import { chapterText } from "./i18n/chapter";
import { commentsText } from "./i18n/comments";
import { dataAnalysisText } from "./i18n/dataAnalysis";
import { papersText } from "./i18n/papers";
import { planningText } from "./i18n/planning";
import { priorText } from "./i18n/priorStudies";
import { rSetupText, shortVersion } from "./i18n/rSetup";
import { scriptText } from "./i18n/scripts";
import { thesisText } from "./i18n/thesis";
import { thesisMapText } from "./i18n/thesisMap";
import { toReportText } from "./i18n/toReport";
import { versionsText } from "./i18n/versions";
import { vivaText } from "./i18n/viva";
import { wordsText } from "./i18n/words";

const R_LOOK_EVERY = 5000;
/** The pages that show the data, or numbers that came from them. */
const DATA_SECTIONS: NavSection[] = ["home", "map", "data", "outputs", "writing", "chapter", "papers", "prior", "viva", "thesis", "comments", "versions", "words", "reporting", "ask"];

const WorkspaceApp: React.FC = () => {
  const outputs = useOutputs();
  const history = useHistory();
  /** Whether a data file was opened from this place before, on this computer. */
  const knows = (path: string) => history.steps.some((s) => s.work.source.type === "file" && samePlace(s.work.source.path, path));
  const ran = useMemo(() => outputs.items.flatMap((i) => (i.kind === "analysis" && i.made ? [i.made] : [])), [outputs.items]);
  const dataAnalysis = useDataAnalysis({
    onResult: outputs.add,
    onDraft: outputs.setDraft,
    onStep: (what, work, run) => {
      const open = work.source.type === "file" ? openEntry(outputs.changeShelf((s) => s)) : undefined;
      history.add(what, work, run, open && { id: open.id, name: open.name });
    },
    onShelf: outputs.changeShelf,
    ran,
    onShownAgain: outputs.goOn,
    knows,
    thesis: outputs.path,
    onMoved: (from, to) => {
      outputs.movePlace(from, to);
      void theses.foundAt(to);
    },
    onNewer: (move, to) => {
      outputs.moveWork(move);
      // The page may still ask for the file that the new one takes the place of.
      if (theses.notice?.missing || theses.notice?.dataMissing) void theses.foundAt(to);
    },
    onLeft: outputs.forgetGlance,
  });
  const plan = usePlan(dataAnalysis, outputs);
  const map = useThesisMap(dataAnalysis, outputs);
  const { snapshot, offer, data: openData, source: openSource } = dataAnalysis;
  const { shelf } = outputs;
  /** The place of the data of a result in the list of the data files. */
  const entryOf = useCallback((made: Made) => shelf.all.find((e) => e.id === made.entry?.id) ?? entryFor(shelf, made.work), [shelf]);
  /** The open data as they are prepared now, when the result came from them. */
  const openNow = useCallback(
    (made: Made) => {
      if (made.work.source.type === "sample") {
        const open = snapshot();
        return open && isSameSample(made.work, open) ? open : null;
      }
      const entry = entryOf(made);
      return entry && entry.id === shelf.open ? snapshot() : null;
    },
    [shelf, entryOf, snapshot],
  );
  /** The data of a result as they are prepared today, in its own place in the list of the data files. */
  const preparedNow = useCallback(
    (made: Made) => {
      if (made.work.source.type === "sample") return openNow(made);
      const entry = entryOf(made);
      return (entry && entry.id === shelf.open && (openNow(made) ?? offer)) || (entry?.work ?? null);
    },
    [shelf, entryOf, openNow, offer],
  );
  /** The results as they have to be read since the person said how the answers were collected. The list itself stays as it was calculated. */
  const readByAnswer = useCallback((items: OutputItem[]) => allToday(items, preparedNow), [preparedNow]);
  const readItems = useMemo(() => readByAnswer(outputs.items), [outputs.items, readByAnswer]);
  const told = readItems === outputs.items ? outputs : { ...outputs, items: readItems, selected: readItems.find((i) => i.id === outputs.selected?.id) ?? null };
  const change = useMapChange(dataAnalysis, outputs, readByAnswer);
  const repeat = useRepeat(outputs.addRepeated, preparedNow);
  const scripts = useScripts({ onResult: outputs.addScript, thesis: { screens: outputs.screens, onScreens: outputs.setScreens } });
  const thesis = useThesis();
  const planning = usePlanning();
  /** The question that is open in the viva room, so that a look at a result does not lose it. */
  const [question, setQuestion] = useState<string | null>(null);
  const [talk, setTalk] = useState<ResultsTalk>(NO_TALK);
  /** The page that the last question came from. */
  const [askedFrom, setAskedFrom] = useState<"map" | "writing">("map");
  const { t, tx, tb, locale } = useI18n();
  const claude = useClaudeLink((tool, args, client) => answerCall(tool, args, { client, data: dataAnalysis.data, items: told.items, locale, names: outputs.words.names, plan }));
  const [activeSection, setActiveSection] = useState<NavSection>("home");
  const [focusTarget, setFocusTarget] = useState<FocusTarget | null>(null);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string | null>(null);
  const [overview, setOverview] = useState<WorkspaceOverview | null>(null);
  const [runtime, setRuntime] = useState<RuntimeSnapshot | null>(null);
  const [adapters, setAdapters] = useState<AdapterSummary[]>([]);
  const [demoFixtures, setDemoFixtures] = useState<DemoFixture[]>([]);
  const [loadState, setLoadState] = useState<"loading" | "ready" | "failed">("loading");
  const [loadError, setLoadError] = useState("");
  const [activeRun, setActiveRun] = useState<RunRecord | null>(null);

  const loadWorkspaceOverview = useCallback(async (id: string) => {
    const ov = await api.getWorkspaceOverview(id);
    setOverview(ov);
    const rt = await api.getRuntimeSnapshot(ov.workspace.adapterId);
    setRuntime(rt);
  }, []);

  const refreshAll = useCallback(async () => {
    const [wsList, run] = await Promise.all([api.listWorkspaces(), api.getActiveRun()]);
    setWorkspaces(wsList);
    setActiveRun(run);
    if (activeWorkspaceId) {
      await loadWorkspaceOverview(activeWorkspaceId);
    } else if (wsList.length > 0) {
      setActiveWorkspaceId(wsList[0].id);
      await loadWorkspaceOverview(wsList[0].id);
    }
  }, [activeWorkspaceId, loadWorkspaceOverview]);

  const loadApp = useCallback(() => {
    setLoadState("loading");
    Promise.all([
      api.listWorkspaces(),
      api.listAdapters(),
      api.listDemoFixtures(),
      api.getActiveRun(),
    ])
      .then(async ([wsList, ads, demos, run]) => {
        setWorkspaces(wsList);
        setAdapters(ads);
        setDemoFixtures(demos);
        setActiveRun(run);
        if (wsList.length > 0) {
          setActiveWorkspaceId(wsList[0].id);
          await loadWorkspaceOverview(wsList[0].id);
        }
        setLoadState("ready");
      })
      .catch((e) => {
        setLoadError(String(e));
        setLoadState("failed");
      });
  }, [loadWorkspaceOverview]);

  useEffect(loadApp, [loadApp]);

  // R can take a few seconds to answer. The start page does not wait for it.
  useEffect(() => {
    api.getRuntimeSnapshot().then((rt) => setRuntime((known) => known ?? rt)).catch(() => {});
  }, []);

  /** R was missing and is here now, so the person is told. */
  const [rArrived, setRArrived] = useState(false);
  // A result says better than words that R works.
  const { result: analysisResult } = dataAnalysis;
  useEffect(() => {
    if (analysisResult) setRArrived(false);
  }, [analysisResult]);
  const rMissing = runtime !== null && !runtime.rAvailable;
  const { error: analysisError, setError: setAnalysisError } = dataAnalysis;
  const adapterId = overview?.workspace.adapterId;
  const changeRuntime = useCallback(
    (rt: RuntimeSnapshot) => {
      if (rMissing && rt.rAvailable) {
        setRArrived(true);
        // The complaint of the last run is no longer true.
        if (String(analysisError).includes("|r_missing|")) setAnalysisError(null);
        if (adapterId) return void api.getRuntimeSnapshot(adapterId).then(setRuntime, () => setRuntime(rt));
      }
      setRuntime(rt);
    },
    [rMissing, analysisError, setAnalysisError, adapterId],
  );
  // While R is missing the app keeps looking, so that installing it is enough.
  const seeRuntime = useRef(changeRuntime);
  seeRuntime.current = changeRuntime;
  useEffect(() => {
    if (!rMissing) return;
    let live = true;
    let timer = 0;
    const look = () =>
      api
        .getRuntimeSnapshot()
        .then((rt) => live && seeRuntime.current(rt), () => {})
        .finally(() => {
          if (live) timer = window.setTimeout(look, R_LOOK_EVERY);
        });
    timer = window.setTimeout(look, R_LOOK_EVERY);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [rMissing]);
  const rSetup = rMissing ? <RSetup runtime={runtime} onRuntimeChange={changeRuntime} /> : null;
  const rReady = rArrived && runtime?.rAvailable && (
    <p className="callout callout-ok" role="status">
      {rSetupText[locale].ready(shortVersion(runtime.rVersion))}
    </p>
  );

  // Keep persistent active-job status synchronized across all views.
  useEffect(() => {
    const iv = setInterval(() => {
      api
        .getActiveRun()
        .then((r) => {
          setActiveRun((prev) => {
            if (prev && !r && activeWorkspaceId) {
              // Job just finished -> refresh overview so newly produced artifacts appear immediately!
              loadWorkspaceOverview(activeWorkspaceId).catch(() => {});
            }
            return r;
          });
        })
        .catch(() => {});
    }, 350);
    return () => clearInterval(iv);
  }, [activeWorkspaceId, loadWorkspaceOverview]);

  const handleRegisterPath = async (path: string) => {
    const ov = await api.registerWorkspace(path);
    const wsList = await api.listWorkspaces();
    setWorkspaces(wsList);
    setActiveWorkspaceId(ov.workspace.id);
    setOverview(ov);
    const rt = await api.getRuntimeSnapshot(ov.workspace.adapterId);
    setRuntime(rt);
    setActiveSection("research");
    setFocusTarget(null);
  };

  const handleSelectWorkspace = async (id: string) => {
    setActiveWorkspaceId(id);
    setFocusTarget(null);
    await loadWorkspaceOverview(id);
  };

  const handleNavigate = (target: FocusTarget) => {
    if (target.section === "ask" && activeSection !== "ask") setAskedFrom(activeSection === "writing" ? "writing" : "map");
    setActiveSection(target.section);
    setFocusTarget({ ...target });
  };

  /** Opens the file of all responses. What was prepared in it before is used again. */
  const analyseResponses = (path: string) => {
    const before = [dataAnalysis.snapshot(), dataAnalysis.offer, ...outputs.shelf.all.map((e) => e.work), ...history.steps.map((s) => s.work).reverse()];
    const work = before.find((w) => w?.source.type === "file" && samePlace(w.source.path, path));
    openMenu("data");
    if (work) dataAnalysis.openWork(work);
    else dataAnalysis.lookAt(path);
  };

  const showOutputs = () => handleNavigate({ section: "outputs" });
  const showWriting = () => handleNavigate({ section: "writing" });
  const showThesisSettings = () => {
    handleNavigate({ section: "settings" });
    setTimeout(() => document.getElementById("thesis-settings")?.scrollIntoView({ block: "start" }), 0);
  };
  const showResult = (id: string) => {
    outputs.select(id);
    showOutputs();
  };

  /** Counts how often the page of the plans was asked for; 0 when it is closed. */
  const [plansAsked, setPlansAsked] = useState(0);
  const openPlans = useRef(() => {});
  openPlans.current = () => {
    showOutputs();
    setPlansAsked((n) => n + 1);
  };
  const plans = usePlans(outputs.plans, outputs.items, outputs.chapter, useCallback(() => openPlans.current(), []));

  /** My data and Analysis are two sides of one page, so going to either also chooses the side. */
  const { tab, setTab } = dataAnalysis;
  const analysing = tab === "analyse" && !dataAnalysis.look && !dataAnalysis.measuring;
  const [dataSide, setDataSide] = useState<"check" | "prepare" | "history">("check");
  if (tab !== "analyse" && tab !== dataSide) setDataSide(tab);
  const [startChooser, setStartChooser] = useState(false);
  const openMenu = (id: MenuId) => {
    setStartChooser(false);
    if (id === "analyse") {
      // The same entry again goes back to the list of analyses.
      if (activeSection === "data" && analysing) dataAnalysis.setPicking(true);
      setTab("analyse");
    } else if (id === "data") setTab(dataSide);
    handleNavigate({ section: id === "analyse" ? "data" : id === "study" ? "research" : id });
  };
  /** The question of how the rows of the file go together. */
  const sayRows = () => {
    lastPlace.going = { id: "qn-design" };
    openMenu("data");
    setTab("prepare");
  };
  const openChooser = () => {
    openMenu("analyse");
    dataAnalysis.setPicking(true);
    setStartChooser(true);
  };
  /** Leads to the list of analyses, above which a proposal of an assistant app stands. An analysis that is open would hide it. */
  const showProposal = () => {
    openMenu("analyse");
    if (dataAnalysis.look || dataAnalysis.measuring) dataAnalysis.cancelLook();
    dataAnalysis.setPicking(true);
  };
  /** Leads to the plan that did not come to its end, with its data open. */
  const showUnfinished = async ({ record, rest }: NonNullable<typeof plan.unfinished>) => {
    openMenu("analyse");
    if (dataAnalysis.look || dataAnalysis.measuring) dataAnalysis.cancelLook();
    if (plan.plan?.id !== record.id) await dataAnalysis.openWork(workFor(rest, dataAnalysis.offer), rest.entry);
    dataAnalysis.setPicking(true);
  };
  const [firstPaper, setFirstPaper] = useState<"method" | "slides">("method");
  const openPapers = (first: typeof firstPaper) => {
    setFirstPaper(first);
    handleNavigate({ section: "papers" });
  };

  /** The open data came from several measurements, whose files can change too. */
  const combined = (openData ? openSource?.type === "file" : offer !== null) ? openEntry(outputs.shelf)?.combined : undefined;
  /** What the results and the open data were read from. */
  const behind = useMemo(
    () => [...(combined ? combined.times.map(({ path, sheet, encoding, reading }, i) => ({ source: { type: "file" as const, path }, sheet, encoding, reading, ...combined.read[i] })) : []), ...outputs.items.flatMap((i) => (i.kind === "analysis" && i.made ? [i.made.work] : [])), ...(openData && openSource ? [{ ...openData, source: openSource }] : offer ? [offer] : [])],
    [outputs.items, openData, openSource, offer, combined],
  );
  const { files } = useFilesNow(behind, ({ source }) => source.type === "file" && isFar(source, outputs.path) && !knows(source.path));
  /** Leads to the panel that calculates results again, which stands on the page of the output. */
  const again = (steps: Step[], atOnce = false) => {
    showOutputs();
    void repeat.show(steps, atOnce ? (step) => titleOf(step, locale) : undefined);
  };
  const old = outputs.items.filter(isStep).filter((i) => isItemOutOfDate(i, openData, files));
  // Every look compares all results with the preparation, so it is kept until one of them changes.
  const touched = useMemo(() => touchedBy(outputs.items, preparedNow), [outputs.items, preparedNow]);
  const unsure = useMemo(() => unsureOf(outputs.items, preparedNow), [outputs.items, preparedNow]);
  const unsaid = useMemo(() => {
    const some = new Set(outputs.items.filter((i) => sharesUnsaid(i, openData)).map((i) => i.id));
    return (item: OutputItem) => some.has(item.id);
  }, [outputs.items, openData]);
  const today: DataToday = {
    files,
    unsaid,
    old,
    preparedNow,
    again: repeat.state === "running" || repeat.state === "opening" ? null : again,
    touched: touched.filter((t) => !old.includes(t.step)),
    hypothesesOf: (some) => hypothesesOn(some, outputs.chapter),
    wouldTouch: (next) => wouldTouch(outputs.items, openNow, next),
    unsure: unsure.filter((u) => !old.includes(u.step)),
    wouldBeUnsure: (next) => wouldBeUnsure(outputs.items, openNow, next),
    results: outputs.items.filter(isStep).length,
  };
  /** New answers in the file: the app reads it again, and the person looks through them first. */
  const openNew = () => {
    openMenu("data");
    setTab("check");
    void (openData ? dataAnalysis.refresh() : dataAnalysis.restore(undefined, true));
  };
  const combineAgain = () => {
    openMenu("data");
    dataAnalysis.measure([], openEntry(outputs.shelf));
  };
  const aboutData = DATA_SECTIONS.includes(activeSection) && !dataAnalysis.look && !dataAnalysis.measuring && !(activeSection === "outputs" && repeat.shown);

  const openPage = (section: "chapter" | "prior" | "papers") => (section === "papers" ? openPapers("method") : handleNavigate({ section }));
  /** What stands on the start page about a template: what the open thesis would give, or one that was opened. */
  const [template, setTemplate] = useState<{ open: Template; name: string } | "save" | null>(null);
  const theses = useTheses({
    outputs,
    analysis: dataAnalysis,
    blocked: repeat.state === "running" || repeat.state === "opening" || scripts.running,
    onSwitched: () => {
      forgetPlaces();
      thesis.close();
      // A repeat that was stopped would go on in the wrong list.
      repeat.close();
      setPlansAsked(0);
      setQuestion(null);
      setTalk(NO_TALK);
      setTemplate(null);
      plan.clear();
      map.clear();
      change.clear();
      // Every other page may be about something that only the last thesis had.
      if (activeSection !== "outputs") handleNavigate({ section: "home" });
    },
  });
  useClosing(() => theses.setNotice({ lines: [(w) => w.running], warn: true }));
  /** The hypothesis that the page of the chapter opens at. */
  const [chapterAt, setChapterAt] = useState<string | null>(null);
  /** A request from any page goes to the map, which shows what it would change. */
  const request = (text: string) => {
    change.begin(text);
    openMenu("map");
  };
  /** The comment that the page of comments opens at. */
  const [commentAt, setCommentAt] = useState<string | null>(null);
  const showComment = (id: string | null) => {
    setCommentAt(id);
    handleNavigate({ section: "comments" });
  };
  const answerComment = (card: CommentCard) => {
    change.beginComment(card, (choices) => (openData ? sentenceOf(openData, choices, locale) : ""), locale);
    openMenu("map");
  };
  /** A question goes to the page that answers from the results, ready to send. */
  const askResults = (question: string) => {
    setTalk((talk) => ({ ...talk, question, ready: true }));
    handleNavigate({ section: "ask" });
  };
  const ask = (text: string) => (isQuestion(text) ? askResults(text) : request(text));
  const openTemplate = async (path: string) => {
    theses.setNotice(null);
    try {
      const open = readTemplate(await api.openOutputFile(path));
      if (!open) throw "data_error|output_unreadable|";
      setTemplate({ open, name: fileNameOf(path).replace(/\.[^.]+$/, "") });
      openMenu("home");
    } catch (e) {
      theses.setNotice({ lines: [() => (String(e).includes("output_unreadable") ? templateText[locale].start.notTemplate : explainOutputError(e, locale))], wrong: true });
    }
  };
  const chooseTemplate = async () => {
    const path = await pickOpenFileDialog(templateText[locale].open, TEMPLATE_EXTENSION, templateText[locale].fileKind);
    if (path) await openTemplate(path);
  };
  const beginFrom = (name: string, { work, file, job, chapter, look }: Beginning) =>
    theses.begin(work, name, () => {
      takeLook(look);
      if (chapter) outputs.setChapter(chapter);
      showOutputs();
      void repeat.begin(file, job);
    });
  /** What a file is, is known by its name, so there is one way in for all of them. */
  const openFile = (path: string) => {
    const kind = droppedAs(path);
    if (kind === "thesis") theses.open(path);
    else if (kind === "template") void openTemplate(path);
    else if (kind === "study") void theses.arrive(path);
    else if (kind === "spss") {
      showOutputs();
      outputs.addSpss(path);
    } else {
      openMenu("data");
      dataAnalysis.lookAt(path);
    }
  };
  const takeFiles = (paths: string[]) => {
    if (theses.inDialog) return;
    if (theses.busy) return theses.setNotice({ lines: [(w) => w.wait], warn: true });
    const path = firstToOpen(paths);
    const nameOf = (p: string) => p.split(/[\\/]/).pop() ?? p;
    // On the page of the map a Word file is the plan, and after it the questionnaire.
    const word = paths.find((p) => /\.docx$/i.test(p));
    if (activeSection === "map" && word && (!map.map || map.map.state === "finished")) {
      theses.setNotice(null);
      void (map.plan ? map.readQuestionnaire(word) : map.readPlan(word));
      return;
    }
    if (!path) return theses.setNotice({ lines: [(w) => w.dropUnknown(nameOf(paths[0]))], warn: true });
    theses.setNotice(paths.length > 1 ? { lines: [(w) => w.dropFirst(nameOf(path))] } : null);
    openFile(path);
  };
  const held = useFileDrop(takeFiles);
  /** As it is when the window of files closes, not when it opened. */
  const taking = useRef(takeFiles);
  taking.current = takeFiles;
  const chooseFile = async () => {
    if (theses.busy) return theses.setNotice({ lines: [(w) => w.wait], warn: true });
    const { openAny, anyKind } = thesesText[locale];
    const path = await pickAnyFileDialog(openAny, anyKind);
    if (path) taking.current([path]);
  };
  /** Asks where the data of the open thesis are now. Whoever closes the window stays where they were, with the notice. */
  const findData = async () => {
    const { offer, farPlace } = dataAnalysis;
    // A place on another computer was never looked at. The page says why, and offers to open it.
    const canAsk = api.isTauri() && offer?.source.type === "file" && !farPlace;
    const path = canAsk ? await pickDataFileDialog(thesesText[locale].findNamed(offer.fileName)) : null;
    if (canAsk && !path) return;
    // Something else was opened while the window stood there.
    if (waiting.current.offer !== offer) return;
    // Other files can be missing as well. They are looked for beside the one that was shown, and the notice says what is left.
    // Without a window the page asks from here on, so the notice no longer does.
    theses.setNotice((now) => (now?.missing ? { ...now, dataMissing: path !== null } : null));
    // The page says whether it is the right file.
    openMenu("analyse");
    if (path) await waiting.current.restore(path);
  };
  const waiting = useRef(dataAnalysis);
  waiting.current = dataAnalysis;
  const saveForSpss = useDataForSpss(dataAnalysis, theses);
  /** The result whose R code is open, from its menu on the page or in the list at the side. */
  const [codeOf, setCodeOf] = useState<string | null>(null);
  const code = { of: codeOf, show: setCodeOf };
  const showChapter = (at?: string) => {
    setChapterAt(at ?? null);
    handleNavigate({ section: "chapter" });
  };
  /** Where the app holds what a point of the thesis needs. */
  /** The result was opened from the results chapter, so Output leads back there. */
  const [fromChapter, setFromChapter] = useState(false);
  if (fromChapter && activeSection !== "outputs") setFromChapter(false);
  /** Opens the choices of a result on the page of the analyses. The result stays as it is. */
  const changeChoices = async (item: AnalysisItem & { made: Made }) => {
    const { preparedNow } = today;
    const now = preparedNow(item.made);
    const isOpen = now !== null && openData !== null && isOpenData(item.made, now, outputs.shelf, openData);
    openMenu("analyse");
    await dataAnalysis.reopen(item, isOpen);
  };
  const openForReport = (place: ReportPlace) => {
    if (place === "chapter") return showChapter();
    if (place === "prior") return handleNavigate({ section: "prior" });
    if (place === "papers") return openPapers("method");
    openMenu(place === "analyse" ? "analyse" : "data");
    if (place === "prepare") setTab("prepare");
  };
  const showCode = (id: string) => {
    showResult(id);
    setCodeOf(id);
  };

  const needsStudy = STUDY_SECTIONS.includes(activeSection) || activeSection === "settings";

  const { data } = dataAnalysis;
  const opened = openEntry(outputs.shelf);
  const shownItems = useMemo(() => itemsIn(readItems, outputs.words, locale), [readItems, outputs.words, locale]);
  const menuPlace = (id: MenuId, label: string, also?: string): Place => ({ id, label, also, open: () => openMenu(id) });
  const page = (section: NavSection, label: string, also?: string): Place => ({ id: section, label, also, open: () => handleNavigate({ section }) });
  const hasResults = outputs.items.some((i) => i.kind === "analysis");
  const places: Place[] = [
    menuPlace("home", tx("Start", "البداية")),
    menuPlace("map", thesisMapText[locale].nav, "hypotheses hypothesis research questions فرضيات الفرضيات فروض الفروض أسئلة البحث"),
    menuPlace("plan", planningText[locale].nav, "sample size power scales حجم العينة قوة الاختبار مقاييس"),
    menuPlace("data", dataAnalysisText[locale].nav, "open file excel csv spss prepare questionnaire axes إكسل فتح ملف تجهيز الاستبيان المحاور"),
    menuPlace("analyse", dataAnalysisText[locale].navAnalyse),
    menuPlace("outputs", outputsText[locale].nav, "results export save word excel pdf tables النتائج نتائج تصدير حفظ وورد إكسل جداول"),
    menuPlace("writing", tx("Thesis", "الرسالة")),
    page("chapter", chapterText[locale].open, "chapter four results chapter الفصل الرابع فصل النتائج"),
    ...(outputs.items.length > 0 ? [page("thesis", thesisText[locale].open)] : []),
    page("words", wordsText[locale].open),
    page("comments", commentsText[locale].open),
    page("reporting", toReportText[locale].open),
    ...(hasResults ? [page("papers", papersText[locale].open), page("prior", priorText[locale].open), page("viva", vivaText[locale].open), page("versions", versionsText[locale].open), ...(loadAiSettings().on ? [page("ask", assistantText[locale].ask.open)] : [])] : []),
    menuPlace("scripts", scriptText[locale].nav),
    menuPlace("study", tx("Study in a folder", "دراسة في مجلد")),
    menuPlace("checks", dataAnalysisText[locale].checksLink),
    menuPlace("settings", t.nav.settings),
  ];
  const session = template === "save" ? snapshot() : null;
  const templatePanel =
    template === "save"
      ? data && session && <TemplateSave outputs={outputs} work={session} data={data} now={openNow} name={theses.name ?? thesesText[locale].defaultName} onClose={() => setTemplate(null)} />
      : template && <TemplateStart key={template.name} template={template.open} name={template.name} onBegin={(b) => beginFrom(template.name, b)} onClose={() => setTemplate(null)} />;
  const openAnalysis = (kind: Parameters<typeof rememberKind>[0]) => {
    setTab("analyse");
    if (data) {
      rememberKind(kind);
      dataAnalysis.askNew({ kind });
    }
    handleNavigate({ section: "data" });
  };

  return (
    <DataTodayContext.Provider value={today}>
    <PlansContext.Provider value={plans}>
    <ThesisNamesProvider outputs={outputs} data={data} onOpenPage={() => handleNavigate({ section: "words" })}>
      <AppShell
        activeSection={activeSection}
        fileMenu={<FileMenu theses={theses} items={told.items} onOpen={chooseFile} onSaveData={data ? saveForSpss : null} onSettings={showThesisSettings} onSaveTemplate={() => (setTemplate("save"), openMenu("home"))} onStartTemplate={chooseTemplate} />}
        analysing={analysing}
        onOpenMenu={openMenu}
        file={data && { name: opened?.name ?? data.fileName, facts: tx(`rows: ${data.rows}, columns: ${fileColumnNames(data).length}`, `الصفوف: ${data.rows}، الأعمدة: ${fileColumnNames(data).length}`) }}
        results={outputs.items.length}
        pages={places}
        request={<RequestButton onAsk={ask} />}
        find={<FindBox pages={places} results={shownItems.map((i) => ({ id: i.id, label: titleOf(i, locale), open: () => showResult(i.id) }))} onAnalysis={openAnalysis} />}
        onSelectSection={(section) => handleNavigate({ section })}
        onNavigate={handleNavigate}
        focusTarget={focusTarget}
        workspaces={workspaces}
        overview={overview}
        onSelectWorkspace={handleSelectWorkspace}
        activeRun={activeRun}
        rAvailable={runtime?.rAvailable ?? null}
        sidebar={
          activeSection === "outputs" && outputs.items.length > 0
            ? { label: outputsText[locale].listTitle, content: <OutputsList outputs={told} theses={theses} code={code} data={dataAnalysis.data} /> }
            : undefined
        }
        onOpenMonitor={() =>
          handleNavigate({
            section: "analysis",
            analysisId: activeRun?.analysisId,
            runId: activeRun?.id,
          })
        }
      >
        <ThesisNotices
          theses={theses}
          error={outputs.error}
          missingFile={dataAnalysis.data ? null : (dataAnalysis.offer?.fileName ?? null)}
          busy={dataAnalysis.busy !== null}
          onFindData={() => void findData()}
          onCheck={(ids) => again(outputs.items.filter(isStep).filter((i) => ids.includes(i.id)))}
        />
        {aboutData && <DataNotice analysis={dataAnalysis} onCheck={activeSection === "data" && !analysing} onResults={activeSection === "outputs"} onOpenNew={openNew} combined={combined} onCombine={combineAgain} />}
        {plan.plan?.from === "claude" && plan.plan.state === "open" && !(activeSection === "data" && analysing && dataAnalysis.picking) && (
          <div className="callout callout-info row-wrap" role="status">
            <span>{assistantText[locale].claude.proposal(plan.plan.steps.length)}</span>
            <button type="button" className="btn btn-sm" onClick={showProposal}>
              {assistantText[locale].claude.look}
            </button>
          </div>
        )}
        {plan.unfinished && !(activeSection === "data" && analysing && dataAnalysis.picking && plan.plan?.id === plan.unfinished.record.id) && (
          <div className="callout callout-info row-wrap" role="status">
            <span>{assistantText[locale].plan.left.notice(plan.unfinished.results.filter((r) => r !== null).length, plan.unfinished.results.length)}</span>
            <button type="button" className="btn btn-sm" disabled={dataAnalysis.busy !== null} onClick={() => void showUnfinished(plan.unfinished!)}>
              {assistantText[locale].plan.left.look}
            </button>
            <button type="button" className="btn btn-sm" onClick={() => plan.leave(plan.unfinished!.record.id)}>
              {assistantText[locale].plan.left.leave}
            </button>
          </div>
        )}
        {held && (
          <div className="drop-window" role="status">
            <strong>{thesesText[locale].drop}</strong>
            <span>{thesesText[locale].dropHint}</span>
          </div>
        )}
        <PageGuard key={activeSection} onHome={() => handleNavigate({ section: "home" })}>
        {activeSection === "home" && <HomeView analysis={dataAnalysis} outputs={outputs} planning={planning} onOpen={openMenu} onChooser={openChooser} onOpenFile={chooseFile} theses={theses} rSetup={rSetup ?? rReady} onTemplate={chooseTemplate} template={templatePanel} />}
        {activeSection === "writing" && (
          <WritingView outputs={told} data={dataAnalysis.data} lines={thesis.lines} onOpen={(section) => (section === "papers" ? openPapers("method") : handleNavigate({ section }))} onSlides={() => openPapers("slides")} onAnalyse={() => openMenu("analyse")} />
        )}
        {activeSection === "map" && (
          <ThesisMapView
            map={map}
            change={change}
            session={dataAnalysis}
            outputs={told}
            rSetup={rSetup}
            onShowResult={showResult}
            onCode={showCode}
            onChapter={showChapter}
            onData={() => openMenu("data")}
            onCheck={() => { openMenu("data"); setTab("check"); }}
            onRows={sayRows}
            onSettings={() => openMenu("settings")}
            empty={!theses.hasWork}
            onOwn={() => void theses.start()}
            onAsk={ask}
            onQuestion={askResults}
            onAnswer={answerComment}
            onComments={showComment}
            answers={talk.answers.length}
            onAnswers={() => handleNavigate({ section: "ask" })}
          />
        )}
        {activeSection === "plan" && <PlanView planning={planning} onAnalyse={analyseResponses} />}
        {activeSection === "data" && <DataAnalysisView session={dataAnalysis} plan={plan} onShowResult={showResult} history={history} planning={planning} outputs={outputs} startChooser={startChooser} rSetup={rSetup ?? rReady} onPage={openPage} onChooseAnalysis={() => openMenu("analyse")} onShowOutputs={() => handleNavigate({ section: "outputs" })} onSaveData={saveForSpss} isMapBegun={Boolean(map.map || map.plan)} onMap={() => openMenu("map")} />}
        {activeSection === "scripts" && (
          <ScriptsView session={scripts} data={dataAnalysis.data} onOpenData={() => openMenu("data")} onShowOutputs={() => handleNavigate({ section: "outputs" })} />
        )}
        {activeSection === "outputs" && (
          <OutputsView outputs={told} analysis={dataAnalysis} repeat={repeat} onAnalyse={() => openMenu("analyse")} onData={() => { openMenu("data"); setTab("check"); }} onVersions={() => handleNavigate({ section: "versions" })} onPage={openPage} onChange={changeChoices} onHypothesis={showChapter} onBack={fromChapter ? () => showChapter(outputs.chapter?.hypotheses.find((h) => h.results.some((r) => r.itemId === outputs.selected?.id))?.id) : null} theses={theses} code={code} onOpenFile={chooseFile} plansAsked={plansAsked} onClosePlans={() => setPlansAsked(0)} />
        )}
        {activeSection === "thesis" && (
          <ThesisView
            session={thesis}
            items={told.items}
            chapter={told.chapter}
            data={dataAnalysis.data}
            onShowResult={showResult}
            onBack={showWriting}
          />
        )}
        {activeSection === "chapter" && (
          <ChapterView
            outputs={told}
            data={dataAnalysis.data}
            change={change}
            busy={dataAnalysis.busy !== null}
            at={chapterAt}
            onShown={() => setChapterAt(null)}
            onShowResult={(id) => (showResult(id), setFromChapter(true))}
            onBack={showWriting}
            onChooser={openChooser}
            onMap={() => openMenu("map")}
            onData={() => openMenu("data")}
            onRows={sayRows}
          />
        )}
        {activeSection === "viva" && <VivaView outputs={told} lines={thesis.lines} at={question} onGoTo={setQuestion} onShowResult={showResult} onBack={showWriting} />}
        {activeSection === "papers" && <PapersView outputs={told} data={dataAnalysis.data} preparation={dataAnalysis.preparation} choices={dataAnalysis.choices} busy={dataAnalysis.busy !== null} onMeanings={(meanings) => dataAnalysis.prepareWith(() => ({ meanings }))} first={firstPaper} onOpenData={() => openMenu("data")} onBack={showWriting} />}
        {activeSection === "versions" && <VersionsView items={outputs.items} chapter={outputs.chapter} path={outputs.path} onShowResult={showResult} onBack={showOutputs} />}
        {activeSection === "comments" && <CommentsView outputs={told} data={dataAnalysis.data} preparation={dataAnalysis.preparation} session={change} at={commentAt} onAnswer={answerComment} onSettings={() => openMenu("settings")} onGoTo={(section) => (section === "data" ? openMenu("analyse") : handleNavigate({ section }))} onShowResult={showResult} onBack={showWriting} />}
        {activeSection === "prior" && <PriorStudiesView outputs={told} data={dataAnalysis.data} onShowResult={showResult} onBack={showWriting} />}
        {activeSection === "ask" && (
          <AskResultsView
            items={told.items}
            chapter={told.chapter}
            data={dataAnalysis.data}
            talk={talk}
            onTalk={setTalk}
            onShowResult={showResult}
            onCode={showCode}
            onChapter={showChapter}
            onRequest={(text) => {
              // The words are on the other page now.
              setTalk((talk) => (talk.question.trim() === text ? { ...talk, question: "", ready: false } : talk));
              request(text);
            }}
            onSettings={() => openMenu("settings")}
            back={askedFrom === "writing" ? assistantText[locale].back : thesisMapText[locale].title}
            onBack={askedFrom === "writing" ? showWriting : () => openMenu("map")}
          />
        )}
        {activeSection === "reporting" && <ReportingView outputs={told} data={dataAnalysis.data} onOpen={openForReport} onBack={showWriting} />}
        {activeSection === "words" && <WordsView items={outputs.items} onBack={showWriting} />}
        {activeSection === "checks" && <NumberChecksView />}
        {needsStudy && !overview && loadState === "loading" && <p role="status">{t.common.loading}</p>}
        {needsStudy && !overview && loadState === "failed" && (
          <div className="callout callout-err" role="alert" style={{ marginBottom: 24 }}>
            <AlertTriangle size={16} aria-hidden="true" />
            <div className="stack" style={{ gap: 8 }}>
              <strong>{tx("Your study could not be loaded", "لم نتمكن من فتح دراستك")}</strong>
              <span>
                {tx(
                  "Your files are where you left them, and nothing was changed.",
                  "ملفاتك في مكانها ولم يتغير فيها شيء.",
                )}{" "}
                <bdi dir="auto">{tb(loadError)}</bdi>
              </span>
              <div>
                <button type="button" className="btn" onClick={loadApp}>
                  {tx("Try again", "حاول مرة أخرى")}
                </button>
              </div>
            </div>
          </div>
        )}
        {activeSection === "research" && (overview || loadState === "ready" || (loadState === "failed" && adapters.length > 0)) && (
          <ResearchView
            key={activeWorkspaceId ?? "none"}
            overview={overview}
            demoFixtures={demoFixtures}
            onRegisterPath={handleRegisterPath}
            onRefresh={refreshAll}
            onNavigate={handleNavigate}
          />
        )}
        {activeSection === "analysis" && (
          <AnalysisMonitorView
            key={activeWorkspaceId ?? "none"}
            overview={overview}
            focusTarget={focusTarget}
            activeRun={activeRun}
            onRefresh={refreshAll}
            onNavigate={handleNavigate}
          />
        )}
        {activeSection === "results" && (
          <ResultsCompareView
            key={activeWorkspaceId ?? "none"}
            overview={overview}
            focusTarget={focusTarget}
            onRefresh={refreshAll}
            onNavigate={handleNavigate}
          />
        )}
        {activeSection === "evidence" && (
          <EvidenceReportsView
            key={activeWorkspaceId ?? "none"}
            overview={overview}
            focusTarget={focusTarget}
            onRefresh={refreshAll}
            onNavigate={handleNavigate}
          />
        )}
        {activeSection === "settings" && (
          <SettingsView
            runtime={runtime}
            adapters={adapters}
            activeWorkspace={overview?.workspace ?? null}
            thesis={theses.path ? theses.name : null}
            rSetup={rSetup ?? rReady}
            claude={claude}
            onRuntimeChange={changeRuntime}
          />
        )}
        </PageGuard>
      </AppShell>
    </ThesisNamesProvider>
    </PlansContext.Provider>
    </DataTodayContext.Provider>
  );
};

export const App: React.FC = () => (
  <I18nProvider initialLocale={savedLocale()}>
    <PageGuard>
      <WorkspaceApp />
    </PageGuard>
  </I18nProvider>
);

export default App;
