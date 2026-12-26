import React, { useState } from "react";
import { AlertTriangle } from "lucide-react";
import type { DemoFixture } from "../types/domain";
import { pickDirectoryDialog } from "../api/client";
import { useI18n } from "../i18n";
import { ManifestWizard } from "./ManifestWizard";

const DEMO_LABELS: Record<string, { en: string; ar: string }> = {
  "Demo: V38 Fictional": { en: "Logistics service quality", ar: "جودة الخدمات اللوجستية" },
  "Demo: EduWell-2026": { en: "Advising and retention", ar: "الإرشاد واستبقاء الطلاب" },
  "Demo: Custom R Study": { en: "Sleep and burnout", ar: "النوم والإرهاق الوظيفي" },
};

/** The ways into a study that stands in a folder: open it, try a sample, or prepare the folder first. */
export const StartPanel: React.FC<{
  demoFixtures: DemoFixture[];
  onRegisterPath: (path: string) => Promise<void>;
  /** The page for a file with answers, which is what most people have. */
  onOpenData: () => void;
  onClose?: () => void;
}> = ({ demoFixtures, onRegisterPath, onOpenData, onClose }) => {
  const { locale, t, tx, tb } = useI18n();
  const [manualPath, setManualPath] = useState("");
  const [showPathBox, setShowPathBox] = useState(false);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const register = (path: string) => {
    setError(null);
    return onRegisterPath(path).catch((e) => setError(String(e)));
  };

  const chooseFolder = async () => {
    const chosen = await pickDirectoryDialog(tx("Choose your study folder", "اختر مجلد الدراسة"));
    if (chosen) await register(chosen);
    else setShowPathBox(true);
  };

  if (wizardOpen) {
    return <ManifestWizard onRegisterPath={onRegisterPath} onClose={() => setWizardOpen(false)} />;
  }

  return (
    <div className="start">
      <div className="page-header">
        <div>
          <h1 className="page-title">{onClose ? tx("Open another study", "افتح دراسة أخرى") : t.research.emptyTitle}</h1>
          <p className="page-subtitle">{t.research.emptyDesc}</p>
        </div>
        {onClose && (
          <button type="button" className="btn" onClick={onClose}>
            {t.common.close}
          </button>
        )}
      </div>

      {!onClose && (
        <div className="callout row-wrap" style={{ marginTop: 20 }}>
          <span>{tx("Do you have the answers of a questionnaire in Excel or SPSS? Then you do not need this page.", "معك إجابات استبيان في ملف Excel أو SPSS؟ إذن لا تحتاج إلى هذه الصفحة.")}</span>
          <button type="button" className="btn btn-sm" onClick={onOpenData}>
            {tx("Go to My data", "اذهب إلى «بياناتي»")}
          </button>
        </div>
      )}

      {error && (
        <div className="callout callout-err" role="alert" style={{ marginTop: 20 }}>
          <AlertTriangle size={16} aria-hidden="true" />
          <span>
            {tx("The study could not be opened. If you never used this folder here, prepare it with the last button first.", "تعذّر فتح الدراسة. لو كانت أول مرة تستخدم هذا المجلد هنا، فجهّزه أولًا من آخر زر في الصفحة.")}{" "}
            <bdi dir="auto">{tb(error)}</bdi>
          </span>
        </div>
      )}

      <ul className="start-choices">
        <li>
          <div>
            <h2>{tx("Open my study", "افتح دراستي")}</h2>
            <p>{tx("Choose the folder that holds your analysis files.", "اختر المجلد الذي يحتوي على ملفات التحليل.")}</p>
          </div>
          <button type="button" className="btn btn-primary" onClick={chooseFolder}>
            {t.research.registerFolder}
          </button>
          {showPathBox && (
            <form
              className="row-wrap"
              style={{ gridColumn: "1 / -1", marginTop: 10 }}
              onSubmit={(e) => {
                e.preventDefault();
                register(manualPath);
              }}
            >
              <input
                className="input mono grow"
                aria-label={tx("Study folder path", "مسار مجلد الدراسة")}
                placeholder="C:\Research\My_Study"
                value={manualPath}
                onChange={(e) => setManualPath(e.target.value)}
              />
              <button type="submit" className="btn" disabled={!manualPath.trim()}>
                {tx("Open", "افتح")}
              </button>
            </form>
          )}
        </li>
        {demoFixtures.length > 0 && (
          <li>
            <div>
              <h2>{tx("Try a sample study", "جرّب دراسة تجريبية")}</h2>
              <p>
                {tx(
                  "Fictional data that shows how everything works. It is not real research.",
                  "بيانات خيالية تريك كيف يعمل البرنامج، وليست بحثًا حقيقيًا.",
                )}
              </p>
            </div>
            <div className="stack">
              {demoFixtures.map((df) => (
                <button key={df.path} type="button" className="btn" data-demo={df.label} onClick={() => register(df.path)}>
                  {DEMO_LABELS[df.label]?.[locale] ?? df.label}
                </button>
              ))}
            </div>
          </li>
        )}
        <li>
          <div>
            <h2>{tx("First time with this folder?", "أول مرة تستخدم هذا المجلد؟")}</h2>
            <p>
              {tx(
                "We list its files, you pick which ones to protect from change, and then it is ready to open.",
                "نعرض ملفاته، وتختار منها ما نراقب سلامته، ثم يصبح جاهزًا للفتح.",
              )}
            </p>
          </div>
          <button type="button" className="btn" onClick={() => setWizardOpen(true)}>
            {t.research.manifestWizard}
          </button>
        </li>
      </ul>
    </div>
  );
};
