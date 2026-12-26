import React, { useMemo, useState } from "react";
import { ChevronDown, FileDown, ShieldCheck } from "lucide-react";
import { api } from "../api/client";
import { Disclosure } from "../components/Disclosure";
import { ReportBody } from "../components/ReportBody";
import { useRoom } from "../components/useRoom";
import { useI18n } from "../i18n";
import { explainError } from "../i18n/dataAnalysis";
import { looksText } from "../i18n/looks";
import { LOOK_STYLES, isNumbered, numberTables, setLook, useLook } from "../look";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import { plainTitle } from "./presentation";
import { PRESETS, newChoice, publication, tableKey, tablesIn, type Preset, type PublishChoice } from "./publication";
import { FILE_KINDS, lookFor, saveReports, type FileKind } from "./saveReports";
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
export const PublishView: React.FC<{ result: DataAnalysisResult; fresh: boolean; onSaved?: () => void }> = ({ result, fresh, onSaved }) => {
  const { locale, tx } = useI18n();
  const L = (p: Pair) => p[locale === "ar" ? 1 : 0];
  const look = useLook();
  const files = useThesisFiles();
  const [choice, setChoice] = useState<PublishChoice>(() => newChoice("publication"));
  const [open, setOpen] = useState<string | null>(null);
  const [state, setState] = useState<{ saving?: FileKind; saved?: string; error?: unknown }>({});
  const [desk, room] = useRoom<HTMLDivElement>();
  const set = (part: Partial<PublishChoice>) => {
    setChoice((c) => ({ ...c, ...part }));
    setState({});
  };
  const inLanguage = (l: "ar" | "en", all = false) => buildReport(translated(result, sayIn(files.words, l)), l, all);
  const whole = useMemo(() => inLanguage(files.shown), [result, files.words, files.shown]); // eslint-disable-line react-hooks/exhaustive-deps
  const page = useMemo(() => numberTables(publication(whole, choice), look), [whole, choice, look]);
  const offered = tablesIn(whole, choice.preset);
  const people = result.printout?.some((t) => t.id === "pls_answers") ?? false;

  const save = async (ext: FileKind) => {
    setState({ saving: ext });
    try {
      const file = await files.save({
        title: tx("Save the result", "احفظ النتيجة"),
        name: (l) => inLanguage(l).title,
        ext,
        // Its own words over a table were written for the language that the page shows.
        write: (dest, l, say) => {
          const own = l === files.shown ? choice : { ...choice, titles: {}, note: "" };
          const at = lookFor(ext, look);
          return saveReports(dest, [numberTables(publication(inLanguage(l, choice.preset === "evidence"), own), at)], at, 0, say);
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
              <input type="radio" name="publish-preset" checked={choice.preset === p} onChange={() => setChoice({ ...newChoice(p), titles: choice.titles, note: choice.note })} />
              <span>
                <strong>{L(PRESET_WORDS[p][0])}</strong>
                <small>{L(PRESET_WORDS[p][1])}</small>
              </span>
            </label>
          ))}
        </fieldset>
        <fieldset>
          <legend>{looksText[locale].title}</legend>
          <div className="segmented" role="group" aria-label={looksText[locale].title}>
            {LOOK_STYLES.map((s) => (
              <button key={s} type="button" aria-pressed={look.style === s} onClick={() => setLook({ style: s })}>
                {looksText[locale].styles[s][0]}
              </button>
            ))}
          </div>
          {isNumbered(look) && (
            <label className="publish-number">
              {looksText[locale].firstTable}
              <input className="input" type="number" min={1} max={999} dir="ltr" value={look.firstTable} onChange={(e) => setLook({ firstTable: Number(e.target.value) })} />
            </label>
          )}
        </fieldset>
        <Disclosure title={tx("What is in it", "محتوى الملف")} hint={tx(`${page.tables.length} of ${offered.length} tables`, `${page.tables.length} من ${offered.length} جدول`)}>
          {tick(tx("The sentences", "الجمل المكتوبة"), choice.sentences, (sentences) => set({ sentences }))}
          {whole.figures && whole.figures.length > 0 && tick(tx("The drawings", "الرسوم"), choice.drawings, (drawings) => set({ drawings }))}
          {tick(tx("Notes on the method", "ملاحظات على الطريقة"), choice.notes, (notes) => set({ notes }))}
          <div className="publish-tables">
            {offered.map((t, i) => {
              const key = tableKey(t, i);
              const name = plainTitle(t);
              const off = choice.without.includes(key);
              const hidden = choice.hidden[key] ?? [];
              return (
                <div key={key}>
                  <div className="publish-table">
                    {tick(name, !off, (on) => set({ without: on ? choice.without.filter((k) => k !== key) : [...choice.without, key] }))}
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
        {people && choice.preset === "evidence" && (
          <div className="publish-people">
            {tick(tx("Add the answers of each person to the HTML page. I am allowed to share them.", "أضف إجابات كل شخص إلى صفحة HTML، وأنا مسموح لي بمشاركتها."), choice.people, (on) => set({ people: on }))}
          </div>
        )}
      </div>

      <div className="publish-main">
        <div className="publish-bar">
          <span className="sheet-meta publish-safe">
            <ShieldCheck size={15} aria-hidden="true" />
            {choice.people ? tx("The HTML page will hold the answers of each person.", "صفحة HTML ستحتوي على إجابات كل شخص.") : tx("No answers of single people in the file.", "لا توجد إجابات أشخاص في الملف.")}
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
            {tx("Saved:", "تم الحفظ:")} <bdi>{state.saved}</bdi>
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
            <article className="publish-page" style={{ width: PAGE, zoom: Math.min(1, (room?.w ?? PAGE) / PAGE) }} aria-label={tx("The page as it will be saved", "الصفحة كما ستُحفظ")}>
              <h2>{page.title}</h2>
              <ReportBody report={page} />
            </article>
          </FilePreview>
        </div>
      </div>
    </div>
  );
};
