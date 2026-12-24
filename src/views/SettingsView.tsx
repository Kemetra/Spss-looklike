import React, { useEffect, useState } from "react";
import { Copy, RefreshCw, ShieldCheck } from "lucide-react";
import type {
  AdapterSummary,
  EnvironmentAuditReport,
  RuntimeSnapshot,
  Workspace,
} from "../types/domain";
import { api } from "../api/client";
import { useI18n } from "../i18n";
import { StatusBadge } from "../components/StatusBadge";
import { MetricCard } from "../components/MetricCard";

export const SettingsView: React.FC<{
  runtime: RuntimeSnapshot | null;
  adapters: AdapterSummary[];
  activeWorkspace: Workspace | null;
  onRuntimeChange: (rt: RuntimeSnapshot) => void;
}> = ({ runtime, adapters, activeWorkspace, onRuntimeChange }) => {
  const { locale, setLocale, t } = useI18n();
  const [customPath, setCustomPath] = useState(runtime?.rscriptPath ?? "");
  const [audit, setAudit] = useState<EnvironmentAuditReport | null>(null);
  const [copiedMsg, setCopiedMsg] = useState<string | null>(null);

  const loadAudit = async (wsId: string) => {
    try {
      setAudit(await api.auditWorkspaceEnvironment(wsId));
    } catch {
      setAudit(null);
    }
  };

  useEffect(() => {
    if (activeWorkspace) {
      loadAudit(activeWorkspace.id);
    } else {
      setAudit(null);
    }
  }, [activeWorkspace, runtime]);

  const handleRescan = async () => {
    const rt = await api.setRscriptPath(customPath.trim() || null);
    onRuntimeChange(rt);
    if (activeWorkspace) {
      await loadAudit(activeWorkspace.id);
    }
  };

  const handleCopyCommands = async () => {
    if (!audit || audit.suggestedRCommands.length === 0) return;
    const text = audit.suggestedRCommands.join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMsg("Copied to clipboard — review before running in your R console.");
      setTimeout(() => setCopiedMsg(null), 3000);
    } catch {
      setCopiedMsg("Select and copy the commands manually below.");
    }
  };

  return (
    <div className="stack" style={{ gap: 20 }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">{t.settings.title}</h1>
          <p className="page-subtitle">{t.settings.subtitle}</p>
        </div>
      </div>

      <section className="sheet">
        <div className="sheet-header">
          <div className="row-wrap">
            <h2 className="sheet-title">{t.settings.rRuntime}</h2>
            <StatusBadge
              status={runtime?.rAvailable ? "pass" : "unknown"}
              labelOverride={runtime?.rAvailable ? "Rscript Detected" : "Rscript Not Found"}
            />
          </div>
          <button type="button" className="btn btn-sm" onClick={handleRescan}>
            <RefreshCw size={13} aria-hidden="true" />
            {t.settings.rescan}
          </button>
        </div>

        <p className="sheet-meta" style={{ marginBottom: 12 }}>
          {runtime?.detectionNote ?? "Scanning runtime..."}
        </p>

        <div className="row-wrap" style={{ marginBottom: 16 }}>
          <label htmlFor="rscript-path" className="field-label" style={{ marginBottom: 0 }}>
            {t.settings.rPathLabel}
          </label>
          <input
            id="rscript-path"
            className="input mono"
            style={{ flex: 1, minWidth: 260 }}
            placeholder="C:\Program Files\R\R-4.6.2\bin\x64\Rscript.exe"
            value={customPath}
            onChange={(e) => setCustomPath(e.target.value)}
          />
        </div>

        {runtime && (
          <div className="grid-4">
            <MetricCard label="R Version" value={runtime.rVersion ?? "Not detected"} />
            <MetricCard label="OS / Arch" value={`${runtime.host.os}/${runtime.host.arch}`} />
            <MetricCard
              label="CPU Cores / Threads"
              value={`${runtime.host.physicalCores} / ${runtime.host.logicalThreads}`}
              sublabel="Host system"
            />
            <MetricCard
              label="Available / Total RAM"
              value={`${runtime.host.availableMemoryMib} / ${runtime.host.totalMemoryMib}`}
              unit="MiB"
              sublabel={`Pressure: ${runtime.host.memoryPressure}`}
            />
          </div>
        )}

        {runtime && runtime.missingRequiredPackages.length > 0 && (
          <div className="sheet-meta" style={{ marginTop: 12 }}>
            Missing required packages (never auto-installed):{" "}
            <span className="mono">{runtime.missingRequiredPackages.join(", ")}</span>
          </div>
        )}
      </section>

      {/* V2.1 Environment Doctor (Read-Only renv.lock audit) */}
      <section className="sheet">
        <div className="sheet-header">
          <div className="row-wrap">
            <ShieldCheck size={17} aria-hidden="true" />
            <h2 className="sheet-title">{t.settings.envDoctorTitle}</h2>
            {audit && <StatusBadge status={audit.rVersionStatus} />}
          </div>
          {activeWorkspace && (
            <button type="button" className="btn btn-sm" onClick={() => loadAudit(activeWorkspace.id)}>
              <RefreshCw size={13} aria-hidden="true" />
              {t.settings.reaudit}
            </button>
          )}
        </div>

        {!activeWorkspace ? (
          <p className="sheet-meta">
            Register or select a workspace in Research to audit its required packages and optional <code>renv.lock</code>.
          </p>
        ) : audit ? (
          <div className="stack" style={{ gap: 14 }}>
            <div className="grid-4">
              <MetricCard
                label="Locked R Version"
                value={audit.rVersionLocked ?? "No lockfile"}
                sublabel={audit.rVersionInstalled ? `Installed: ${audit.rVersionInstalled}` : "R not detected"}
              />
              <MetricCard
                label="renv.lock SHA256"
                value={audit.renvLockSha256 ? audit.renvLockSha256.slice(0, 12) : "—"}
                sublabel={audit.renvLockPath ?? "Not present"}
              />
              <MetricCard label="Matched / Mismatch" value={`${audit.matchedCount} / ${audit.mismatchCount}`} />
              <MetricCard label="Missing Packages" value={audit.missingCount} sublabel="Never auto-installed" />
            </div>

            {audit.packages.length > 0 && (
              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Package</th>
                      <th>Required / Locked</th>
                      <th>Installed</th>
                      <th>Source</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {audit.packages.map((pkg) => (
                      <tr key={pkg.name}>
                        <td className="mono" style={{ fontWeight: 600 }}>
                          {pkg.name}
                        </td>
                        <td className="mono">{pkg.requiredVersion ?? "any"}</td>
                        <td className="mono">{pkg.installedVersion ?? "—"}</td>
                        <td className="sheet-meta">{pkg.source}</td>
                        <td>
                          <StatusBadge status={pkg.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {audit.suggestedRCommands.length > 0 && (
              <div className="stack" style={{ gap: 6 }}>
                <div className="row-wrap" style={{ justifyContent: "space-between" }}>
                  <strong style={{ fontSize: "var(--text-xs)" }}>
                    Manual R Setup Commands (Human-Reviewed Only — Never Auto-Executed)
                  </strong>
                  <button type="button" className="btn btn-sm" onClick={handleCopyCommands}>
                    <Copy size={12} aria-hidden="true" />
                    {t.settings.copyCommands}
                  </button>
                </div>
                <pre className="code-block">{audit.suggestedRCommands.join("\n")}</pre>
                {copiedMsg && <div className="sheet-meta">{copiedMsg}</div>}
              </div>
            )}

            <div className="callout callout-info" style={{ fontSize: "var(--text-xs)" }}>
              {audit.safetyNotice}
            </div>
          </div>
        ) : (
          <p className="sheet-meta">{t.common.loading}</p>
        )}
      </section>

      <div className="grid-2" style={{ alignItems: "start" }}>
        <section className="sheet">
          <div className="sheet-header">
            <h2 className="sheet-title">{t.settings.adaptersTitle}</h2>
          </div>
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Adapter ID</th>
                  <th>Version</th>
                  <th>Display Name</th>
                  <th className="num">Analyses</th>
                </tr>
              </thead>
              <tbody>
                {adapters.map((a) => (
                  <tr key={a.adapterId}>
                    <td className="mono">{a.adapterId}</td>
                    <td className="mono">{a.adapterVersion}</td>
                    <td>{a.displayName}</td>
                    <td className="num">{a.analysisCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="sheet">
          <div className="sheet-header">
            <h2 className="sheet-title">{t.settings.displayPrefs}</h2>
          </div>
          <div className="stack" style={{ gap: 10 }}>
            <div>
              <label className="field-label" htmlFor="lang-select">
                {t.settings.language}
              </label>
              <select
                id="lang-select"
                className="select"
                value={locale}
                onChange={(e) => setLocale(e.target.value as "en" | "ar")}
              >
                <option value="en">English (LTR)</option>
                <option value="ar">العربية (RTL)</option>
              </select>
            </div>
            <p className="sheet-meta">
              No package installation, gate override, or cloud telemetry controls exist in Settings.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
};
