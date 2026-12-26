import React, { useEffect, useRef, useState } from "react";
import { BadgeCheck, BookOpenText, ChartColumn, ClipboardList, Code, FileSpreadsheet, FolderOpen, House, Languages, ListChecks, PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen, Settings, Table2, Waypoints } from "lucide-react";
import { Mixed } from "./Mixed";
import type { FocusTarget, NavSection, RunRecord, Workspace, WorkspaceOverview } from "../types/domain";
import { useI18n } from "../i18n";
import { dataAnalysisText } from "../i18n/dataAnalysis";
import { outputsText } from "../i18n/outputs";
import { planningText } from "../i18n/planning";
import { scriptText } from "../i18n/scripts";
import { thesisMapText } from "../i18n/thesisMap";
import { shortNameById, shortName } from "../study/names";
import {
  GROUP_LABELS,
  STATE_LABELS,
  groupOf,
  hypothesisTable,
  outlineItems,
  studyState,
  type OutlineGroupId,
  type StudyState,
} from "../study/outline";
import { StateIcon } from "./StateIcon";

/** The entry of the menu that a page belongs to. */
export type MenuId = "home" | "map" | "plan" | "data" | "analyse" | "outputs" | "writing" | "scripts" | "study" | "checks" | "settings";
export const STUDY_SECTIONS: readonly NavSection[] = ["research", "analysis", "results", "evidence"];
const WRITING_SECTIONS: readonly NavSection[] = ["writing", "thesis", "chapter", "viva", "papers", "comments", "prior", "words"];

export function menuOf(section: NavSection, analysing: boolean): MenuId {
  if (section === "data") return analysing ? "analyse" : "data";
  if (section === "versions") return "outputs";
  // Its questions are written in the field of the map.
  if (section === "ask") return "map";
  if (WRITING_SECTIONS.includes(section)) return "writing";
  if (STUDY_SECTIONS.includes(section)) return "study";
  return section as MenuId;
}

interface AppShellProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  /** The Analysis page and the My data page are two sides of one open file. */
  analysing: boolean;
  onOpenMenu: (id: MenuId) => void;
  /** The File menu, the name of the open thesis and what is saved of it. */
  fileMenu?: React.ReactNode;
  /** The open data file, shown on every page. */
  file: { name: string; facts: string } | null;
  /** How many saved results there are. */
  results: number;
  /** The box that finds pages, analyses and results. */
  find: React.ReactNode;
  onNavigate: (target: FocusTarget) => void;
  focusTarget: FocusTarget | null;
  workspaces: Workspace[];
  overview: WorkspaceOverview | null;
  onSelectWorkspace: (workspaceId: string) => void;
  activeRun: RunRecord | null;
  /** null while R has not answered yet. */
  rAvailable: boolean | null;
  onOpenMonitor: () => void;
  /** The way to ask for a change from any page. */
  request?: React.ReactNode;
  /** A list beside the page, such as the saved results. */
  sidebar?: { label: string; content: React.ReactNode };
  children: React.ReactNode;
}

const FOLD_KEY = "thesis-studio-menu-folded";

function savedFold(): boolean {
  try {
    return localStorage.getItem(FOLD_KEY) === "yes";
  } catch {
    return false;
  }
}

const OUTLINE_GROUPS: OutlineGroupId[] = ["sample", "measurement", "hypotheses"];

export const AppShell: React.FC<AppShellProps> = ({
  activeSection,
  analysing,
  onOpenMenu,
  fileMenu,
  file,
  results,
  request,
  find,
  onSelectSection,
  onNavigate,
  focusTarget,
  workspaces,
  overview,
  onSelectWorkspace,
  activeRun,
  rAvailable,
  onOpenMonitor,
  sidebar,
  children,
}) => {
  const { locale, setLocale, t, tx } = useI18n();
  const workspace = overview?.workspace ?? null;
  const mainRef = useRef<HTMLElement | null>(null);
  const [folded, setFolded] = useState(savedFold);
  const fold = () => {
    setFolded(!folded);
    try {
      localStorage.setItem(FOLD_KEY, folded ? "no" : "yes");
    } catch {
      // Private storage unavailable: the choice lasts for this session only.
    }
  };
  const FoldIcon = locale === "ar" ? (folded ? PanelRightOpen : PanelRightClose) : folded ? PanelLeftOpen : PanelLeftClose;

  // A button inside the page can take itself away by navigating. Keyboard and screen-reader users continue from the new title.
  useEffect(() => {
    if (!focusTarget || (document.activeElement && document.activeElement !== document.body)) return;
    const title = mainRef.current?.querySelector<HTMLElement>("h1");
    title?.setAttribute("tabindex", "-1");
    title?.focus({ preventScroll: true });
  }, [activeSection, focusTarget]);

  const outline = overview ? outlineItems(overview.catalog) : [];
  const states = new Map(outline.map((i) => [i.definition.id, studyState(i)]));
  const hypTable = overview ? hypothesisTable(overview) : null;
  const legend: StudyState[] = ["verified", "review", "locked", "inadmissible"];
  if ([...states.values()].includes("ready")) legend.push("ready");

  const showsHypotheses =
    activeSection === "results" && Boolean(hypTable) && !focusTarget?.tab && !focusTarget?.analysisId && !focusTarget?.artifactId;
  const currentAnalysis =
    activeSection === "results" || activeSection === "analysis" ? focusTarget?.analysisId : undefined;

  const current = menuOf(activeSection, analysing);
  const menuButton = (id: MenuId, Icon: typeof House, label: string, small = false, count = 0) => (
    <button key={id} type="button" className={`nav-item${small ? " nav-small" : ""}`} data-menu={id} title={folded ? label : undefined} aria-current={current === id ? "page" : undefined} onClick={() => onOpenMenu(id)}>
      <Icon size={small ? 16 : 18} aria-hidden="true" />
      <span className="nav-label">{label}</span>
      {count > 0 && (
        <span className="nav-count" aria-label={tx(`${count} saved`, `المحفوظ: ${count}`)}>
          {count}
        </span>
      )}
    </button>
  );
  const studyPage = (id: NavSection, label: string) => (
    <button key={id} type="button" className="study-page" aria-current={activeSection === id ? "page" : undefined} onClick={() => onSelectSection(id)}>
      {label}
    </button>
  );

  return (
    <div className="app-shell" data-folded={folded || undefined}>
      <a className="skip-link" href="#main-content" onClick={(e) => { e.preventDefault(); mainRef.current?.focus(); }}>
        {tx("Skip to the page", "انتقل إلى محتوى الصفحة")}
      </a>
      <header className="topbar">
        <button type="button" className="nav-fold" onClick={fold} aria-expanded={!folded} aria-label={tx("Names in the menu", "أسماء القائمة")} title={folded ? tx("Show the names of the menu", "أظهر أسماء القائمة") : tx("Fold the menu for a wider page", "صغّر القائمة لتتسع الصفحة")}>
          <FoldIcon size={19} aria-hidden="true" />
        </button>
        <div className="brand">
          <svg className="brand-mark" viewBox="0 0 32 32" aria-hidden="true">
            <rect width="32" height="32" rx="9" />
            <path d="M9 22v-5M16 22V10M23 22v-8" />
          </svg>
          <span dir="ltr">{t.appName}</span>
        </div>
        {fileMenu}
        {file && (
          <button type="button" className="top-file" onClick={() => onOpenMenu("data")} title={tx("Open My data", "افتح صفحة بياناتي")}>
            <FileSpreadsheet size={17} aria-hidden="true" />
            <Mixed>{file.name}</Mixed>
            <span>{file.facts}</span>
          </button>
        )}
        <div className="topbar-end">
          {request}
          {find}
          <button
            type="button"
            className="top-language"
            data-language-switch
            lang={locale === "ar" ? "en" : "ar"}
            onClick={() => setLocale(locale === "en" ? "ar" : "en")}
            aria-label={tx("العربية: Switch interface language", "English: Switch interface language")}
          >
            <Languages size={17} aria-hidden="true" />
            {locale === "en" ? "العربية" : "English"}
          </button>
        </div>
      </header>

      <div className="sidebar">
        <nav className="nav-list" aria-label={tx("Main sections", "الأقسام الرئيسية")}>
          {menuButton("home", House, tx("Start", "البداية"))}
          {menuButton("map", Waypoints, thesisMapText[locale].nav)}
          {menuButton("plan", ClipboardList, planningText[locale].nav)}
          {menuButton("data", Table2, dataAnalysisText[locale].nav)}
          {menuButton("analyse", ChartColumn, dataAnalysisText[locale].navAnalyse)}
          {menuButton("outputs", ListChecks, outputsText[locale].nav, false, results)}
          {menuButton("writing", BookOpenText, tx("Thesis", "الرسالة"))}
          <hr />
          {menuButton("scripts", Code, scriptText[locale].nav, true)}
          {menuButton("study", FolderOpen, tx("Study in a folder", "دراسة في مجلد"), true)}
          <span className="nav-space" />
          {menuButton("checks", BadgeCheck, dataAnalysisText[locale].checksLink, true)}
          {menuButton("settings", Settings, t.nav.settings, true)}
        </nav>
        <footer className="statusbar">
          <span>{t.localOnlyNote}</span>
          {rAvailable === null ? (
            <span>{tx("Looking for R...", "نبحث عن برنامج R...")}</span>
          ) : rAvailable ? (
            <span>{tx("R is ready", "برنامج R جاهز")}</span>
          ) : (
            <span>
              {tx("R was not found. You only need it to run analyses.", "برنامج R غير موجود، وستحتاجه عند تشغيل التحليل فقط.")}{" "}
              <button type="button" onClick={() => onSelectSection("settings")}>
                {tx("Set up R", "إعداد R")}
              </button>
            </span>
          )}
        </footer>
      </div>

      <div className="work-area">
        {activeRun && (
          <div className="active-job-banner" role="status" aria-live="polite">
            <span>
              <strong>{t.activeJobBanner}:</strong>{" "}
              {shortNameById(activeRun.analysisId, locale) ?? activeRun.analysisId}
              {activeRun.checkpointTotal ? (
                <span className="tabular">
                  {" "}
                  ({tx("step", "خطوة")} {activeRun.checkpointCount ?? 0} {tx("of", "من")} {activeRun.checkpointTotal})
                </span>
              ) : null}
            </span>
            <button type="button" className="btn btn-sm btn-primary" onClick={onOpenMonitor}>
              {t.openMonitor}
            </button>
          </div>
        )}
        <div className="work-body">
          {sidebar ? (
            <nav className="sidepanel" aria-label={sidebar.label}>
              {sidebar.content}
            </nav>
          ) : (
            current === "study" &&
            overview && (
              <nav className="sidepanel" aria-label={tx("Study contents", "محتويات الدراسة")}>
                {workspaces.length > 1 && (
                  <select
                    aria-label={tx("Open study", "الدراسة المفتوحة")}
                    className="select study-select"
                    value={workspace?.id ?? ""}
                    onChange={(e) => onSelectWorkspace(e.target.value)}
                  >
                    {workspaces.map((ws) => (
                      <option key={ws.id} value={ws.id}>
                        {locale === "ar" && ws.titleAr ? ws.titleAr : ws.title}
                      </option>
                    ))}
                  </select>
                )}
                {workspace?.syntheticFixture && <p className="study-fictional">{t.syntheticBadge}</p>}
                <div className="study-pages">
                  {studyPage("research", tx("Study summary", "ملخص الدراسة"))}
                  {studyPage("analysis", t.nav.analysis)}
                  {studyPage("results", t.nav.results)}
                  {studyPage("evidence", t.nav.evidence)}
                </div>
                {OUTLINE_GROUPS.map((group) => {
                  const items = outline.filter((i) => groupOf(i) === group);
                  const withHypotheses = group === "hypotheses" && hypTable;
                  if (items.length === 0 && !withHypotheses) return null;
                  return (
                    <React.Fragment key={group}>
                      <h2 className="outline-group">{GROUP_LABELS[group][locale]}</h2>
                      {withHypotheses && (
                        <button
                          type="button"
                          className="outline-item"
                          aria-current={showsHypotheses ? "page" : undefined}
                          onClick={() => onNavigate({ section: "results" })}
                        >
                          <StateIcon state="review" />
                          <span>{tx("Hypothesis results", "نتائج الفرضيات")}</span>
                          <span className="sr-only">{STATE_LABELS.review[locale]}</span>
                        </button>
                      )}
                      {items.map((item) => {
                        const state = states.get(item.definition.id)!;
                        const opensResults = Boolean(item.latestRunId) && state !== "locked";
                        return (
                          <button
                            key={item.definition.id}
                            type="button"
                            className="outline-item"
                            aria-current={currentAnalysis === item.definition.id ? "page" : undefined}
                            onClick={() =>
                              onNavigate({
                                section: opensResults ? "results" : "analysis",
                                analysisId: item.definition.id,
                              })
                            }
                          >
                            <StateIcon state={state} />
                            <span>{shortName(item.definition, locale)}</span>
                            <span className="sr-only">{STATE_LABELS[state][locale]}</span>
                          </button>
                        );
                      })}
                    </React.Fragment>
                  );
                })}

                {outline.length > 0 && (
                  <div className="outline-key" aria-hidden="true">
                    {legend.map((s) => (
                      <span key={s}>
                        <StateIcon state={s} size={13} />
                        {STATE_LABELS[s][locale]}
                      </span>
                    ))}
                  </div>
                )}
              </nav>
            )
          )}
          <main ref={mainRef} className="main-content" id="main-content" tabIndex={-1} key={`${activeSection}${activeSection === "data" ? current : ""}`}>
            {children}
          </main>
        </div>
      </div>
    </div>
  );
};
