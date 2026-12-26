import React, { useMemo, useState } from "react";
import { ChevronDown, FileDown, ShieldCheck } from "lucide-react";
import { api } from "../api/client";
import { Choice } from "../components/Choice";
import { Disclosure } from "../components/Disclosure";
import { Mixed } from "../components/Mixed";
import { DrawingRoom } from "../components/drawingRoom";
import { ReportBody } from "../components/ReportBody";
import { useRoom } from "../components/useRoom";
import { useI18n } from "../i18n";
import { explainError } from "../i18n/dataAnalysis";
import { looksText } from "../i18n/looks";
import { LOOK_STYLES, changeLook, isNumbered, numberTables, useLook } from "../look";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import { hasAnswers } from "./outputExport";
import { plainTitle } from "./presentation";
import { onPaper } from "./paper";
import { PRESETS, asHandedIn, isIn, newChoice, publication, tablesIn, type Preset, type PublishChoice } from "./publication";
import { FILE_KINDS, hasRoom, lookFor, saveReports, type FileKind } from "./saveReports";
import { FilePreview, useThesisFiles } from "./thesisFiles";
import { sayIn, translated } from "./thesisWords";

type Pair = readonly [en: string, ar: string];
const PRESET_WORDS: Record<Preset, [name: Pair, about: Pair]> = {
  publication: [["Publication", "للنشر"], ["The main tables and drawings, as a thesis or a paper shows them.", "الجداول والرسوم الأساسية كما تظهر في رسالة أو بحث."]],
  review: [["Scientific review", "للتحكيم"], ["With the detailed tables and all notes, for a supervisor or a reviewer.", "مع الجداول التفصيلية وكل الملاحظات، للمشرف أو المحكّم."]],
  evidence: [["Full evidence", "الدليل الكامل"], ["Everything behind the numbers. The answers of people stay out unless you allow them.", "كل ما وراء الأرقام. وتبقى إجابات الأشخاص خارج الملف إلا إذا سمحت أنت."]],
};

/** The width of an A4 page on the screen, in the size that it is printed in. */
const PAGE = 794;

/** The result on its page, as the file will show it, with what goes into it beside it. */
export const PublishView: React.FC<{
  result: DataAnalysisResult;
  fresh: boolean;
  choice: PublishChoice;
  onChoice: (choice: PublishChoice) => void;
  /** The draft of the assistant that the person has accepted, which stands after the sentences. */
  draft?: string | null;
  onSaved?: () => void;
}> = ({ result, fresh, choice, onChoice, draft, onSaved }) => {
  const { locale, tx } = useI18n();
  const L = (p: Pair) => p[locale === "ar" ? 1 : 0];
  const look = useLook();
  const files = useThesisFiles();
  const [open, setOpen] = useState<string | null>(null);
  const [state, setState] = useState<{ saving?: FileKind; saved?: string; error?: unknown }>({});
  const [desk, room] = useRoom<HTMLDivElement>();
  const set = (part: Partial<PublishChoice>) => {
    onChoice({ ...choice, ...part });
    setState({});
  };
  const inLanguage = (l: "ar" | "en", all = false) => {
    const say = sayIn(files.words, l);
    const report = asHandedIn(buildReport(translated(result, say), l, all));
    return draft ? { ...report, paragraphs: [...report.paragraphs, say(draft)] } : report;
  };
  const whole = useMemo(() => inLanguage(files.shown), [result, draft, files.words, files.shown, look]); // eslint-disable-line react-hooks/exhaustive-deps
  const page = useMemo(() => {
    const made = numberTables(publication(whole, choice), look);
    return { ...made, tables: made.tables.map((t) => onPaper(t, made.locale)) };
  }, [whole, choice, look]);
  const offered = tablesIn(whole, choice.preset);
  const answers = hasAnswers(result);
  const single = offered.some((t) => t.table.people && isIn(choice, t));
  const more = choice.preset === "evidence" && (result.printout?.length ?? 0) > 0;

  const save = async (ext: FileKind) => {
    setState({ saving: ext });
    try {
      const file = await files.save({
        title: tx("Save the result", "احفظ النتيجة"),
        name: (l) => inLanguage(l).title,
        ext,
        // Its own words over a table were written for the language that the page shows.
        write: (dest, l, say) => {
          const own = { ...choice, ...(l === files.shown ? {} : { titles: {}, note: "" }), people: choice.people && ext === "html" };
          const at = lookFor(ext, look);
          return saveReports(dest, [numberTables(publication(inLanguage(l, more && hasRoom(dest)), own), at)], at, 0, say);
        },
      });
      setState(file ? { saved: file } : {});
      if (file) onSaved?.();
    } catch (error) {
      setState({ error });
    }
  };
  const tick = (label: string, on: boolean, change: (on: boolean) => void) => (
    <label className="da-check">
      <input type="checkbox" checked={on} onChange={(e) => change(e.target.checked)} />
      <span>{label}</span>
    </label>
  );

  return (
    <div className="publish">
      <div className="publish-options">
        <fieldset>
          <legend>{tx("What the file is for", "الغرض من الملف")}</legend>
          {PRESETS.map((p) => (
            <label key={p} className="publish-preset">
              <input type="radio" name="publish-preset" checked={choice.preset === p} onChange={() => set({ ...newChoice(p), titles: choice.titles, note: choice.note })} />
              <span>
                <strong>{L(PRESET_WORDS[p][0])}</strong>
                <small>{L(PRESET_WORDS[p][1])}</small>
              </span>
            </label>
          ))}
        </fieldset>
        <div>
          <Choice label={looksText[locale].title} value={look.style} options={LOOK_STYLES.map((style) => ({ value: style, label: looksText[locale].styles[style][0] }))} onChange={(style) => changeLook({ style })} />
          {isNumbered(look) && (
            <label className="publish-number">
              {looksText[locale].firstTable}
              <input className="input" type="number" min={1} max={999} dir="ltr" value={look.firstTable} onChange={(e) => changeLook({ firstTable: Number(e.target.value) })} />
            </label>
          )}
        </div>
        <Disclosure title={tx("What is in it", "محتوى الملف")} hint={tx(`${page.tables.length} of ${offered.length} tables`, `${page.tables.length} من ${offered.length} جدول`)}>
          {tick(tx("The sentences", "الجمل المكتوبة"), choice.sentences, (sentences) => set({ sentences }))}
          {whole.figures && whole.figures.length > 0 && tick(tx("The drawings", "الرسوم"), choice.drawings, (drawings) => set({ drawings }))}
          {tick(tx("Notes on the method", "ملاحظات على الطريقة"), choice.notes, (notes) => set({ notes }))}
          <div className="publish-tables">
            {offered.map(({ key, table: t }) => {
              const name = plainTitle(t);
              const off = !isIn(choice, { key, table: t });
              // What is said about single people is asked for by name. Everything else is there unless it is taken out.
              const list = t.people ? "allowed" : "without";
              const put = (on: boolean) => set({ [list]: on === (list === "allowed") ? [...choice[list], key] : choice[list].filter((k) => k !== key) });
              const hidden = choice.hidden[key] ?? [];
              return (
                <div key={key}>
                  <div className="publish-table">
                    {tick(t.people ? tx(`${name} (about single people: only if you may share it)`, `${name} (عن أشخاص بعينهم: فقط إذا كان مسموحًا لك بمشاركته)`) : name, !off, put)}
                    <button type="button" aria-expanded={open === key} aria-label={tx(`Edit: ${name}`, `عدّل: ${name}`)} disabled={off} onClick={() => setOpen(open === key ? null : key)}>
                      <ChevronDown size={16} aria-hidden="true" />
                    </button>
                  </div>
                  {open === key && !off && (
                    <div className="publish-edit">
                      <label>
                        {tx("Title of the table", "عنوان الجدول")}
                        <input className="input" dir="auto" placeholder={name} value={choice.titles[key] ?? ""} onChange={(e) => set({ titles: { ...choice.titles, [key]: e.target.value } })} />
                      </label>
                      <span>{tx("Columns", "الأعمدة")}</span>
                      {t.headers.slice(1).map((h, c) => (
                        <React.Fragment key={c}>{tick(h, !hidden.includes(c), (on) => set({ hidden: { ...choice.hidden, [key]: on ? hidden.filter((x) => x !== c) : [...hidden, c] } }))}</React.Fragment>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <label className="publish-note">
            {tx("A note of yours under the tables", "ملاحظة منك تحت الجداول")}
            <textarea className="textarea" rows={2} dir="auto" value={choice.note} onChange={(e) => set({ note: e.target.value })} />
          </label>
        </Disclosure>
        {answers && choice.preset === "evidence" && (
          <div className="publish-people">
            {tick(tx("Add the answers of each person to the HTML page. I am allowed to share them.", "أضف إجابات كل شخص إلى صفحة HTML، وأنا مسموح لي بمشاركتها."), choice.people, (on) => set({ people: on }))}
          </div>
        )}
      </div>

      <div className="publish-main">
        <div className="publish-bar">
          <span className="sheet-meta publish-safe">
            <ShieldCheck size={15} aria-hidden="true" />
            {[
              choice.people && tx("The HTML page will hold the answers of each person.", "صفحة HTML ستحتوي على إجابات كل شخص."),
              single && tx("The file will hold a table about single people.", "الملف سيحتوي على جدول عن أشخاص بعينهم."),
              !choice.people && !single && tx("No table about single people in the file.", "لا يوجد في الملف جدول عن أشخاص بعينهم."),
              more && tx("Excel and HTML also hold every table behind the model.", "ملف Excel وصفحة HTML فيهما أيضًا كل الجداول التي وراء النموذج."),
            ]
              .filter(Boolean)
              .join(" ")}
          </span>
          <div className="publish-files">
            {(Object.keys(FILE_KINDS) as FileKind[]).map((k) => (
              <button key={k} type="button" className={`btn btn-sm${k === "docx" ? " btn-primary" : ""}`} disabled={!api.isTauri() || !fresh || state.saving !== undefined} onClick={() => save(k)}>
                <FileDown size={14} aria-hidden="true" />
                {FILE_KINDS[k]}
              </button>
            ))}
          </div>
        </div>
        {state.saved && (
          <p className="callout" role="status">
            {tx("Saved:", "تم الحفظ:")} <Mixed>{state.saved}</Mixed>
          </p>
        )}
        {state.error !== undefined && (
          <p className="callout callout-err" role="alert">
            {explainError(state.error, locale)}
          </p>
        )}
        <div className="publish-desk" ref={desk}>
          <FilePreview locale={files.shown}>
            {/* The whole page becomes smaller, so that its lines break where they will break in the file. */}
            <article className="publish-page on-paper" style={{ width: PAGE, zoom: Math.min(1, (room?.w ?? PAGE) / PAGE) }} aria-label={tx("The page as it will be saved", "الصفحة كما ستُحفظ")}>
              <h2>{page.title}</h2>
              <DrawingRoom.Provider value="paper">
                <ReportBody report={page} />
              </DrawingRoom.Provider>
            </article>
          </FilePreview>
        </div>
      </div>
    </div>
  );
};
