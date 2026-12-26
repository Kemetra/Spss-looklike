import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Maximize2, Minimize2, TriangleAlert } from "lucide-react";
import { LookFrame } from "../components/LookFrame";
import { PageTabs } from "../components/PageTabs";
import { ModelExplorer } from "../components/model/ModelExplorer";
import { ReportFigures } from "../components/ReportFigures";
import { ReportTable, isAnswer } from "../components/ReportBody";
import { useFocus } from "../components/WorkPanes";
import { useI18n } from "../i18n";
import { listInOrder, setText } from "../look";
import type { AnalysisReport, DataAnalysisResult } from "../types/dataAnalysis";
import { modelView } from "./modelView";
import { keyNumbers, modelLines, partsOfReport, type KeyNumber, type ModelLine } from "./presentation";
import { useTerms, useThesisNames } from "./thesisFiles";
import { reportWith, sayIn, translated } from "./thesisWords";
import { PublishView } from "./PublishView";
import "../styles/result.css";

/** The four ways to look at one result, and the tools that start from it. */
export type ResultView = "result" | "details" | "evidence" | "publish";

/** A question that can still be asked about a result. */
export interface ResultTool<T extends string> {
  id: T;
  label: string;
  /** What it answers, in one line. */
  about: string;
  /** A check of the result stands with the evidence; anything else has a tab of its own. */
  check: boolean;
  panel: React.ReactNode;
}

/** «Satisfaction ← Ease + Interaction»: the model, over everything that is said about it. */
export const ModelEquation: React.FC<{ lines: ModelLine[] }> = ({ lines }) => {
  const { tx, dir } = useI18n();
  if (lines.length === 0) return null;
  return (
    <div className="equation" role="group" aria-label={tx("The model", "النموذج")}>
      {lines.map((l) => (
        <p key={l.outcome}>
          <bdi className="equation-outcome">{l.outcome}</bdi>
          <span className="equation-sign" aria-hidden="true">
            {dir === "rtl" ? "→" : "←"}
          </span>
          <span className="sr-only">{tx("explained by", "يفسره")}</span>
          {l.from.map((name, i) => (
            <React.Fragment key={name}>
              {i > 0 && <span className="equation-sign">+</span>}
              <bdi>{name}</bdi>
            </React.Fragment>
          ))}
        </p>
      ))}
    </div>
  );
};

const KeyStrip: React.FC<{ keys: KeyNumber[] }> = ({ keys }) => {
  const { tx } = useI18n();
  if (keys.length === 0) return null;
  return (
    <dl className="keys" aria-label={tx("The main numbers", "أهم الأرقام")}>
      {keys.map((k) => (
        <div key={`${k.name}${k.term ?? ""}`}>
          <dt>{k.name}</dt>
          <dd>
            {k.term && <span className="key-term" dir="ltr">{k.term}</span>}
            <span className="key-value">
              <bdi dir={/\p{Script=Arabic}/u.test(k.value) ? "auto" : "ltr"}>{k.value}</bdi>
            </span>
            {k.beside && (
              <span className="key-beside">
                {k.beside.split(" · ").map((part, i) => (
                  <React.Fragment key={part}>
                    {i > 0 && " · "}
                    <bdi dir={/\p{Script=Arabic}/u.test(part) ? "auto" : "ltr"}>{part}</bdi>
                  </React.Fragment>
                ))}
              </span>
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
};

/** What to keep in mind while reading. It has an icon and words, and stays beside the answer. */
const Cautions: React.FC<{ list: string[]; report: AnalysisReport }> = ({ list, report }) => {
  const { tx } = useI18n();
  if (list.length === 0) return null;
  return (
    <aside className="cautions" aria-label={tx("Keep in mind", "انتبه")}>
      <h3>
        <TriangleAlert size={16} aria-hidden="true" />
        {tx("Keep in mind", "انتبه")}
      </h3>
      <ul>
        {list.map((c) => (
          <li key={c}>{setText(listInOrder(c, report.locale))}</li>
        ))}
      </ul>
    </aside>
  );
};

const SummaryView: React.FC<{ report: AnalysisReport; result: DataAnalysisResult; model?: React.ReactNode; children?: React.ReactNode }> = ({ report, result, model, children }) => {
  const keys = useMemo(() => keyNumbers(result, report), [result, report]);
  const cautions = report.cautions ?? [];
  const said = report.paragraphs.filter((p) => !cautions.includes(p));
  const lead = isAnswer(report.paragraphs) && said.length > 0;
  const rest = lead ? said.slice(1) : said;
  const say = (p: string) => <p key={p}>{setText(listInOrder(p, report.locale))}</p>;
  // The drawing of the model stands in its own space, with every number that belongs to it.
  const figures = (report.figures ?? []).filter((f) => !(model && (f.type === "structure" || f.type === "measurement")));
  const drawn = figures.length > 0;
  return (
    <LookFrame>
      <div className="summary">
        {lead && <div className="summary-lead">{say(said[0])}</div>}
        {model}
        <KeyStrip keys={keys} />
        <div className={drawn && !model ? "summary-body has-figure" : "summary-body"}>
          {drawn && !model && (
            <div className="summary-figures">
              <ReportFigures figures={figures} />
            </div>
          )}
          <div className="summary-words">
            {rest.length > 0 && <div className="da-summary">{rest.map(say)}</div>}
            <Cautions list={cautions} report={report} />
          </div>
          {drawn && model && (
            <div className="summary-figures many">
              <ReportFigures figures={figures} />
            </div>
          )}
        </div>
      </div>
      {children}
    </LookFrame>
  );
};

const FROM_THE_TOP = 90;

/** Every table and note, with a list beside them that goes to each. */
const DetailsView: React.FC<{ report: AnalysisReport }> = ({ report }) => {
  const { tx } = useI18n();
  const parts = useMemo(() => partsOfReport(report), [report]);
  const [here, setHere] = useState("");
  const page = useRef<HTMLDivElement | null>(null);
  const cards = parts.flatMap((p) => p.cards);
  useEffect(() => {
    const scroller = page.current?.closest<HTMLElement>(".pane-main");
    if (!scroller) return;
    const look = () => {
      const top = scroller.getBoundingClientRect().top + FROM_THE_TOP;
      const all = [...(page.current?.querySelectorAll<HTMLElement>("[data-card]") ?? [])];
      const passed = all.filter((c) => c.getBoundingClientRect().top <= top);
      setHere((passed.at(-1) ?? all[0])?.dataset.card ?? "");
    };
    look();
    scroller.addEventListener("scroll", look, { passive: true });
    return () => scroller.removeEventListener("scroll", look);
  }, [parts]);
  const go = (id: string) => {
    const card = page.current?.querySelector<HTMLElement>(`[data-card="${id}"]`);
    card?.scrollIntoView({ block: "start" });
    card?.focus({ preventScroll: true });
  };
  return (
    <div className="details" ref={page}>
      {cards.length > 1 && (
        <nav className="details-nav" aria-label={tx("Tables of this result", "جداول هذه النتيجة")}>
          {parts.map((p) => (
            <React.Fragment key={p.id}>
              <h3>{p.title}</h3>
              <ul>
                {p.cards.map((c) => (
                  <li key={c.id}>
                    <button type="button" aria-current={here === c.id ? "true" : undefined} onClick={() => go(c.id)}>
                      {c.title}
                    </button>
                  </li>
                ))}
              </ul>
            </React.Fragment>
          ))}
        </nav>
      )}
      <div className="details-body">
        <LookFrame>
          {parts.map((p) => (
            <section key={p.id} aria-label={p.title}>
              {parts.length > 1 && <h2 className="details-part">{p.title}</h2>}
              {p.cards.map((c) => (
                <div key={c.id} data-card={c.id} tabIndex={-1} className="details-card">
                  <ReportFigures figures={c.figures} />
                  {c.tables.map((t) => (
                    <ReportTable key={t.title} table={t} />
                  ))}
                </div>
              ))}
            </section>
          ))}
          <section className="details-notes" aria-label={tx("Notes on the method", "ملاحظات على الطريقة")}>
            <h2 className="details-part">{tx("Notes on the method", "ملاحظات على الطريقة")}</h2>
            {[...(report.more?.notes ?? []), ...report.footnotes].map((f) => (
              <p key={f}>{setText(listInOrder(f, report.locale))}</p>
            ))}
          </section>
        </LookFrame>
      </div>
    </div>
  );
};

/** Why the result can be believed, and how far: what to watch, who was in it, the checks that can be made, and where the numbers come from. */
function EvidenceView<T extends string>({ report, result, tools, open, onOpen }: { report: AnalysisReport; result: DataAnalysisResult; tools: ResultTool<T>[]; open: T | null; onOpen: (id: T | null) => void }) {
  const { tx, locale } = useI18n();
  const cautions = report.cautions ?? [];
  const left = result.rowsTotal - result.rowsUsed;
  const share = result.rowsTotal > 0 ? result.rowsUsed / result.rowsTotal : 1;
  const box = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (open) box.current?.querySelector(`[data-check="${open}"]`)?.scrollIntoView({ block: "nearest" });
  }, [open]);
  return (
    <div className="evidence" ref={box}>
      <section aria-label={tx("Keep in mind", "انتبه")}>
        {cautions.length > 0 ? (
          <Cautions list={cautions} report={report} />
        ) : (
          <p className="evidence-none">{tx("The app found nothing to warn about in the size of the sample, missing answers or far values. That is not a check of the assumptions: use the checks below.", "لم يجد البرنامج ما ينبّه إليه في حجم العينة أو الإجابات الناقصة أو القيم البعيدة. وهذا ليس فحصًا للافتراضات، فاستخدم الفحوص الموجودة بالأسفل.")}</p>
        )}
      </section>
      {tools.length > 0 && (
        <section aria-label={tx("Checks", "الفحوص")}>
          <h3 className="evidence-title">{tx("Checks you can make", "فحوص يمكنك عملها")}</h3>
          <div className="checks-list">
            {tools.map((x) => (
              <div key={x.id} data-check={x.id} className="check-row">
                <button type="button" aria-expanded={open === x.id} onClick={() => onOpen(open === x.id ? null : x.id)}>
                  <ChevronDown size={17} aria-hidden="true" />
                  <strong>{x.label}</strong>
                  <span>{x.about}</span>
                </button>
                {/* Hidden and not taken away, so that an answer stays. */}
                <div hidden={open !== x.id} className="check-body">
                  {x.id === "code" && open !== "code" ? null : x.panel}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
      {result.rowsTotal > 0 && (
        <section aria-label={tx("Who is in this result", "من دخل في هذه النتيجة")}>
          <h3 className="evidence-title">{tx("Who is in this result", "من دخل في هذه النتيجة")}</h3>
          <div className="who" role="img" aria-label={tx(`${result.rowsUsed} of ${result.rowsTotal} people`, `${result.rowsUsed} من ${result.rowsTotal}`)}>
            <span style={{ width: `${100 * share}%` }} />
          </div>
          <p>
            {locale === "ar"
              ? `دخل في الحساب ${result.rowsUsed} من ${result.rowsTotal}.${left > 0 ? ` لم يدخل ${left} لنقص إجابة.` : " لم يُستبعد أحد لنقص إجابة."}`
              : `${result.rowsUsed} of ${result.rowsTotal} people were used.${left > 0 ? ` ${left} were left out for missing answers.` : " No one was left out for missing answers."}`}
          </p>
        </section>
      )}
      <section aria-label={tx("Where the numbers come from", "من أين جاءت الأرقام")}>
        <h3 className="evidence-title">{tx("Where the numbers come from", "من أين جاءت الأرقام")}</h3>
        <dl className="facts">
          {(report.facts ?? []).map(([name, value]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>
                <bdi>{value}</bdi>
              </dd>
            </div>
          ))}
          {result.fileSha256 && (
            <div>
              <dt>{tx("Fingerprint of the file", "بصمة الملف")}</dt>
              <dd dir="ltr" className="facts-code">
                {result.fileSha256}
              </dd>
            </div>
          )}
        </dl>
        <div className="evidence-notes">
          {report.footnotes.slice(0, -1).map((f) => (
            <p key={f}>{setText(listInOrder(f, report.locale))}</p>
          ))}
        </div>
      </section>
    </div>
  );
}

/** One result in four views, each of the same numbers: a summary, the tables, the evidence and the page as it is handed in. */
export function ResultWorkspace<T extends string>({
  report: plain,
  result,
  fresh,
  tools,
  current,
  onSelect,
  status,
  actions,
  next,
  under,
  onSaved,
}: {
  report: AnalysisReport;
  result: DataAnalysisResult;
  fresh: boolean;
  tools: ResultTool<T>[];
  current: ResultView | T;
  onSelect: (id: ResultView | T) => void;
  status: string;
  actions: React.ReactNode;
  next: React.ReactNode;
  under?: React.ReactNode;
  onSaved?: () => void;
}) {
  const { locale, tx } = useI18n();
  const terms = useTerms(locale);
  const report = useMemo(() => reportWith(plain, terms), [plain, terms]);
  const { focused, setFocused } = useFocus();
  const checks = tools.filter((x) => x.check);
  const others = tools.filter((x) => !x.check);
  const check = checks.find((x) => x.id === current);
  const view: string = check ? "evidence" : current;
  const { words } = useThesisNames();
  const named = useMemo(() => translated(result, sayIn(words, locale)), [result, words, locale]);
  const lines = useMemo(() => modelLines(named), [named]);
  const explored = useMemo(() => modelView(named, report), [named, report]);
  const model = explored && <ModelExplorer key={result.ranAt} view={explored} name={listInOrder(terms(report.heading?.name ?? report.title), locale)} />;
  const views: { id: ResultView; label: string }[] = [
    { id: "result", label: tx("Summary", "الملخص") },
    { id: "details", label: tx("Scientific details", "التفاصيل العلمية") },
    { id: "evidence", label: tx("Checks and evidence", "الفحوص والأدلة") },
    { id: "publish", label: tx("Publication", "معاينة النشر") },
  ];
  const shown = views.some((v) => v.id === view) || others.some((o) => o.id === view) ? view : "result";
  // The drawing says it better, and a large model would take many lines.
  const about = lines.length > 0 && !explored ? <ModelEquation lines={lines} /> : report.heading?.about ? <p className="rw-about">{listInOrder(terms(report.heading.about), locale)}</p> : null;
  return (
    <div className={`rw${fresh ? "" : " da-stale"}`}>
      <header className="rw-head">
        <div className="rw-name">
          <h2 className="an-result-title">{listInOrder(terms(report.heading?.name ?? report.title), locale)}</h2>
          {about}
        </div>
        <div className="rw-actions">
          <span className="sheet-meta" role="status">
            {status}
          </span>
          {actions}
          <button type="button" className="btn btn-sm rw-focus" aria-pressed={focused} onClick={() => setFocused(!focused)}>
            {focused ? <Minimize2 size={15} aria-hidden="true" /> : <Maximize2 size={15} aria-hidden="true" />}
            {focused ? tx("Show everything", "أظهر كل شيء") : tx("Result only", "النتيجة فقط")}
          </button>
        </div>
      </header>
      <PageTabs<string>
        label={tx("Views of the result, and what to ask about it", "طرق عرض النتيجة وما يمكن أن تسأله عنها")}
        tabs={[...views, ...others.map(({ id, label }) => ({ id: id as string, label }))]}
        current={shown}
        onSelect={(id) => onSelect(id as ResultView | T)}
      >
        <section hidden={shown !== "result"} aria-label={tx("The result", "النتيجة")} aria-busy={!fresh}>
          <SummaryView report={report} result={named} model={model} />
          {next}
          {under}
        </section>
        {shown === "details" && <DetailsView report={report} />}
        <div hidden={shown !== "evidence"}>
          <EvidenceView report={report} result={result} tools={checks} open={check?.id ?? null} onOpen={(id) => onSelect(id ?? "evidence")} />
        </div>
        {shown === "publish" && <PublishView result={result} fresh={fresh} onSaved={onSaved} />}
        {others.map((x) => (
          <div key={x.id} hidden={shown !== x.id}>
            {x.panel}
          </div>
        ))}
      </PageTabs>
    </div>
  );
}
