import React, { useState } from "react";
import { AlertTriangle } from "lucide-react";
import type { ArchiveImportResult, ExportManifest, WorkspaceOverview } from "../../types/domain";
import { api, pickDirectoryDialog, pickOpenFileDialog, pickSaveFileDialog } from "../../api/client";
import { useI18n } from "../../i18n";
import { ConfirmDialog } from "../../components/ConfirmDialog";

export const ArchivePanel: React.FC<{ overview: WorkspaceOverview }> = ({ overview }) => {
  const { t, tx, tb } = useI18n();
  const [dest, setDest] = useState("");
  const [includePrivate, setIncludePrivate] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [exported, setExported] = useState<ExportManifest | null>(null);
  const [zipPath, setZipPath] = useState("");
  const [targetDir, setTargetDir] = useState("");
  const [imported, setImported] = useState<ArchiveImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const saveCopy = async (withPrivate: boolean) => {
    setError(null);
    setExported(null);
    const path =
      dest.trim() ||
      (await pickSaveFileDialog(t.evidence.archiveExport, `${overview.workspace.studyId}_evidence_bundle.zip`, "zip"));
    if (!path) {
      setError(tx("Choose where to save the copy.", "اختر مكان حفظ النسخة."));
      return;
    }
    setDest(path);
    try {
      setExported(await api.exportArchive(overview.workspace.id, path, withPrivate, withPrivate));
    } catch (e) {
      setError(String(e));
    }
  };

  const openCopy = async () => {
    setError(null);
    setImported(null);
    const zip = zipPath.trim() || (await pickOpenFileDialog(tx("Choose the saved copy", "اختر النسخة المحفوظة"), "zip"));
    if (zip) setZipPath(zip);
    const dir =
      targetDir.trim() || (zip && (await pickDirectoryDialog(tx("Choose an empty folder", "اختر مجلدًا فارغًا"))));
    if (dir) setTargetDir(dir);
    if (!zip || !dir) {
      setError(tx("Choose the saved copy and an empty folder.", "اختر النسخة المحفوظة ومجلدًا فارغًا."));
      return;
    }
    try {
      setImported(await api.importArchive(zip, dir));
    } catch (e) {
      setError(String(e));
    }
  };

  const pathField = (id: string, label: string, value: string, set: (v: string) => void) => (
    <div>
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      <input id={id} className="input mono full" value={value} onChange={(e) => set(e.target.value)} />
    </div>
  );

  return (
    <div className="stack stack-page">
      <div>
        <h1 className="page-title">{tx("Back up the study or move it", "احفظ نسخة من الدراسة أو انقلها")}</h1>
        <p className="page-subtitle">
          {tx(
            "Useful for sending the results to your supervisor or opening them on another computer.",
            "تفيدك لإرسال النتائج إلى مشرفك أو فتحها على جهاز آخر.",
          )}
        </p>
      </div>

      {error && (
        <div className="callout callout-err" role="alert">
          <AlertTriangle size={16} aria-hidden="true" />
          <bdi dir="auto">{tb(error)}</bdi>
        </div>
      )}

      <div className="grid-2 grid-wide">
        <section className="sheet stack">
          <h2 className="sheet-title">{t.evidence.archiveExport}</h2>
          <p className="sheet-meta">
            {tx(
              "Holds the result tables only. Raw data and restricted files stay out.",
              "تحتوي على جداول النتائج فقط، دون البيانات الخام أو الملفات السرية.",
            )}
          </p>
          {pathField("archive-dest", tx("Save as (leave empty to choose)", "مكان الحفظ (اتركه فارغًا لتختار)"), dest, setDest)}
          <label className="check-row">
            <input type="checkbox" checked={includePrivate} onChange={(e) => setIncludePrivate(e.target.checked)} />
            <span>{t.evidence.includePrivate}</span>
          </label>
          <div>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => (includePrivate ? setConfirmOpen(true) : saveCopy(false))}
            >
              {t.evidence.archiveExport}
            </button>
          </div>
          {exported && (
            <div className="callout callout-info" role="status">
              <span>
                {tx("Saved. Files in the copy:", "تم الحفظ. عدد الملفات في النسخة:")} {Object.keys(exported.files).length}
                {" · "}
                {tx("left out:", "وعدد المستبعَد:")} {exported.omissions.length}
              </span>
            </div>
          )}
        </section>

        <section className="sheet stack">
          <h2 className="sheet-title">{t.evidence.archiveImport}</h2>
          <p className="sheet-meta">
            {tx(
              "Every file is checked first. Nothing is overwritten and no script runs.",
              "نفحص كل ملف أولًا، ولا نستبدل أي ملف عندك ولا نشغّل شيئًا.",
            )}
          </p>
          {pathField("archive-zip", tx("Saved copy (.zip)", "النسخة المحفوظة (.zip)"), zipPath, setZipPath)}
          {pathField("archive-target", tx("Empty folder to put it in", "مجلد فارغ توضع فيه"), targetDir, setTargetDir)}
          <div>
            <button type="button" className="btn" onClick={openCopy}>
              {t.evidence.archiveImport}
            </button>
          </div>
          {imported && (
            <div className="callout callout-info" role="status">
              <div className="stack" style={{ gap: 4, minWidth: 0 }}>
                <span>
                  {tx("Opened. Files checked:", "تم الفتح. عدد الملفات التي فُحصت:")} {imported.filesVerified}
                </span>
                <span className="mono" style={{ overflowWrap: "anywhere" }}>
                  {imported.destinationPath}
                </span>
                {imported.warnings.map((w) => (
                  <span key={w}>{tb(w)}</span>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title={tx("Include restricted files?", "تضمين الملفات السرية؟")}
        description={tx(
          "The copy will hold data about individual branches. Keep it on your own computer.",
          "ستحتوي النسخة على بيانات فروع بعينها، فاحتفظ بها على جهازك فقط.",
        )}
        confirmLabel={tx("Save with restricted files", "احفظ مع الملفات السرية")}
        tone="danger"
        requireAckLabel={tx(
          "I will keep this copy where only authorised people can open it.",
          "سأحفظ هذه النسخة في مكان لا يفتحه إلا المسموح لهم.",
        )}
        onConfirm={() => {
          setConfirmOpen(false);
          saveCopy(true);
        }}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
};
