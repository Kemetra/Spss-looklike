import React, { useState } from "react";
import { AlertTriangle, Copy } from "lucide-react";
import type { AdvisoryExplanation, WorkspaceOverview } from "../../types/domain";
import { api } from "../../api/client";
import { useI18n, type Locale } from "../../i18n";
import { fileLabel, shortNameById } from "../../study/names";
import { analysisOfArtifact, publicTables } from "../../study/outline";
import { Disclosure } from "../../components/Disclosure";

type Scope = "workspace" | "artifact" | "comparison";
type Mode = "deterministic_offline" | "local_ollama_http";

export const ExplainerPanel: React.FC<{ overview: WorkspaceOverview; onRefresh: () => Promise<void> }> = ({
  overview,
  onRefresh,
}) => {
  const { locale, t, tx, tb } = useI18n();
  const [scope, setScope] = useState<Scope>("workspace");
  const [targetId, setTargetId] = useState("");
  const [docLocale, setDocLocale] = useState<Locale>(locale);
  const [mode, setMode] = useState<Mode>("deterministic_offline");
  const [llmUrl, setLlmUrl] = useState("http://127.0.0.1:11434/v1/chat/completions");
  const [llmModel, setLlmModel] = useState("llama3.2");
  const [ack, setAck] = useState(false);
  const [explanation, setExplanation] = useState<AdvisoryExplanation | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const tables = publicTables(overview);

  const changeScope = (next: Scope) => {
    setScope(next);
    setTargetId(next === "artifact" ? (tables[0]?.id ?? "") : next === "comparison" ? (overview.comparisons[0]?.id ?? "") : "");
  };

  const generate = async () => {
    setError(null);
    setMessage(null);
    setBusy(true);
    const local = mode === "local_ollama_http";
    try {
      setExplanation(
        await api.generateAdvisoryExplanation({
          workspaceId: overview.workspace.id,
          targetType: scope,
          targetId: scope === "workspace" ? null : targetId || null,
          locale: docLocale,
          mode,
          localLlmUrl: local ? llmUrl : null,
          localLlmModel: local ? llmModel : null,
          optInAcknowledged: ack,
        }),
      );
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };

  const saveNote = async () => {
    if (!explanation) return;
    setError(null);
    try {
      await api.addAnnotation(
        overview.workspace.id,
        explanation.targetType,
        scope === "workspace" ? overview.workspace.id : targetId,
        tx("Draft from the app", "مسودة من البرنامج"),
        explanation.academicDraftParagraph,
      );
      setMessage(tx("Saved with your notes on the report page.", "حُفظت مع ملاحظاتك في صفحة التقرير."));
      await onRefresh();
    } catch (e) {
      setError(String(e));
    }
  };

  const copyDraft = async () => {
    if (!explanation) return;
    try {
      await navigator.clipboard.writeText(explanation.academicDraftParagraph);
      setMessage(tx("Copied.", "نُسخت الفقرة."));
    } catch {
      setMessage(tx("Could not copy. Select the text and copy it yourself.", "تعذّر النسخ. حدّد النص وانسخه بنفسك."));
    }
  };

  const tableLabel = (id: string, path: string) => {
    const analysis = analysisOfArtifact(overview, id);
    const name = analysis && shortNameById(analysis, locale);
    return name ? `${name}: ${fileLabel(path, locale)}` : fileLabel(path, locale);
  };

  const docDir = explanation?.locale === "ar" ? "rtl" : "ltr";

  return (
    <div className="stack stack-page">
      <div>
        <h1 className="page-title">{t.evidence.explainerTitle}</h1>
        <p className="page-subtitle">
          {tx(
            "A plain explanation and a first draft of the results paragraph. Read and correct it before you use it.",
            "شرح بسيط ومسودة أولى لفقرة النتائج. راجعها وصحّحها قبل استخدامها.",
          )}
        </p>
      </div>

      {error && (
        <div className="callout callout-err" role="alert">
          <AlertTriangle size={16} aria-hidden="true" />
          <bdi dir="auto">{tb(error)}</bdi>
        </div>
      )}

      <div className="stack" style={{ gap: 16 }}>
        <div className="row-wrap" style={{ alignItems: "flex-end", gap: 16 }}>
          <div>
            <label className="field-label" htmlFor="exp-target-type">
              {tx("Explain", "اشرح")}
            </label>
            <select
              id="exp-target-type"
              className="select"
              value={scope}
              onChange={(e) => changeScope(e.target.value as Scope)}
            >
              <option value="workspace">{tx("The whole study", "الدراسة كلها")}</option>
              {tables.length > 0 && <option value="artifact">{tx("One result table", "جدول نتائج واحد")}</option>}
              {overview.comparisons.length > 0 && (
                <option value="comparison">{tx("A saved comparison", "مقارنة محفوظة")}</option>
              )}
            </select>
          </div>
          {scope !== "workspace" && (
            <div className="grow">
              <label className="field-label" htmlFor="exp-target-id">
                {tx("Which one", "أيّها")}
              </label>
              <select
                id="exp-target-id"
                className="select full"
                value={targetId}
                onChange={(e) => setTargetId(e.target.value)}
              >
                {scope === "artifact"
                  ? tables.map((a) => (
                      <option key={a.id} value={a.id}>
                        {tableLabel(a.id, a.relativePath)}
                      </option>
                    ))
                  : overview.comparisons.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.purpose}
                      </option>
                    ))}
              </select>
            </div>
          )}
          <div>
            <label className="field-label" htmlFor="exp-locale">
              {tx("Written in", "لغة الكتابة")}
            </label>
            <select
              id="exp-locale"
              className="select"
              value={docLocale}
              onChange={(e) => setDocLocale(e.target.value as Locale)}
            >
              <option value="ar">العربية</option>
              <option value="en">English</option>
            </select>
          </div>
          <button type="button" className="btn btn-primary" disabled={busy} onClick={generate}>
            {busy ? t.common.loading : t.evidence.explainerGenerate}
          </button>
        </div>

        <Disclosure title={tx("Use an AI model on this computer", "استخدم نموذج ذكاء اصطناعي على جهازك")}>
          <div className="stack">
            <label className="check-row">
              <input
                type="checkbox"
                checked={mode === "local_ollama_http"}
                onChange={(e) => setMode(e.target.checked ? "local_ollama_http" : "deterministic_offline")}
              />
              <span>
                {tx(
                  "Write with a local model (such as Ollama) instead of the built-in wording",
                  "اكتب بنموذج محلي (مثل Ollama) بدلًا من صياغة البرنامج",
                )}
              </span>
            </label>
            {mode === "local_ollama_http" && (
              <>
                <div className="grid-2">
                  <div>
                    <label className="field-label" htmlFor="exp-llm-url">
                      {tx("Address (this computer only)", "العنوان (على هذا الجهاز فقط)")}
                    </label>
                    <input
                      id="exp-llm-url"
                      className="input mono full"
                      value={llmUrl}
                      onChange={(e) => setLlmUrl(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="field-label" htmlFor="exp-llm-model">
                      {tx("Model name", "اسم النموذج")}
                    </label>
                    <input
                      id="exp-llm-model"
                      className="input mono full"
                      value={llmModel}
                      onChange={(e) => setLlmModel(e.target.value)}
                    />
                  </div>
                </div>
                <label className="check-row">
                  <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} />
                  <span>
                    {tx(
                      "I agree to send a summary of the results to the model on this computer.",
                      "أوافق على إرسال ملخص النتائج إلى النموذج الموجود على هذا الجهاز.",
                    )}
                  </span>
                </label>
              </>
            )}
          </div>
        </Disclosure>
      </div>

      {explanation && (
        <>
          <section className="sheet">
            <h2 className="sheet-title">{tx("Plain explanation", "الشرح المبسّط")}</h2>
            <p dir={docDir} className="prose">
              {explanation.plainExplanation}
            </p>
          </section>
          <section className="sheet">
            <div className="sheet-header">
              <h2 className="sheet-title">{tx("Draft results paragraph", "مسودة فقرة النتائج")}</h2>
              <div className="row-wrap">
                <button type="button" className="btn btn-sm" onClick={copyDraft}>
                  <Copy size={14} aria-hidden="true" />
                  {t.evidence.copyText}
                </button>
                <button type="button" className="btn btn-sm" onClick={saveNote}>
                  {t.evidence.saveAsAnnotation}
                </button>
              </div>
            </div>
            <p dir={docDir} className="prose">
              {explanation.academicDraftParagraph}
            </p>
            {message && (
              <p className="sheet-meta" role="status">
                {message}
              </p>
            )}
          </section>
          <section className="sheet">
            <h2 className="sheet-title">{tx("Mind these points", "انتبه إلى")}</h2>
            <ul dir={docDir} className="prose">
              {explanation.methodologicalCaveats.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          </section>
          <Disclosure title={tx("Sources and what was used", "المصادر وما استُخدم في الكتابة")}>
            <div className="stack">
              <p className="sheet-meta">{tb(explanation.privacyGuardSummary)}</p>
              <div className="row-wrap">
                {explanation.citations.map((c, i) => (
                  <span key={i} className="na-chip mono">
                    {c.relativePath ?? c.entityId}
                    {c.sha256Prefix ? ` (${c.sha256Prefix})` : ""}
                  </span>
                ))}
              </div>
              <pre className="code-block" tabIndex={0}>
                {explanation.sanitizedPrompt}
              </pre>
            </div>
          </Disclosure>
        </>
      )}
    </div>
  );
};
