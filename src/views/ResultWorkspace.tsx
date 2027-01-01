import React, { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Maximize2, Minimize2, TriangleAlert } from "lucide-react";
import { ClaimMark } from "../components/ClaimMark";
import { CopyPart, CopyWith, useAlong } from "../components/CopyPart";
import { LookFrame } from "../components/LookFrame";
import { InOrder, Mixed } from "../components/Mixed";
import { useBeside } from "../components/OldNumbers";
import { PageTabs } from "../components/PageTabs";
import { ModelExplorer } from "../components/model/ModelExplorer";
import { ReportFigures } from "../components/ReportFigures";
import { HowCalculated, HowList, ReportBody, ReportTable, howTitle, isAnswer, notesUnder } from "../components/ReportBody";
import { scrollerOf, useFocus } from "../components/WorkPanes";
import { copiedWords, putWords } from "../copied";
import { useI18n } from "../i18n";
import { listInOrder, setText, useLook } from "../look";
import { besideLine } from "./chapterPlan";
import { usePlansNow } from "./plansNow";
import { keepsEveryone } from "./everyoneCounts";
import { columnCounts, pairCounts, peopleOf } from "./findings";
import type { AnalysisReport, DataAnalysisResult, ReportFigure } from "../types/dataAnalysis";
import { claimInterval } from "./claim";
import { DotsOnScreen, groupDots } from "./groupDots";
import { modelView } from "./modelView";
import { keyNumbers, modelLines, partsOfReport, type KeyNumber, type ModelLine, type Part } from "./presentation";
import { useTerms, useThesisNames } from "./thesisFiles";
import { reportWith, sayIn, translated } from "./thesisWords";
import type { AnalysisItem, OutputItem } from "./outputs";
import { PublishView } from "./PublishView";
import { usePublishChoice } from "./usePublishChoice";
import "../styles/result.css";

/** The four ways to look at one result, and the tools that start from it. */
export type ResultView = "result" | "details" | "evidence" | "publish";

/** The views that are the result itself, in one place on the page. */
const pages: string[] = ["result", "details", "publish"] satisfies ResultView[];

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
          <Mixed className="equation-outcome">{l.outcome}</Mixed>
          <span className="equation-sign" aria-hidden="true">
            {dir === "rtl" ? "→" : "←"}
          </span>
          <span className="sr-only">{tx("explained by", "يفسره")}</span>
          {l.from.map((name, i) => (
            <React.Fragment key={name}>
              {i > 0 && <span className="equation-sign">+</span>}
              <Mixed>{name}</Mixed>
            </React.Fragment>
          ))}
        </p>
      ))}
    </div>
  );
};

/** A narrow box may put the interval under its name, and never breaks a number or the interval itself. */
const unbroken = (words: string) => words.replace(/ (?!\[)/g, "\u00a0");

const KeyStrip: React.FC<{ keys: KeyNumber[] }> = ({ keys }) => {
  const { tx } = useI18n();
  if (keys.length === 0) return null;
  return (
    <dl className="keys" aria-label={tx("The main numbers", "أهم الأرقام")}>
      {keys.map((k) => (
        <div key={`${k.name}${k.term ?? ""}`}>
          <dt>
            <Mixed>{k.name}</Mixed>
          </dt>
          <dd>
            <Mixed className="key-term">{k.term}</Mixed>
            <span className="key-value">
              <Mixed>{k.value}</Mixed>
            </span>
            {k.beside && (
              <span className="key-beside">
                {k.beside.split(" · ").map((part, i) => (
                  <React.Fragment key={part}>
                    {i > 0 && " · "}
                    <Mixed>{unbroken(part)}</Mixed>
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
          <li key={c}><InOrder>{setText(listInOrder(c, report.locale))}</InOrder></li>
        ))}
      </ul>
    </aside>
  );
};

/** A still drawing of a model, which the one to look into takes the place of. */
const isModel = (f: ReportFigure) => f.type === "structure" || f.type === "measurement";

const MOST_NAMED = 8;
/** The names of the tables under the summary, each of which opens its table. */
const TableIndex: React.FC<{ parts: Part[]; onOpen: (card: string) => void }> = ({ parts, onOpen }) => {
  const { tx } = useI18n();
  const cards = parts.flatMap((p) => p.cards);
  if (cards.length === 0) return null;
  const more = cards.length > MOST_NAMED;
  return (
    <nav className="table-index" aria-label={tx("Tables of this result", "جداول هذه النتيجة")}>
      <span>{tx("Tables:", "الجداول:")}</span>
      {cards.slice(0, MOST_NAMED).map((c) => (
        <button key={c.id} type="button" onClick={() => onOpen(c.id)}>
          {c.title}
        </button>
      ))}
      {more && (
        <button type="button" onClick={() => onOpen(cards[0].id)}>
          {tx(`all ${cards.length}`, `كلها (${cards.length})`)}
        </button>
      )}
    </nav>
  );
};

const SummaryView: React.FC<{ report: AnalysisReport; result: DataAnalysisResult; model?: React.ReactNode; children?: React.ReactNode }> = ({ report, result, model, children }) => {
  const { dir } = useI18n();
  const along = useContext(CopyWith);
  const look = useLook();
  const keys = useMemo(() => keyNumbers(result, report), [result, report]);
  const cautions = report.cautions ?? [];
  // The first words stay first, also when they warn.
  const said = report.paragraphs.filter((p, i) => i === 0 || !cautions.includes(p));
  const lead = isAnswer(report.paragraphs) && said.length > 0;
  const claim = useMemo(() => (lead ? claimInterval(result, report) : null), [lead, result, report]);
  const dots = useMemo(() => groupDots(result), [result]);
  const rest = lead ? said.slice(1) : said;
  const say = (p: string) => <p key={p}><InOrder>{setText(listInOrder(p, report.locale))}</InOrder></p>;
  // The drawing of the model stands in its own space, with every number that belongs to it.
  const figures = (report.figures ?? []).filter((f) => !(model && isModel(f)));
  const drawn = figures.length > 0;
  const beside = drawn && !model && (
    <div className="summary-figures">
      <DotsOnScreen.Provider value={dots}>
        <ReportFigures figures={figures} />
      </DotsOnScreen.Provider>
    </div>
  );
  return (
    <LookFrame>
      <div className="summary">
        {lead && (
          <div className="summary-claim">
            <div className="summary-lead">{say(said[0])}</div>
            {along && <CopyPart what="sentence" copy={() => putWords(Promise.resolve(copiedWords([setText(listInOrder(said[0], report.locale)), ...along.warnings.filter((l) => l !== said[0])], dir, look)))} />}
            {claim && <ClaimMark claim={claim} />}
          </div>
        )}
        {model}
        <KeyStrip keys={keys} />
        <div className={beside ? "summary-body has-figure" : "summary-body"}>
          {lead && beside}
          <div className="summary-words">
            {rest.length > 0 && <div className="da-summary">{rest.map(say)}</div>}
            <Cautions list={cautions.filter((c) => !said.includes(c))} report={report} />
          </div>
          {/* Without one answer above them, the sentences are the answer. */}
          {!lead && beside}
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

/** A result on one page, as it stands among the others: the summary with its drawing, and under it every table and note. */
export const WholeResult: React.FC<{ report: AnalysisReport; result: DataAnalysisResult; tableId: (index: number) => string; /** What a file says under this result, such as that its numbers are old. */ beside?: string }> = ({ report: plain, result, tableId, beside }) => {
  const { locale } = useI18n();
  const terms = useTerms(locale);
  const report = useMemo(() => reportWith(plain, terms), [plain, terms]);
  const { named, model, rest } = useModel(result, report);
  return (
    <CopyWith.Provider value={useAlong(report, notesUnder(report), beside)}>
      <ReportBody report={rest(plain)} tableId={tableId} top={<SummaryView report={report} result={named} model={model} />} />
    </CopyWith.Provider>
  );
};

/** The model of a result, to look into, with the names in the language of the screen. `rest`: the report without the still drawings that it takes the place of. */
function useModel(result: DataAnalysisResult, report: AnalysisReport) {
  const { locale } = useI18n();
  const terms = useTerms(locale);
  const { words } = useThesisNames();
  const named = useMemo(() => translated(result, sayIn(words, locale)), [result, words, locale]);
  const explored = useMemo(() => modelView(named, report), [named, report]);
  const model = explored && <ModelExplorer key={result.ranAt} view={explored} name={listInOrder(terms(report.heading?.name ?? report.title), locale)} />;
  const drawn = explored !== null && explored !== undefined;
  const rest = useCallback((r: AnalysisReport): AnalysisReport => (drawn && r.more ? { ...r, more: { ...r.more, figures: r.more.figures.filter((f) => !isModel(f)) } } : r), [drawn]);
  return { named, explored, model, rest };
}

const FROM_THE_TOP = 110;

/** Every table and note, with a list beside them that goes to each. */
const DetailsView: React.FC<{ report: AnalysisReport; parts: Part[]; /** The card to begin at. */ at: string | null }> = ({ report, parts, at }) => {
  const { tx } = useI18n();
  const [here, setHere] = useState("");
  const page = useRef<HTMLDivElement | null>(null);
  const cards = parts.flatMap((p) => p.cards);
  useEffect(() => {
    const scroller = scrollerOf(page.current);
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
  // Only on the way in: afterwards the person has moved on.
  const begin = useRef(at);
  useEffect(() => {
    if (begin.current) go(begin.current);
  }, []);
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
      {/* The same list where there is no room beside the tables. */}
      {cards.length > 1 && (
        <label className="details-jump">
          <span>{tx("Go to", "اذهب إلى")}</span>
          <select className="select" value={here} onChange={(e) => go(e.target.value)}>
            {parts.map((p) => (
              <optgroup key={p.id} label={p.title}>
                {p.cards.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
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
            {[...(report.more?.notes ?? []), ...notesUnder(report)].map((f) => (
              <p key={f}><InOrder>{setText(listInOrder(f, report.locale))}</InOrder></p>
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
  const kept = keepsEveryone(result);
  const partial = pairCounts(result) !== null || columnCounts(result) !== null;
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
              <div key={x.id} data-check={x.id} className="tool-row">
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
              ? `دخل في الحساب ${result.rowsUsed} من ${result.rowsTotal}.${left > 0 ? kept ? ` لم يدخل ${left} لأنهم لم يجيبوا عن أي فقرة من النموذج.` : ` لم يدخل ${left} لنقص إجابة.` : partial ? "" : " لم يُستبعد أحد لنقص إجابة."}`
              : `${result.rowsUsed} of ${result.rowsTotal} people were used.${left > 0 ? kept ? ` ${left} answered none of the items of the model, and are not counted.` : ` ${left} were left out for missing answers.` : partial ? "" : " No one was left out for missing answers."}`}
            {partial && ` ${pairCounts(result) ? tx("People behind each pair", "عدد المشاركين في كل ارتباط") : tx("People behind each column", "عدد المشاركين في كل عمود")}: ${peopleOf(result, locale)}.`}
          </p>
        </section>
      )}
      <section aria-label={howTitle(report.locale)}>
        <h3 className="evidence-title">{howTitle(report.locale)}</h3>
        <HowList report={report} />
        <div className="evidence-notes">
          {notesUnder(report).filter((f) => !cautions.includes(f)).map((f) => (
            <p key={f}><InOrder>{setText(listInOrder(f, report.locale))}</InOrder></p>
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
  news,
  actions,
  next,
  under,
  draft,
  item,
  onSaved,
}: {
  report: AnalysisReport;
  result: DataAnalysisResult;
  fresh: boolean;
  tools: ResultTool<T>[];
  current: ResultView | T;
  onSelect: (id: ResultView | T) => void;
  status: string;
  /** What came of the last thing that the person did here. */
  news?: React.ReactNode;
  actions: React.ReactNode;
  next: React.ReactNode;
  under?: React.ReactNode;
  draft?: Pick<AnalysisItem, "aiDraft" | "draftBy"> | null;
  /** The entry of the list that holds this result. */
  item?: OutputItem | null;
  onSaved?: () => void;
}) {
  const { locale, tx } = useI18n();
  const terms = useTerms(locale);
  const report = useMemo(() => reportWith(plain, terms), [plain, terms]);
  const { focused, setFocused } = useFocus();
  const [card, setCard] = useState<string | null>(null);
  const { choice, setChoice } = usePublishChoice(result);
  const checks = tools.filter((x) => x.check);
  const others = tools.filter((x) => !x.check);
  const check = checks.find((x) => x.id === current);
  const view: string = check ? "evidence" : current;
  const { named, explored, model, rest } = useModel(result, report);
  const lines = useMemo(() => modelLines(named), [named]);
  const parts = useMemo(() => partsOfReport(rest(report)), [rest, report]);
  const { words } = useThesisNames();
  const listed = useMemo(() => (item ? [item] : []), [item]);
  const standing = useBeside(listed);
  const { items: all = [] } = usePlansNow();
  const along = useAlong(report, notesUnder(report), item ? besideLine(item, { ...standing, called: sayIn(words, locale) }, locale, all) : "");
  const views: { id: ResultView; label: string }[] = [
    { id: "result", label: tx("Summary", "الملخص") },
    { id: "details", label: tx("Scientific details", "التفاصيل العلمية") },
    { id: "evidence", label: tx("Checks and evidence", "الفحوص والأدلة") },
    { id: "publish", label: tx("Publication", "معاينة النشر") },
  ];
  const shown = views.some((v) => v.id === view) || others.some((o) => o.id === view) ? view : "result";
  const page = useRef<HTMLDivElement | null>(null);
  const before = useRef(shown);
  // Another view begins at its top, with the tabs still in sight. Before the effects of the views, which may go on to a table.
  useLayoutEffect(() => {
    if (before.current === shown) return;
    before.current = shown;
    const scroller = scrollerOf(page.current);
    const start = page.current?.querySelector<HTMLElement>(".rw-head")?.offsetHeight ?? 0;
    if (scroller && scroller.scrollTop > start) scroller.scrollTop = start;
  }, [shown]);
  // The drawing says it better, and a large model would take many lines.
  const about = lines.length > 0 && !explored ? <ModelEquation lines={lines} /> : report.heading?.about ? <p className="rw-about">{listInOrder(terms(report.heading.about), locale)}</p> : null;
  return (
    <div className={`rw${fresh ? "" : " da-stale"}`} ref={page}>
      <header className="rw-head">
        <div className="rw-name">
          <h2 className="an-result-title"><InOrder>{listInOrder(terms(report.heading?.name ?? report.title), locale)}</InOrder></h2>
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
      {news}
      <PageTabs<string>
        label={tx("Views of the result, and what to ask about it", "طرق عرض النتيجة وما يمكن أن تسأله عنها")}
        tabs={[...views, ...others.map(({ id, label }) => ({ id: id as string, label }))]}
        current={shown}
        onSelect={(id) => (setCard(null), onSelect(id as ResultView | T))}
      >
        {/* The evidence has the way of calculation open, on the page itself. */}
        <section hidden={!pages.includes(shown)} aria-label={tx("Result", "النتيجة")} aria-busy={!fresh}>
          <div hidden={shown !== "result"}>
            <CopyWith.Provider value={fresh ? along : null}>
              <SummaryView report={report} result={named} model={model}>
                <TableIndex parts={parts} onOpen={(card) => (setCard(card), onSelect("details"))} />
              </SummaryView>
            </CopyWith.Provider>
            {next}
            {under}
          </div>
          {shown === "details" && (
            <CopyWith.Provider value={fresh ? along : null}>
              <DetailsView report={report} parts={parts} at={card} />
            </CopyWith.Provider>
          )}
          {shown === "publish" && <PublishView result={result} fresh={fresh} choice={choice} onChoice={setChoice} draft={draft} item={item} onSaved={onSaved} />}
          <HowCalculated report={report} />
        </section>
        <div hidden={shown !== "evidence"}>
          <EvidenceView report={report} result={result} tools={checks} open={check?.id ?? null} onOpen={(id) => onSelect(id ?? "evidence")} />
        </div>
        {others.map((x) => (
          <div key={x.id} hidden={shown !== x.id}>
            {x.panel}
          </div>
        ))}
      </PageTabs>
    </div>
  );
}
