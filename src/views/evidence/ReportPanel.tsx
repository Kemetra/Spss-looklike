import React, { useEffect, useRef, useState } from "react";
import { AlertTriangle, Printer } from "lucide-react";
import { Mixed } from "../../components/Mixed";
import type { ReportDocument, WorkspaceOverview } from "../../types/domain";
import { api, pickDirectoryDialog } from "../../api/client";
import { useI18n, type Locale } from "../../i18n";
import { hasPendingReview } from "../../study/outline";
import { Disclosure } from "../../components/Disclosure";

/** The app prints the page itself, so the document's own print button is dropped from the preview. */
const withoutPrintButton = (html: string) =>
  html.replace(/\s*<button class="print-btn no-print"[^>]*>.*?<\/button>/s, "");

export const ReportPanel: React.FC<{ overview: WorkspaceOverview; onRefresh: () => Promise<void> }> = ({
  overview,
  onRefresh,
}) => {
  const { locale, t, tx, tb } = useI18n();
  const workspaceId = overview.workspace.id;
  const [docLocale, setDocLocale] = useState<Locale>(locale);
  const [docState, setDocState] = useState<"draft" | "reviewed">("draft");
  const [html, setHtml] = useState<string | null>(null);
  const [report, setReport] = useState<ReportDocument | null>(null);
  const [dest, setDest] = useState("");
  const [saved, setSaved] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [author, setAuthor] = useState(tx("Researcher", "الباحث"));
  const [note, setNote] = useState("");
  // Results still waiting for a decision keep the report a draft, whatever was chosen before.
  const pending = hasPendingReview(overview);
  const shownState = pending ? "draft" : docState;
  const frameRef = useRef<HTMLIFrameElement | null>(null);

  useEffect(() => {
    let live = true;
    api
      .previewPrintableHtml(workspaceId, docLocale, shownState)
      .then((h) => live && setHtml(withoutPrintButton(h)))
      .catch((e) => live && setError(String(e)));
    api
      .generateReport(workspaceId, shownState)
      .then((r) => live && setReport(r))
      .catch((e) => live && setError(String(e)));
    return () => {
      live = false;
    };
  }, [overview, workspaceId, docLocale, shownState]);

  const save = async (write: (folder: string) => Promise<string[]>) => {
    setError(null);
    setSaved(null);
    const folder = dest.trim() || (await pickDirectoryDialog(tx("Where to save the report", "أين تحفظ التقرير؟")));
    if (!folder) {
      setError(tx("Choose a folder to save the report in.", "اختر مجلدًا لحفظ التقرير فيه."));
      return;
    }
    setDest(folder);
    try {
      setSaved(await write(folder));
    } catch (e) {
      setError(String(e));
    }
  };

  const saveWord = () =>
    save(async (folder) => {
      const res = await api.exportAcademicBundle(workspaceId, folder, docLocale, shownState);
      return [res.docxPath, res.htmlPath];
    });

  const saveText = () =>
    save(async (folder) => {
      const res = await api.exportReportToPath(workspaceId, folder);
      return [res.markdownPath, res.csvPath];
    });

  const addNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!note.trim()) return;
    setError(null);
    try {
      await api.addAnnotation(workspaceId, "workspace", workspaceId, author, note);
      setNote("");
      await onRefresh();
    } catch (err) {
      setError(String(err));
    }
  };

  return (
    <div className="stack stack-page">
      <div>
        <h1 className="page-title">{tx("Your report draft", "مسودة تقريرك")}</h1>
        <p className="page-subtitle">{t.evidence.subtitle}</p>
      </div>

      {error && (
        <div className="callout callout-err" role="alert">
          <AlertTriangle size={16} aria-hidden="true" />
          <bdi dir="auto">{tb(error)}</bdi>
        </div>
      )}

      <div className="report-layout">
        <div className="stack" style={{ gap: 18 }}>
          <div>
            <label className="field-label" htmlFor="report-lang">
              {tx("Report language", "لغة التقرير")}
            </label>
            <select
              id="report-lang"
              className="select full"
              value={docLocale}
              onChange={(e) => setDocLocale(e.target.value as Locale)}
            >
              <option value="ar">العربية</option>
              <option value="en">English</option>
            </select>
          </div>
          <div>
            <label className="field-label" htmlFor="report-state">
              {tx("Label on the report", "وصف التقرير")}
            </label>
            <select
              id="report-state"
              className="select full"
              value={shownState}
              disabled={pending}
              aria-describedby={pending ? "report-state-note" : undefined}
              onChange={(e) => setDocState(e.target.value as "draft" | "reviewed")}
            >
              <option value="draft">{tx("Draft", "مسودة")}</option>
              <option value="reviewed">{tx("Reviewed by you", "راجعته بنفسك")}</option>
            </select>
            {pending && (
              <p id="report-state-note" className="sheet-meta" style={{ marginTop: 4 }}>
                {tx(
                  "It stays a draft until every result in it is reviewed.",
                  "يبقى مسودة حتى تُراجَع كل النتائج التي فيه.",
                )}
              </p>
            )}
          </div>
          <div>
            <label className="field-label" htmlFor="report-dest">
              {tx("Save in (leave empty to choose)", "مكان الحفظ (اتركه فارغًا لتختار)")}
            </label>
            <input
              id="report-dest"
              className="input mono full"
              value={dest}
              onChange={(e) => setDest(e.target.value)}
            />
          </div>
          <button type="button" className="btn btn-primary btn-large" onClick={saveWord}>
            {t.evidence.exportAcademicBundle}
          </button>
          <button type="button" className="btn" disabled={!html} onClick={() => frameRef.current?.contentWindow?.print()}>
            <Printer size={16} aria-hidden="true" />
            {tx("Print or save as PDF", "اطبع أو احفظ PDF")}
          </button>
          {saved && (
            <div className="callout callout-info" role="status">
              <div className="stack" style={{ gap: 6, minWidth: 0 }}>
                <strong>{tx("Saved:", "تم الحفظ:")}</strong>
                {saved.map((path) => (
                  <span key={path} className="mono" style={{ overflowWrap: "anywhere" }}>
                    {path}
                  </span>
                ))}
              </div>
            </div>
          )}
          <p className="sheet-meta">
            {report
              ? tb(report.confidentialityNotice)
              : t.common.loading}
          </p>
        </div>

        {html ? (
          <iframe
            ref={frameRef}
            id="printable-preview-frame"
            className="report-page"
            title={tx("Report preview", "معاينة التقرير")}
            sandbox="allow-modals allow-same-origin"
            srcDoc={html}
          />
        ) : (
          <div className="report-page" aria-busy="true" />
        )}
      </div>

      <Disclosure title={t.evidence.addAnnotation} hint={String(overview.annotations.length)}>
        <div className="stack">
          {overview.annotations.map((a) => (
            <p key={a.id}>
              <strong>
                <Mixed>{a.authorLabel}</Mixed>:
              </strong>{" "}
              <bdi dir="auto">{a.body}</bdi>
            </p>
          ))}
          <form onSubmit={addNote} className="row-wrap" style={{ alignItems: "flex-end" }}>
            <div>
              <label className="field-label" htmlFor="ann-author">
                {tx("Your name", "اسمك")}
              </label>
              <input id="ann-author" dir="auto" className="input" value={author} onChange={(e) => setAuthor(e.target.value)} />
            </div>
            <div className="grow">
              <label className="field-label" htmlFor="ann-body">
                {tx("Note", "الملاحظة")}
              </label>
              <input
                id="ann-body"
                dir="auto"
                className="input full"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                required
              />
            </div>
            <button type="submit" className="btn">
              {tx("Save note", "احفظ الملاحظة")}
            </button>
          </form>
        </div>
      </Disclosure>

      <Disclosure title={tx("Plain text version", "نسخة نصية")}>
        {report && (
          <div className="stack">
            <div className="row-wrap row-between">
              <span className="sheet-meta">
                {tx("Built from result files:", "عدد ملفات النتائج المستخدمة:")} {report.sourceArtifactIds.length} ·{" "}
                {tx("runs:", "عدد مرات التشغيل:")} {report.sourceRunIds.length}
              </span>
              <button type="button" className="btn btn-sm" onClick={saveText}>
                {t.evidence.exportReport}
              </button>
            </div>
            <div className="report-preview" role="region" aria-label={tx("Report text", "نص التقرير")} tabIndex={0}>
              {report.markdown}
            </div>
            <span className="sheet-meta">
              {tx("Fingerprint (SHA256):", "البصمة (SHA256):")} <span className="mono">{report.contentSha256}</span>
            </span>
          </div>
        )}
      </Disclosure>
    </div>
  );
};
