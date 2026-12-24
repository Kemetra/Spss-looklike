import React, { useState } from "react";
import { AlertTriangle } from "lucide-react";
import type { OnboardingScanResult } from "../types/domain";
import { api, pickDirectoryDialog } from "../api/client";
import { useI18n } from "../i18n";

const CATEGORY_AR: Record<string, string> = {
  r_script: "ملف تحليل R",
  document: "مستند",
  config: "إعدادات",
  renv_lock: "إصدارات الحزم",
};

export const ManifestWizard: React.FC<{
  onRegisterPath: (path: string) => Promise<void>;
  onClose: () => void;
}> = ({ onRegisterPath, onClose }) => {
  const { locale, t, tx, tb } = useI18n();
  const [path, setPath] = useState("");
  const [scan, setScan] = useState<OnboardingScanResult | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [studyId, setStudyId] = useState("my_study_v1");
  const [title, setTitle] = useState("");
  const [titleAr, setTitleAr] = useState("");
  const [adapter, setAdapter] = useState("custom_r_study");
  const [freezeId, setFreezeId] = useState("");
  const [starterCfg, setStarterCfg] = useState(true);
  const [overwrite, setOverwrite] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const scanFolder = async () => {
    setError(null);
    let target = path.trim();
    if (!target) {
      const picked = await pickDirectoryDialog(tx("Choose study folder to scan", "اختر مجلد الدراسة"));
      if (picked) {
        target = picked;
        setPath(picked);
      }
    }
    if (!target) {
      setError(tx("Write the folder path first.", "اكتب مسار المجلد أولًا."));
      return;
    }
    try {
      const res = await api.scanDirectoryForOnboarding(target);
      setScan(res);
      setAdapter(res.suggestedAdapterId);
      setSelected(res.candidateFiles.filter((f) => f.recommended).map((f) => f.relativePath));
      setStarterCfg(res.suggestedAdapterId === "custom_r_study" && !res.hasStudyConfig);
      setOverwrite(false);
    } catch (e) {
      setError(String(e));
    }
  };

  const generate = async () => {
    if (!scan) return;
    setError(null);
    try {
      await api.generateStudyManifest({
        rootPath: scan.rootPath,
        studyId: studyId.trim(),
        title: title.trim() || titleAr.trim(),
        titleAr: titleAr.trim() || null,
        adapterId: adapter,
        freezeId: freezeId.trim() || null,
        fieldworkWindow: null,
        frozenRelativePaths: selected,
        expectedCounts: {},
        overwrite,
        createStarterStudyConfig: starterCfg,
      });
      await onRegisterPath(scan.rootPath);
    } catch (e) {
      setError(String(e));
    }
  };

  const needsOverwrite = Boolean(scan?.hasExistingManifest) && !overwrite;
  const canGenerate = Boolean(title.trim() || titleAr.trim()) && Boolean(studyId.trim()) && !needsOverwrite;

  return (
    <section className="stack stack-page" aria-label={t.research.manifestWizard}>
      <div className="page-header">
        <div>
          <h1 className="page-title">{t.research.manifestWizard}</h1>
          <p className="page-subtitle">
            {tx(
              "We read the file names and leave raw data and sensitive files out.",
              "نقرأ أسماء الملفات فقط، ونستبعد البيانات الخام والملفات الحساسة.",
            )}
          </p>
        </div>
        <button type="button" className="btn" onClick={onClose}>
          {tx("Back", "رجوع")}
        </button>
      </div>

      {error && (
        <div className="callout callout-err" role="alert">
          <AlertTriangle size={16} aria-hidden="true" />
          <bdi dir="auto">{tb(error)}</bdi>
        </div>
      )}

      <div className="row-wrap">
        <input
          aria-label={tx("Study folder path to scan", "مسار مجلد الدراسة")}
          className="input mono grow"
          placeholder="C:\Research\My_Study"
          value={path}
          onChange={(e) => setPath(e.target.value)}
        />
        <button type="button" className={scan ? "btn" : "btn btn-primary"} onClick={scanFolder}>
          {path.trim() ? tx("Show files", "اعرض الملفات") : t.research.registerFolder}
        </button>
      </div>

      {scan && (
        <>
          <div className="grid-2">
            <div>
              <label className="field-label" htmlFor="wiz-title-ar">
                {tx("Study title in Arabic", "عنوان الدراسة بالعربية")}
              </label>
              <input id="wiz-title-ar" dir="auto" className="input full" value={titleAr} onChange={(e) => setTitleAr(e.target.value)} />
            </div>
            <div>
              <label className="field-label" htmlFor="wiz-title">
                {tx("Study title in English", "عنوان الدراسة بالإنجليزية")}
              </label>
              <input id="wiz-title" dir="auto" className="input full" value={title} onChange={(e) => setTitle(e.target.value)} />
            </div>
            <div>
              <label className="field-label" htmlFor="wiz-study-id">
                {tx("Short code, no spaces", "رمز قصير بالإنجليزية دون مسافات")}
              </label>
              <input id="wiz-study-id" className="input mono full" value={studyId} onChange={(e) => setStudyId(e.target.value)} />
            </div>
            <div>
              <label className="field-label" htmlFor="wiz-freeze">
                {tx("Data version (optional)", "رقم نسخة البيانات (اختياري)")}
              </label>
              <input id="wiz-freeze" className="input mono full" value={freezeId} onChange={(e) => setFreezeId(e.target.value)} />
            </div>
            <div>
              <label className="field-label" htmlFor="wiz-adapter">
                {tx("Study type", "نوع الدراسة")}
              </label>
              <select id="wiz-adapter" className="select full" value={adapter} onChange={(e) => setAdapter(e.target.value)}>
                <option value="custom_r_study">{tx("Any R study", "أي دراسة تستخدم R")}</option>
                <option value="thesis_v38">{tx("Logistics service quality (V38)", "جودة الخدمات اللوجستية (V38)")}</option>
                <option value="eduwell_2026">EduWell 2026</option>
              </select>
            </div>
          </div>

          <div className="stack" style={{ gap: 4 }}>
            {adapter === "custom_r_study" && !scan.hasStudyConfig && (
              <label className="check-row">
                <input type="checkbox" checked={starterCfg} onChange={(e) => setStarterCfg(e.target.checked)} />
                <span>{tx("Create a starter settings file for the study", "أنشئ ملف إعدادات أوليًا للدراسة")}</span>
              </label>
            )}
            {scan.hasExistingManifest && (
              <label className="check-row">
                <input type="checkbox" checked={overwrite} onChange={(e) => setOverwrite(e.target.checked)} />
                <span>
                  {tx(
                    "This folder already has a manifest. Replace it.",
                    "هذا المجلد مجهّز من قبل. استبدل ملف البيان القديم.",
                  )}
                </span>
              </label>
            )}
          </div>

          <section>
            <h2 className="sheet-title">
              {tx("Files we check for changes", "الملفات التي نراقب سلامتها")} ({selected.length})
            </h2>
            <div className="table-scroll" style={{ maxHeight: 280 }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>{tx("Include", "تضمين")}</th>
                    <th>{tx("File", "الملف")}</th>
                    <th>{tx("Kind", "النوع")}</th>
                  </tr>
                </thead>
                <tbody>
                  {scan.candidateFiles.map((cf) => (
                    <tr key={cf.relativePath}>
                      <td>
                        <input
                          type="checkbox"
                          aria-label={cf.relativePath}
                          checked={selected.includes(cf.relativePath)}
                          onChange={(e) =>
                            setSelected((prev) =>
                              e.target.checked ? [...prev, cf.relativePath] : prev.filter((p) => p !== cf.relativePath),
                            )
                          }
                        />
                      </td>
                      <td className="mono">{cf.relativePath}</td>
                      <td>{locale === "ar" ? (CATEGORY_AR[cf.category] ?? cf.category) : cf.category}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <div>
            <button type="button" className="btn btn-primary btn-large" disabled={!canGenerate} onClick={generate}>
              {tx("Prepare and open", "جهّز المجلد وافتحه")}
            </button>
            {!canGenerate && (
              <p className="sheet-meta" style={{ marginTop: 8 }}>
                {needsOverwrite
                  ? tx("Confirm replacing the old manifest first.", "وافق أولًا على استبدال ملف البيان القديم.")
                  : tx("Write the study title first.", "اكتب عنوان الدراسة أولًا.")}
              </p>
            )}
          </div>
        </>
      )}
    </section>
  );
};
