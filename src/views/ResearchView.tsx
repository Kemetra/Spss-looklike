import React, { useState } from "react";
import { AlertTriangle } from "lucide-react";
import type { DemoFixture, FocusTarget, SearchHit, WorkspaceOverview } from "../types/domain";
import { api } from "../api/client";
import { useI18n } from "../i18n";
import { countLabel } from "../study/names";
import { currentStage, hypothesisTable, studyStages } from "../study/outline";
import { Disclosure } from "../components/Disclosure";
import { Mixed } from "../components/Mixed";
import { NextStep } from "../components/NextStep";
import { ProvenanceLink } from "../components/ProvenanceLink";
import { StatusBadge } from "../components/StatusBadge";
import { StudyTrack } from "../components/StudyTrack";
import { StartPanel } from "./StartPanel";

const SEARCH_FILTERS: { id: string; en: string; ar: string }[] = [
  { id: "all", en: "Everything", ar: "الكل" },
  { id: "hypothesis", en: "Hypotheses", ar: "الفرضيات" },
  { id: "construct", en: "Scales", ar: "المقاييس" },
  { id: "analysis", en: "Analyses", ar: "التحليلات" },
  { id: "run", en: "Runs", ar: "مرات التشغيل" },
  { id: "artifact", en: "Files", ar: "الملفات" },
  { id: "comparison", en: "Comparisons", ar: "المقارنات" },
];

const ENTITY_LABELS: Record<string, { en: string; ar: string }> = {
  hypothesis: { en: "Hypothesis", ar: "فرضية" },
  construct: { en: "Scale", ar: "مقياس" },
  analysis: { en: "Analysis", ar: "تحليل" },
  run: { en: "Run", ar: "تشغيل" },
  artifact: { en: "File", ar: "ملف" },
  comparison: { en: "Comparison", ar: "مقارنة" },
  plan_revision: { en: "Plan", ar: "خطة" },
  annotation: { en: "Note", ar: "ملاحظة" },
};

const ROLE_AR: Record<string, string> = {
  predictor: "مستقل",
  outcome: "تابع",
  control: "ضابط",
  mediator: "وسيط",
  moderator: "معدِّل",
};

export const ResearchView: React.FC<{
  overview: WorkspaceOverview | null;
  demoFixtures: DemoFixture[];
  onRegisterPath: (path: string) => Promise<void>;
  onRefresh: () => Promise<void>;
  onNavigate: (target: FocusTarget) => void;
}> = ({ overview, demoFixtures, onRegisterPath, onRefresh, onNavigate }) => {
  const { locale, t, tx, tb } = useI18n();
  const [startOpen, setStartOpen] = useState(false);
  const [showRevForm, setShowRevForm] = useState(false);
  const [revVersion, setRevVersion] = useState("v1.1");
  const [revTitle, setRevTitle] = useState("");
  const [revNotes, setRevNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchFilter, setSearchFilter] = useState("all");
  const [searchHits, setSearchHits] = useState<SearchHit[] | null>(null);

  const handleSearch = async (qOverride?: string, fOverride?: string) => {
    if (!overview) return;
    const q = qOverride ?? searchQuery;
    const f = fOverride ?? searchFilter;
    if (!q.trim() && f === "all") {
      setSearchHits(null);
      return;
    }
    try {
      const hits = await api.searchWorkspaceEvidence(
        overview.workspace.id,
        q,
        f === "all" ? undefined : f,
      );
      setSearchHits(hits);
    } catch (e) {
      setError(String(e));
    }
  };

  const handleNavigateHit = (hit: SearchHit) => {
    const target: FocusTarget = {
      section: hit.navSection,
      tab: hit.navTab ?? undefined,
    };
    if (hit.entityType === "analysis") target.analysisId = hit.entityId;
    else if (hit.entityType === "run") target.runId = hit.entityId;
    else if (hit.entityType === "artifact") target.artifactId = hit.entityId;
    onNavigate(target);
  };

  const handleAppendRevision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!overview || !revTitle.trim()) return;
    setError(null);
    try {
      await api.addPlanRevision(overview.workspace.id, revVersion, revTitle, revNotes);
      setRevTitle("");
      setRevNotes("");
      setShowRevForm(false);
      await onRefresh();
    } catch (err) {
      setError(String(err));
    }
  };

  if (!overview || startOpen) {
    return (
      <StartPanel
        demoFixtures={demoFixtures}
        onRegisterPath={async (path) => {
          await onRegisterPath(path);
          setStartOpen(false);
        }}
        onOpenData={() => onNavigate({ section: "data" })}
        onClose={overview ? () => setStartOpen(false) : undefined}
      />
    );
  }

  const { workspace, integrity, catalog, hypotheses, constructs, planRevisions } = overview;
  const stages = studyStages(catalog, locale);
  const current = currentStage(stages);
  const fullTitle = locale === "ar" && workspace.titleAr ? workspace.titleAr : workspace.title;
  // The status bar already marks sample data, so the heading drops the trailing "(…)" note.
  const title = workspace.syntheticFixture ? fullTitle.replace(/\s*\([^)]*\)\s*$/, "") : fullTitle;
  const countKeys = Object.keys({ ...workspace.expectedCounts, ...workspace.observedCounts });
  const filesIntact = integrity.health === "ready";

  const unlisted = catalog.length === 0;
  const summary = unlisted
    ? tx("This study has no list of analyses yet.", "لا توجد قائمة تحليلات لهذه الدراسة بعد.")
    : !current
      ? tx("Every stage of the study is confirmed.", "كل مراحل الدراسة مؤكَّدة.")
    : current.state === "locked"
      ? tx(`The study has stopped at: ${current.name}.`, `الدراسة متوقفة عند مرحلة ${current.name}.`)
      : current.state === "ready"
        ? tx(`Next to run: ${current.name}.`, `الخطوة التالية تشغيل ${current.name}.`)
        : tx(
            `${current.name} finished computing. What follows waits for your review.`,
            `انتهى حساب ${current.name}، وما بعدها متوقف حتى تراجعها.`,
          );

  return (
    <div className="stack stack-page">
      <div className="page-header">
        <div>
          <h1 className="page-title">{title}</h1>
          <p className="page-subtitle">{summary}</p>
        </div>
        <div className="page-actions">
          <button type="button" className="btn" onClick={() => setStartOpen(true)}>
            {tx("Open another study", "افتح دراسة أخرى")}
          </button>
        </div>
      </div>

      {!filesIntact && (
        <div className="callout callout-err" role="alert">
          <AlertTriangle size={16} aria-hidden="true" />
          <span>
            {integrity.health === "hold"
              ? tx(
                  "A study file changed since it was registered, so analyses are stopped. Check the file list below.",
                  "تغيّر أحد ملفات الدراسة بعد تسجيله، لذلك توقفت التحليلات. راجع قائمة الملفات بالأسفل.",
                )
              : tx(
                  "Some study files are missing. Check the file list below.",
                  "بعض ملفات الدراسة غير موجود. راجع قائمة الملفات بالأسفل.",
                )}
          </span>
        </div>
      )}
      {error && (
        <div className="callout callout-err" role="alert">
          <AlertTriangle size={16} aria-hidden="true" />
          <bdi dir="auto">{tb(error)}</bdi>
        </div>
      )}

      {unlisted ? (
        <div className="callout" role="note">
          <span>
            {integrity.notes.some((n) => n.startsWith("CONFIGURATION HOLD")) ? tx(
              "Its files and tables open as they are. Its study_config.json cannot be read, so its analyses are not listed. Correct that file and choose the folder again.",
              "ملفاتها وجداولها تُفتح كما هي. لا يمكن قراءة ملف study_config.json، لذلك لا تظهر تحليلاتها. صحّح هذا الملف ثم اختر المجلد من جديد.",
            ) : tx(
              "Its files and tables open as they are. To list its analyses here, add a study_config.json to the folder, as the Windows guide shows, and choose the folder again.",
              "ملفاتها وجداولها تُفتح كما هي. لعرض تحليلاتها هنا، أضف ملف study_config.json إلى المجلد كما يشرح دليل Windows، ثم اختر المجلد من جديد.",
            )}
          </span>
        </div>
      ) : (
        <>
          <StudyTrack
            stages={stages}
            current={current}
            catalog={catalog}
            onOpen={(stage) =>
              onNavigate({
                section: stage.state === "locked" || stage.state === "ready" ? "analysis" : "results",
                analysisId: stage.items[0].definition.id,
              })
            }
          />

          <NextStep stage={current} overview={overview} onNavigate={onNavigate} />
        </>
      )}

      <div className="counts">
        {countKeys.map((k) => {
          const observed = workspace.observedCounts[k];
          const expected = workspace.expectedCounts[k];
          const differs = observed !== undefined && expected !== undefined && observed !== expected;
          return (
            <span key={k}>
              <strong>{observed ?? "—"}</strong>
              {countLabel(k, locale)}
              {differs && ` (${tx("expected", "المتوقع")} ${expected})`}
            </span>
          );
        })}
        {hypothesisTable(overview) && (
          <button
            type="button"
            className="link"
            style={{ marginInlineStart: "auto" }}
            onClick={() => onNavigate({ section: "results" })}
          >
            {tx("See the preliminary results", "اطّلع على النتائج الأولية")}
          </button>
        )}
      </div>

      <Disclosure title={t.research.searchTitle}>
        <input
          type="search"
          aria-label={t.research.searchTitle}
          className="input full"
          placeholder={t.research.searchPlaceholder}
          value={searchQuery}
          onChange={(e) => {
            setSearchQuery(e.target.value);
            handleSearch(e.target.value, searchFilter);
          }}
        />
        <div className="row-wrap" style={{ marginTop: 10 }}>
          {SEARCH_FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              className="pill-filter"
              aria-pressed={searchFilter === f.id}
              onClick={() => {
                setSearchFilter(f.id);
                handleSearch(searchQuery, f.id);
              }}
            >
              {f[locale]}
            </button>
          ))}
        </div>
        {searchHits && (
          <div className="search-results" role="region" aria-label={tx("Search results", "نتائج البحث")}>
            {searchHits.length === 0 ? (
              <p className="sheet-meta">{tx("Nothing matches. Try another word.", "لا توجد نتيجة. جرّب كلمة أخرى.")}</p>
            ) : (
              searchHits.map((hit) => (
                <button
                  key={`${hit.entityType}:${hit.entityId}`}
                  type="button"
                  className="search-hit"
                  onClick={() => handleNavigateHit(hit)}
                >
                  <span style={{ minWidth: 0 }}>
                    <strong dir="auto">{hit.title}</strong>
                    <span className="sheet-meta" style={{ display: "block" }}>
                      {ENTITY_LABELS[hit.entityType]?.[locale] ?? hit.entityType} · <Mixed>{tb(hit.snippet)}</Mixed>
                    </span>
                  </span>
                  <StatusBadge status={hit.status} />
                </button>
              ))
            )}
          </div>
        )}
      </Disclosure>

      <Disclosure
        title={t.research.knowledgeTitle}
        hint={tx(
          `${hypotheses.length} hypotheses, ${constructs.length} scales`,
          `الفرضيات: ${hypotheses.length}، المقاييس: ${constructs.length}`,
        )}
      >
        <div className="stack stack-page">
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{tx("Hypothesis", "الفرضية")}</th>
                  <th>{tx("Text", "النص")}</th>
                  <th>{tx("State", "الحالة")}</th>
                  <th>{tx("Source", "المصدر")}</th>
                </tr>
              </thead>
              <tbody>
                {hypotheses.map((h) => (
                  <tr key={h.id}>
                    <td>
                      <strong>{h.code}</strong>
                    </td>
                    <td>{locale === "ar" && h.statementAr ? h.statementAr : h.statement}</td>
                    <td>
                      <StatusBadge status={h.statusLabel} />
                    </td>
                    <td>
                      <ProvenanceLink
                        label={t.research.traceLineage}
                        onClick={() =>
                          onNavigate({
                            section: "evidence",
                            tab: "lineage",
                            lineageType: "hypothesis",
                            lineageId: h.id,
                          })
                        }
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{tx("Scale", "المقياس")}</th>
                  <th>{tx("Code", "الرمز")}</th>
                  <th>{tx("Role", "الدور")}</th>
                  <th>{tx("Items", "عدد البنود")}</th>
                  <th>{tx("Scoring", "طريقة القياس")}</th>
                </tr>
              </thead>
              <tbody>
                {constructs.map((c) => (
                  <tr key={c.id}>
                    <td>{locale === "ar" && c.labelAr ? c.labelAr : c.label}</td>
                    <td className="mono">{c.code}</td>
                    <td>{locale === "ar" ? (ROLE_AR[c.role] ?? c.role) : c.role}</td>
                    <td className="tabular">{c.itemCount ?? "—"}</td>
                    <td>
                      <bdi dir="ltr">{c.scaleNote}</bdi>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="stack">
            <h3 className="sheet-title">{tx("Plan versions", "نسخ خطة البحث")}</h3>
            {planRevisions.map((p) => (
              <div key={p.id} className="row-wrap">
                <strong dir="ltr">{p.versionLabel}</strong>
                <Mixed>{p.title}</Mixed>
                {p.notes && (
                  <span className="sheet-meta">
                    <Mixed>{p.notes}</Mixed>
                  </span>
                )}
              </div>
            ))}
            {!showRevForm && (
              <div>
                <button type="button" className="btn btn-sm" onClick={() => setShowRevForm(true)}>
                  {t.research.addRevision}
                </button>
              </div>
            )}
            {showRevForm && (
              <form onSubmit={handleAppendRevision} className="stack">
                <div className="grid-2">
                  <div>
                    <label className="field-label" htmlFor="rev-ver">
                      {tx("Version", "رقم النسخة")}
                    </label>
                    <input id="rev-ver" className="input full" value={revVersion} onChange={(e) => setRevVersion(e.target.value)} required />
                  </div>
                  <div>
                    <label className="field-label" htmlFor="rev-title">
                      {tx("What changed", "ما الذي تغيّر")}
                    </label>
                    <input id="rev-title" className="input full" value={revTitle} onChange={(e) => setRevTitle(e.target.value)} required />
                  </div>
                </div>
                <div>
                  <label className="field-label" htmlFor="rev-notes">
                    {tx("Reason or reference (optional)", "السبب أو المرجع (اختياري)")}
                  </label>
                  <textarea id="rev-notes" className="textarea" value={revNotes} onChange={(e) => setRevNotes(e.target.value)} />
                </div>
                <p className="sheet-meta">
                  {tx("Earlier versions stay as they are.", "النسخ السابقة تبقى كما هي، ولا يمكن حذف ما تسجّله.")}
                </p>
                <div className="row-wrap">
                  <button type="submit" className="btn btn-primary btn-sm">
                    {tx("Save version", "احفظ النسخة")}
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => setShowRevForm(false)}>
                    {t.common.cancel}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </Disclosure>

      <Disclosure
        title={t.research.frozenFiles}
        defaultOpen={!filesIntact}
        hint={filesIntact ? tx("No file has changed", "لم يتغير أي ملف") : undefined}
      >
        <div className="stack">
          <div className="row-wrap row-between">
            <p className="sheet-meta">{integrity.notes.map(tb).join(" ")}</p>
            <button type="button" className="btn btn-sm" onClick={onRefresh}>
              {t.research.reverify}
            </button>
          </div>
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{tx("File", "الملف")}</th>
                  <th>{tx("State", "الحالة")}</th>
                  <th>{tx("Fingerprint (SHA256)", "البصمة (SHA256)")}</th>
                </tr>
              </thead>
              <tbody>
                {integrity.files.map((f) => (
                  <tr key={f.relativePath}>
                    <td className="mono">{f.relativePath}</td>
                    <td>
                      <StatusBadge status={f.status} />
                    </td>
                    <td className="mono" title={f.actualSha256 ?? undefined}>
                      {f.actualSha256?.slice(0, 12) ?? "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="row-wrap sheet-meta" style={{ margin: 0, gap: "4px 24px" }}>
            <span>
              {tx("Folder:", "المجلد:")} <span className="mono">{workspace.rootPath}</span>
            </span>
            <span>
              {tx("Study code:", "رمز الدراسة:")} <span className="mono">{workspace.studyId}</span>
            </span>
            {workspace.freezeId && (
              <span>
                {tx("Data version:", "نسخة البيانات:")} <span className="mono">{workspace.freezeId}</span>
              </span>
            )}
          </div>
        </div>
      </Disclosure>
    </div>
  );
};
