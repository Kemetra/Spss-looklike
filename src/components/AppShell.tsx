import React from "react";
import {
  Activity,
  BarChart3,
  BookOpen,
  FileArchive,
  Languages,
  Settings,
  Table2,
} from "lucide-react";
import type { NavSection, RunRecord, Workspace } from "../types/domain";
import { useI18n } from "../i18n";
import { dataAnalysisText } from "../i18n/dataAnalysis";
import { StatusBadge } from "./StatusBadge";

interface AppShellProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  workspaces: Workspace[];
  activeWorkspace: Workspace | null;
  onSelectWorkspace: (workspaceId: string) => void;
  activeRun: RunRecord | null;
  rAvailable: boolean;
  onOpenMonitor: () => void;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({
  activeSection,
  onSelectSection,
  workspaces,
  activeWorkspace,
  onSelectWorkspace,
  activeRun,
  rAvailable,
  onOpenMonitor,
  children,
}) => {
  const { locale, setLocale, t } = useI18n();

  const navItems: { id: NavSection; label: string; icon: React.ReactNode }[] = [
    { id: "data", label: dataAnalysisText[locale].nav, icon: <Table2 size={17} aria-hidden="true" /> },
    { id: "research", label: t.nav.research, icon: <BookOpen size={17} aria-hidden="true" /> },
    { id: "analysis", label: t.nav.analysis, icon: <Activity size={17} aria-hidden="true" /> },
    { id: "results", label: t.nav.results, icon: <BarChart3 size={17} aria-hidden="true" /> },
    { id: "evidence", label: t.nav.evidence, icon: <FileArchive size={17} aria-hidden="true" /> },
    { id: "settings", label: t.nav.settings, icon: <Settings size={17} aria-hidden="true" /> },
  ];

  return (
    <div className="app-shell">
      <aside className="sidebar" aria-label="Primary navigation">
        <div className="brand-block">
          <div className="brand-mark" aria-hidden="true">
            T
          </div>
          <div style={{ minWidth: 0 }}>
            <div className="brand-title">{t.appName}</div>
            <div className="brand-subtitle">{t.appSubtitle}</div>
          </div>
        </div>

        <nav className="nav-list">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              className="nav-item"
              aria-current={activeSection === item.id ? "page" : undefined}
              onClick={() => onSelectSection(item.id)}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div>{t.localOnlyNote}</div>
          <div className="mono" style={{ fontSize: "0.7rem" }}>
            v0.1.0 · V1 local-first
          </div>
        </div>
      </aside>

      <header className="topbar">
        <div className="topbar-context">
          {workspaces.length > 0 ? (
            <select
              aria-label="Active research workspace"
              className="select"
              style={{ maxWidth: 360, fontWeight: 600 }}
              value={activeWorkspace?.id ?? ""}
              onChange={(e) => onSelectWorkspace(e.target.value)}
            >
              {workspaces.map((ws) => (
                <option key={ws.id} value={ws.id}>
                  {locale === "ar" && ws.titleAr ? ws.titleAr : ws.title}
                </option>
              ))}
            </select>
          ) : (
            <span className="topbar-study-name" style={{ color: "var(--text-muted)" }}>
              {t.noWorkspace}
            </span>
          )}

          {activeWorkspace && (
            <>
              <StatusBadge status={activeWorkspace.health} />
              {activeWorkspace.syntheticFixture && (
                <StatusBadge status="unknown" labelOverride={t.syntheticBadge} />
              )}
              <span className="mono" style={{ fontSize: "0.72rem", color: "var(--text-muted)" }}>
                {activeWorkspace.adapterId}@{activeWorkspace.adapterVersion}
              </span>
            </>
          )}
        </div>

        <div className="topbar-controls">
          <StatusBadge
            status={rAvailable ? "pass" : "unknown"}
            labelOverride={rAvailable ? "R Ready" : "R Not Detected"}
          />
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setLocale(locale === "en" ? "ar" : "en")}
            aria-label="Switch interface language between English and Arabic"
          >
            <Languages size={14} aria-hidden="true" />
            <span>{locale === "en" ? "العربية (RTL)" : "English (LTR)"}</span>
          </button>
        </div>
      </header>

      {activeRun && (
        <div className="active-job-banner" role="status" aria-live="polite">
          <div className="active-job-banner-left">
            <StatusBadge status={activeRun.processStatus} />
            <strong>{t.activeJobBanner}:</strong>
            <span className="mono">{activeRun.analysisId}</span>
            <span className="mono" style={{ opacity: 0.85 }}>
              ({activeRun.id})
            </span>
            {activeRun.checkpointTotal && (
              <span className="tabular">
                Checkpoints: {activeRun.checkpointCount ?? 0}/{activeRun.checkpointTotal}
              </span>
            )}
          </div>
          <button type="button" className="btn btn-sm btn-primary" onClick={onOpenMonitor}>
            {t.openMonitor}
          </button>
        </div>
      )}

      <main className="main-content" id="main-content">
        {children}
      </main>
    </div>
  );
};
