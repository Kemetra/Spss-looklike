import React, { useEffect, useState } from "react";
import { Copy } from "lucide-react";
import type { AdapterSummary, EnvironmentAuditReport, RuntimeSnapshot, Workspace } from "../types/domain";
import { api } from "../api/client";
import { useI18n } from "../i18n";
import { rSetupText, shortVersion } from "../i18n/rSetup";
import { Disclosure } from "../components/Disclosure";
import type { ClaudeLinkSession } from "./useClaudeLink";
import { AiSettings } from "../components/AiSettings";
import { ClaudeLink } from "../components/ClaudeLink";
import { MetricCard } from "../components/MetricCard";
import { TEXT_SIZES, saveTextSize, savedTextSize } from "../textSize";
import { StateIcon } from "../components/StateIcon";
import { StatusBadge } from "../components/StatusBadge";

export const SettingsView: React.FC<{
  runtime: RuntimeSnapshot | null;
  adapters: AdapterSummary[];
  activeWorkspace: Workspace | null;
  /** How to get R, while it is missing. */
  rSetup?: React.ReactNode;
  claude: ClaudeLinkSession;
  onRuntimeChange: (rt: RuntimeSnapshot) => void;
}> = ({ runtime, adapters, activeWorkspace, rSetup, claude, onRuntimeChange }) => {
  const { locale, setLocale, t, tx, tb } = useI18n();
  const [size, setSize] = useState(savedTextSize);
  const [customPath, setCustomPath] = useState("");
  const [audit, setAudit] = useState<EnvironmentAuditReport | null>(null);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [runtimeError, setRuntimeError] = useState<string | null>(null);
  const [copiedMsg, setCopiedMsg] = useState<string | null>(null);

  const loadAudit = async (workspaceId: string) => {
    setAuditError(null);
    try {
      setAudit(await api.auditWorkspaceEnvironment(workspaceId));
    } catch (e) {
      setAudit(null);
      setAuditError(String(e));
    }
  };

  useEffect(() => {
    if (activeWorkspace) loadAudit(activeWorkspace.id);
    else setAudit(null);
  }, [activeWorkspace, runtime]);

  const handleRescan = async () => {
    setRuntimeError(null);
    try {
      const place = customPath.trim() || null;
      let found = await api.setRscriptPath(place);
      // As in RSetup: a wrong place must not hide an R that the app can find itself.
      if (place && !found.rAvailable) {
        found = await api.setRscriptPath(null);
        setRuntimeError(rSetupText[locale].notThere);
      }
      onRuntimeChange(found);
    } catch (e) {
      setRuntimeError(String(e));
    }
  };

  const handleCopyCommands = async () => {
    if (!audit) return;
    try {
      await navigator.clipboard.writeText(audit.suggestedRCommands.join("\n"));
      setCopiedMsg(tx("Copied. Paste them into R.", "نُسخت. الصقها في برنامج R."));
    } catch {
      setCopiedMsg(tx("Could not copy. Select the text and copy it yourself.", "تعذّر النسخ. حدّد النص وانسخه بنفسك."));
    }
  };

  return (
    <div className="stack stack-page">
      <h1 className="page-title">{t.settings.title}</h1>

      <div className="sheet settings-rows">
        <section>
          <h2 className="sheet-title">{t.settings.language}</h2>
          <div className="tabs" role="group" aria-label={t.settings.language}>
            <button
              type="button"
              className="tab-btn"
              lang="ar"
              aria-pressed={locale === "ar"}
              onClick={() => setLocale("ar")}
            >
              العربية
            </button>
            <button
              type="button"
              className="tab-btn"
              lang="en"
              aria-pressed={locale === "en"}
              onClick={() => setLocale("en")}
            >
              English
            </button>
          </div>
        </section>

        <section>
          <h2 className="sheet-title">{tx("Text size", "حجم الخط")}</h2>
          <div className="tabs" role="group" aria-label={tx("Text size", "حجم الخط")}>
            {TEXT_SIZES.map((s) => (
              <button
                key={s}
                type="button"
                className="tab-btn"
                aria-pressed={size === s}
                onClick={() => {
                  setSize(s);
                  saveTextSize(s);
                }}
              >
                <bdi>{s}%</bdi>
              </button>
            ))}
          </div>
        </section>
      </div>

      <section className="sheet stack">
        <h2 className="sheet-title">{t.settings.rRuntime}</h2>
        <p className="page-state" style={{ marginTop: 0, flexWrap: "nowrap" }}>
          {runtime ? (
            <>
              <StateIcon state={runtime.rAvailable ? "verified" : "locked"} />
              <span>
                {runtime.rAvailable && runtime.rVersion ? `R ${shortVersion(runtime.rVersion)}. ` : ""}
                {tb(runtime.detectionNote)}
                {runtime.rAvailable && runtime.rscriptPath && <bdi dir="ltr" className="sheet-meta"> {runtime.rscriptPath}</bdi>}
              </span>
            </>
          ) : (
            t.common.loading
          )}
        </p>
        {rSetup}
        <div>
          <label htmlFor="rscript-path" className="field-label">
            {t.settings.rPathLabel}
          </label>
          <div className="row-wrap">
            <input
              id="rscript-path"
              className="input mono grow"
              placeholder="C:\Program Files\R\R-4.6.2"
              value={customPath}
              onChange={(e) => setCustomPath(e.target.value)}
            />
            <button type="button" className="btn" onClick={handleRescan}>
              {t.settings.rescan}
            </button>
          </div>
          <p className="sheet-meta" style={{ marginTop: 6 }}>
            {tx("Leave it empty and the app looks for R itself.", "اتركه فارغًا ليبحث البرنامج عن R بنفسه.")}
          </p>
        </div>
        {runtimeError && (
          <div className="callout callout-err" role="alert">
            <bdi dir="auto">{tb(runtimeError)}</bdi>
          </div>
        )}
        {runtime && runtime.missingRequiredPackages.length > 0 && (
          <div className="callout callout-warn">
            <span>
              {tx("Missing R packages:", "حزم R الناقصة:")}{" "}
              <span className="mono">{runtime.missingRequiredPackages.join(", ")}</span>
            </span>
          </div>
        )}
      </section>

      <section className="sheet stack">
        <div className="sheet-header" style={{ marginBottom: 0 }}>
          <h2 className="sheet-title">{t.settings.envDoctorTitle}</h2>
          {activeWorkspace && (
            <button type="button" className="btn btn-sm" onClick={() => loadAudit(activeWorkspace.id)}>
              {t.settings.reaudit}
            </button>
          )}
        </div>
        {!activeWorkspace ? (
          <p className="sheet-meta">
            {tx("Open a study first to check its packages.", "افتح دراسة أولًا لفحص الحزم التي تحتاجها.")}
          </p>
        ) : auditError ? (
          <div className="callout callout-err" role="alert">
            <bdi dir="auto">{tb(auditError)}</bdi>
          </div>
        ) : !audit ? (
          <p className="sheet-meta">{t.common.loading}</p>
        ) : (
          <>
            <div className="row-wrap" style={{ gap: "8px 48px" }}>
              <MetricCard label={tx("Ready", "جاهزة")} value={audit.matchedCount} />
              <MetricCard label={tx("Different version", "بإصدار مختلف")} value={audit.mismatchCount} />
              <MetricCard label={tx("Missing", "ناقصة")} value={audit.missingCount} />
              <MetricCard
                label={tx("R version the study uses", "إصدار R المستخدم في الدراسة")}
                value={audit.rVersionLocked ?? tx("Not recorded", "غير مسجّل")}
              />
            </div>
            {audit.suggestedRCommands.length > 0 && (
              <div className="stack">
                <div className="row-wrap row-between">
                  <strong>
                    {tx("To install what is missing, run this in R:", "لتثبيت الناقص، شغّل هذه الأوامر داخل R:")}
                  </strong>
                  <button type="button" className="btn btn-sm" onClick={handleCopyCommands}>
                    <Copy size={14} aria-hidden="true" />
                    {t.settings.copyCommands}
                  </button>
                </div>
                <pre className="code-block">{audit.suggestedRCommands.join("\n")}</pre>
                {copiedMsg && (
                  <span className="sheet-meta" role="status">
                    {copiedMsg}
                  </span>
                )}
              </div>
            )}
            <p className="sheet-meta">{tb(audit.safetyNotice)}</p>
            {audit.packages.length > 0 && (
              <Disclosure title={tx("All packages", "كل الحزم")} hint={String(audit.packages.length)}>
                <div className="table-scroll">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>{tx("Package", "الحزمة")}</th>
                        <th>{tx("Needed", "المطلوب")}</th>
                        <th>{tx("Installed", "الموجود")}</th>
                        <th>{tx("State", "الحالة")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {audit.packages.map((pkg) => (
                        <tr key={pkg.name}>
                          <td className="mono">{pkg.name}</td>
                          <td className="mono">{pkg.requiredVersion ?? tx("any version", "أي إصدار")}</td>
                          <td className="mono">{pkg.installedVersion ?? "—"}</td>
                          <td>
                            <StatusBadge status={pkg.status} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Disclosure>
            )}
          </>
        )}
      </section>

      <AiSettings />
      <ClaudeLink link={claude} />

      <Disclosure title={tx("About this computer and the app", "عن الجهاز والبرنامج")}>
        <div className="stack" style={{ gap: 20 }}>
          {runtime && (
            <div className="row-wrap" style={{ gap: "8px 48px" }}>
              <MetricCard label={tx("System", "النظام")} value={`${runtime.host.os} / ${runtime.host.arch}`} />
              <MetricCard
                label={tx("Processor cores", "أنوية المعالج")}
                value={`${runtime.host.physicalCores} (${runtime.host.logicalThreads})`}
              />
              <MetricCard
                label={tx("Free memory of total", "الذاكرة المتاحة من الإجمالي")}
                value={`${runtime.host.availableMemoryMib} / ${runtime.host.totalMemoryMib}`}
                unit="MiB"
              />
            </div>
          )}
          <div>
            <h3 className="sheet-title">{t.settings.adaptersTitle}</h3>
            <table className="data-table">
              <thead>
                <tr>
                  <th>{tx("Type", "النوع")}</th>
                  <th>{tx("Identifier", "المعرّف")}</th>
                  <th>{tx("Version", "الإصدار")}</th>
                  <th>{tx("Analyses", "عدد التحليلات")}</th>
                </tr>
              </thead>
              <tbody>
                {adapters.map((a) => (
                  <tr key={a.adapterId}>
                    <td>
                      <bdi>{a.displayName}</bdi>
                    </td>
                    <td className="mono">{a.adapterId}</td>
                    <td className="mono">{a.adapterVersion}</td>
                    <td className="tabular">{a.analysisCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </Disclosure>
    </div>
  );
};
