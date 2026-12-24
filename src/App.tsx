import React, { useCallback, useEffect, useState } from "react";
import { I18nProvider, savedLocale } from "./i18n";
import { api } from "./api/client";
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
import { AppShell } from "./components/AppShell";
import { DataAnalysisView, useDataAnalysis } from "./views/DataAnalysisView";
import { ResearchView } from "./views/ResearchView";
import { AnalysisMonitorView } from "./views/AnalysisMonitorView";
import { ResultsCompareView } from "./views/ResultsCompareView";
import { EvidenceReportsView } from "./views/EvidenceReportsView";
import { SettingsView } from "./views/SettingsView";

const WorkspaceApp: React.FC = () => {
  const dataAnalysis = useDataAnalysis();
  const [activeSection, setActiveSection] = useState<NavSection>("research");
  const [focusTarget, setFocusTarget] = useState<FocusTarget | null>(null);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string | null>(null);
  const [overview, setOverview] = useState<WorkspaceOverview | null>(null);
  const [runtime, setRuntime] = useState<RuntimeSnapshot | null>(null);
  const [adapters, setAdapters] = useState<AdapterSummary[]>([]);
  const [demoFixtures, setDemoFixtures] = useState<DemoFixture[]>([]);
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

  useEffect(() => {
    Promise.all([
      api.listWorkspaces(),
      api.listAdapters(),
      api.listDemoFixtures(),
      api.getRuntimeSnapshot(),
      api.getActiveRun(),
    ])
      .then(([wsList, ads, demos, rt, run]) => {
        setWorkspaces(wsList);
        setAdapters(ads);
        setDemoFixtures(demos);
        setRuntime(rt);
        setActiveRun(run);
        if (wsList.length > 0) {
          setActiveWorkspaceId(wsList[0].id);
          loadWorkspaceOverview(wsList[0].id).catch(() => {});
        }
      })
      .catch(() => {});
  }, [loadWorkspaceOverview]);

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
    setActiveSection(target.section);
    setFocusTarget({ ...target });
  };

  return (
    <AppShell
      activeSection={activeSection}
      onSelectSection={(section) => handleNavigate({ section })}
      onNavigate={handleNavigate}
      focusTarget={focusTarget}
      workspaces={workspaces}
      overview={overview}
      onSelectWorkspace={handleSelectWorkspace}
      activeRun={activeRun}
      rAvailable={runtime?.rAvailable ?? false}
      onOpenMonitor={() =>
        handleNavigate({
          section: "analysis",
          analysisId: activeRun?.analysisId,
          runId: activeRun?.id,
        })
      }
    >
      {activeSection === "data" && <DataAnalysisView session={dataAnalysis} />}
      {activeSection === "research" && (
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
          onRuntimeChange={setRuntime}
        />
      )}
    </AppShell>
  );
};

export const App: React.FC = () => (
  <I18nProvider initialLocale={savedLocale()}>
    <WorkspaceApp />
  </I18nProvider>
);

export default App;
