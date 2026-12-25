import React, { useEffect, useRef } from "react";
import type { FocusTarget, NavSection, RunRecord, Workspace, WorkspaceOverview } from "../types/domain";
import { useI18n } from "../i18n";
import { dataAnalysisText } from "../i18n/dataAnalysis";
import { outputsText } from "../i18n/outputs";
import { planningText } from "../i18n/planning";
import { scriptText } from "../i18n/scripts";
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

interface AppShellProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  onNavigate: (target: FocusTarget) => void;
  focusTarget: FocusTarget | null;
  workspaces: Workspace[];
  overview: WorkspaceOverview | null;
  onSelectWorkspace: (workspaceId: string) => void;
  activeRun: RunRecord | null;
  /** null while R has not answered yet. */
  rAvailable: boolean | null;
  onOpenMonitor: () => void;
  /** Takes the place of the study contents at the side. */
  sidebar?: { label: string; content: React.ReactNode };
  children: React.ReactNode;
}

const OUTLINE_GROUPS: OutlineGroupId[] = ["sample", "measurement", "hypotheses"];

export const AppShell: React.FC<AppShellProps> = ({
  activeSection,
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

  const navItems: { id: NavSection; label: string }[] = [
    { id: "research", label: t.nav.research },
    { id: "plan", label: planningText[locale].nav },
    { id: "data", label: dataAnalysisText[locale].nav },
    { id: "scripts", label: scriptText[locale].nav },
    { id: "outputs", label: outputsText[locale].nav },
    { id: "analysis", label: t.nav.analysis },
    { id: "results", label: t.nav.results },
    { id: "evidence", label: t.nav.evidence },
  ];

  const navButton = (id: NavSection, label: string) => (
    <button
      key={id}
      type="button"
      className="nav-item"
      aria-current={activeSection === id || (id === "outputs" && ["thesis", "chapter", "viva", "papers", "versions", "comments", "prior"].includes(activeSection)) ? "page" : undefined}
      onClick={() => onSelectSection(id)}
    >
      {label}
    </button>
  );

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content" onClick={(e) => { e.preventDefault(); mainRef.current?.focus(); }}>
        {tx("Skip to the page", "انتقل إلى محتوى الصفحة")}
      </a>
      <header className="topbar">
        <div className="brand" dir="ltr" style={{ textAlign: locale === "ar" ? "right" : "left" }}>
          {t.appName}
        </div>
        <nav className="nav-list" aria-label={tx("Main sections", "الأقسام الرئيسية")}>
          {navItems.map((n) => navButton(n.id, n.label))}
        </nav>
        <div className="topbar-end">
          {workspaces.length > 1 && (
            <select
              aria-label={tx("Open study", "الدراسة المفتوحة")}
              className="study-select"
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
          <button
            type="button"
            className="nav-item"
            data-language-switch
            lang={locale === "ar" ? "en" : "ar"}
            onClick={() => setLocale(locale === "en" ? "ar" : "en")}
            aria-label={tx("Switch interface language to Arabic", "English: Switch interface language")}
          >
            {locale === "en" ? "العربية" : "English"}
          </button>
          {navButton("settings", t.nav.settings)}
        </div>
      </header>

      {sidebar ? (
        <nav className="sidebar" aria-label={sidebar.label}>
          {sidebar.content}
        </nav>
      ) : (
        <nav className="sidebar" aria-label={tx("Study contents", "محتويات الدراسة")}>
          <button
            type="button"
            className="outline-item"
            aria-current={activeSection === "research" ? "page" : undefined}
            onClick={() => onSelectSection("research")}
          >
            <svg className="state-icon" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M2 3.5h12M2 8h12M2 12.5h7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
            {overview ? tx("Study summary", "ملخص الدراسة") : tx("Start", "البداية")}
          </button>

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
      )}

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
        <main ref={mainRef} className="main-content" id="main-content" tabIndex={-1} key={activeSection}>
          {children}
        </main>
      </div>

      <footer className="statusbar">
        {workspace?.syntheticFixture && <span>{t.syntheticBadge}</span>}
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
        <button type="button" aria-current={activeSection === "checks" ? "page" : undefined} onClick={() => onSelectSection("checks")}>
          {dataAnalysisText[locale].checksLink}
        </button>
      </footer>
    </div>
  );
};
