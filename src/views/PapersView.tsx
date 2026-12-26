import React, { useCallback, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, FileDown } from "lucide-react";
import { api } from "../api/client";
import { BarsFigure } from "../components/BarsFigure";
import { ChapterBody } from "../components/ChapterBody";
import { Disclosure } from "../components/Disclosure";
import { LookFrame } from "../components/LookFrame";
import { Mixed } from "../components/Mixed";
import { PageTabs } from "../components/PageTabs";
import { ReportFigures } from "../components/ReportFigures";
import { useI18n } from "../i18n";
import { explainOutputError } from "../i18n/outputs";
import { PAPERS, papersText, type PaperId } from "../i18n/papers";
import { useLook } from "../look";
import type { DatasetSummary, Preparation } from "../types/dataAnalysis";
import { buildDefinitions } from "./definitionsReport";
import { buildMethod } from "./methodReport";
import { saveDeck, saveReports } from "./saveReports";
import { FileLanguagePicker, FilePreview, useItemsShown, useTerms, useThesisFiles } from "./thesisFiles";
import { chapterIn, dataIn, itemsIn, papersIn, withTerms } from "./thesisWords";
import { titleOf } from "./outputExport";
import type { OutputItem } from "./outputs";
import { MOST_RESULT_SLIDES, analysesIn, chosenIn, mixesCopies, onSlides, type Papers } from "./papers";
import { buildPlain } from "./plainReport";
import { buildReferences } from "./referencesReport";
import { buildDeck, testedIn, type Slide } from "./slides";
import type { useOutputs } from "./useOutputs";
import "../styles/papers.css";

const SlidePreview: React.FC<{ slide: Slide; label: string }> = ({ slide, label }) => (
  <li className={slide.cover ? "pp-slide on-paper pp-cover" : "pp-slide on-paper"} aria-label={label}>
    <h2>
      <Mixed>{slide.title}</Mixed>
    </h2>
    {slide.bars && <BarsFigure bars={slide.bars} />}
    {slide.table && (
      <table>
        <thead>
          <tr>
            {slide.table.headers.map((h) => (
              <th key={h} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {slide.table.rows.map((row, i) => (
            <tr key={i}>
              {row.map((cell, j) => (
                <td key={j}>
                  <Mixed>{cell}</Mixed>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    )}
    {slide.drawing && (
      <LookFrame as="app">
        <div className="pp-drawing">
          <ReportFigures figures={[slide.drawing.figure]} tools={false} />
        </div>
      </LookFrame>
    )}
    {slide.lines.length > 0 && (
      <ul>
        {slide.lines.map((line, i) => (
          <li key={i}>
            <Mixed>{line}</Mixed>
          </li>
        ))}
      </ul>
    )}
    {slide.note && (
      <p className="pp-note">
        <Mixed>{slide.note}</Mixed>
      </p>
    )}
  </li>
);

export const PapersView: React.FC<{
  outputs: ReturnType<typeof useOutputs>;
  data: DatasetSummary | null;
  preparation: Preparation;
  /** The paper to begin with. */
  first?: PaperId;
  onOpenData: () => void;
  onBack: () => void;
}> = ({ outputs, data, preparation, first = "method", onOpenData, onBack }) => {
  const { locale, dir } = useI18n();
  const t = papersText[locale];
  const look = useLook();
  const { items, papers, setPapers, chapter } = outputs;
  const [tab, setTab] = useState<PaperId>(first);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<{ file: string } | { error: unknown } | null>(null);

  const all = analysesIn(items);
  const chosen = useMemo(() => chosenIn(items, papers), [items, papers]);
  const change = (patch: Partial<Papers>) => {
    setSaved(null);
    setPapers({ ...papers, ...patch });
  };

  const titles = useItemsShown(items);
  const titleShown = (item: OutputItem) => titleOf(titles.find((i) => i.id === item.id) ?? item, locale);
  const files = useThesisFiles();
  const { words, shown: inFile } = files;
  const reportIn = useCallback(
    (l: "ar" | "en") => {
      if (tab === "definitions") return data && buildDefinitions(...dataIn(data, preparation, words, l), l);
      if (tab === "slides" || chosen.length === 0) return null;
      const results = analysesIn(itemsIn(chosen, words, l));
      if (tab === "method") return buildMethod(results, l);
      return tab === "references" ? buildReferences(results.map((i) => i.result), l) : buildPlain(results, papersIn(papers, words, l).study, l);
    },
    [tab, data, preparation, chosen, papers, words],
  );
  const deckIn = useCallback(
    (l: "ar" | "en") => (tab === "slides" && chosen.length > 0 ? buildDeck(analysesIn(itemsIn(chosen, words, l)), papersIn(papers, words, l), l, chapter && { chapter: chapterIn(chapter, items, words, l), items: itemsIn(items, words, l) }) : null),
    [tab, chosen, papers, words, chapter, items],
  );
  const report = useMemo(() => reportIn(inFile), [reportIn, inFile]);
  const terms = useTerms(inFile);
  const deck = useMemo(() => withTerms(deckIn(inFile), terms), [deckIn, inFile, terms]);
  const shown = onSlides(chosen, papers, testedIn(chapter)).map((i) => i.id);

  const save = async (kind: "docx" | "pdf") => {
    const [ext, name] = deck ? ["pptx", "PowerPoint"] : [kind, kind.toUpperCase()];
    const label = deck ? t.savePowerPoint : t.save;
    setSaving(true);
    try {
      const file = await files.save({
        title: label,
        name: (l) => papersText[l].tabs[tab],
        ext,
        kind: name,
        write: async (dest, l, say) => {
          const [slides, paper] = [deckIn(l), reportIn(l)];
          if (slides) await saveDeck(dest, slides, say);
          else if (paper) await saveReports(dest, [paper], look, 0, say);
        },
      });
      if (file) setSaved({ file });
    } catch (error) {
      setSaved({ error });
    } finally {
      setSaving(false);
    }
  };

  const Back = dir === "rtl" ? ArrowRight : ArrowLeft;
  const field = (key: "study" | "author" | "place") => (
    <label className="pp-field">
      <span className="field-label">{t[key]}</span>
      <input className="input" dir={papers[key] ? "auto" : undefined} value={papers[key]} onChange={(e) => change({ [key]: e.target.value })} />
    </label>
  );

  return (
    <div className="stack stack-page">
      <div className="page-header">
        <div>
          <button type="button" className="link th-back" onClick={onBack}>
            <Back size={15} aria-hidden="true" /> {t.back}
          </button>
          <h1 className="page-title">{t.title}</h1>
          <p className="page-subtitle">{t.subtitle}</p>
        </div>
      </div>
      <PageTabs
        label={t.title}
        tabs={PAPERS.map((id) => ({ id, label: t.tabs[id] }))}
        current={tab}
        onSelect={(id) => {
          setTab(id);
          setSaved(null);
        }}
      >
        <div className="stack">
          <div className="sheet stack">
            <p>{t.about[tab]}</p>
            {tab !== "definitions" && all.length === 0 && <p className="callout callout-warn">{t.empty}</p>}
            {tab !== "definitions" && all.length > 0 && (
              <Disclosure title={t.chosen} hint={t.chosenCount(chosen.length, all.length)}>
                <div className="pp-checks">
                  {all.map((i) => (
                    <label key={i.id} className="da-check">
                      <input
                        type="checkbox"
                        checked={!papers.without.includes(i.id)}
                        onChange={(e) => change({ without: e.target.checked ? papers.without.filter((id) => id !== i.id) : [...papers.without, i.id] })}
                      />
                      <Mixed>{titleShown(i)}</Mixed>
                    </label>
                  ))}
                </div>
              </Disclosure>
            )}
            {tab !== "definitions" && all.length > 0 && chosen.length === 0 && <p className="callout callout-warn">{t.noneChosen}</p>}
            {tab !== "definitions" && mixesCopies(chosen) && <p className="callout callout-warn">{t.mixed}</p>}
            {(tab === "plain" || deck) && chosen.length > 0 && (
              <fieldset className="pp-details">
                <legend className="sr-only">{t.details}</legend>
                {field("study")}
                {deck && field("author")}
                {deck && field("place")}
              </fieldset>
            )}
            {deck && (
              <fieldset className="pp-details pp-checks">
                <legend className="field-label">{t.onSlides(MOST_RESULT_SLIDES)}</legend>
                {chosen.map((i) => {
                  const on = shown.includes(i.id);
                  return (
                    <label key={i.id} className="da-check">
                      <input type="checkbox" checked={on} disabled={on ? shown.length === 1 : shown.length >= MOST_RESULT_SLIDES} onChange={() => change({ slides: on ? shown.filter((id) => id !== i.id) : [...shown, i.id] })} />
                      <Mixed>{titleShown(i)}</Mixed>
                    </label>
                  );
                })}
              </fieldset>
            )}
            {tab === "definitions" &&
              (data ? (
                <p className="callout callout-info">{t.privacy}</p>
              ) : (
                <div className="callout callout-warn row-wrap">
                  <span>{t.noData}</span>
                  <button type="button" className="btn btn-sm" onClick={onOpenData}>
                    {t.openData}
                  </button>
                </div>
              ))}
            {(report || deck) && <FileLanguagePicker />}
            {(report || deck) && (
              <div className="row-wrap">
                {api.isTauri() && (
                  <button type="button" className="btn btn-primary" onClick={() => save("docx")} disabled={saving}>
                    <FileDown size={15} aria-hidden="true" />
                    {saving ? t.saving : deck ? t.savePowerPoint : t.save}
                  </button>
                )}
                  {report && !deck && api.isTauri() && (
                    <button type="button" className="btn" onClick={() => save("pdf")} disabled={saving}>
                      <FileDown size={16} aria-hidden="true" />
                      PDF
                    </button>
                  )}
                {saved && "file" in saved && <span role="status">{t.saved(saved.file)}</span>}
              </div>
            )}
            {saved && "error" in saved && (
              <p className="callout callout-err" role="alert">
                {explainOutputError(saved.error, locale)}
              </p>
            )}
          </div>
          {report && (
            <section className={`sheet pp-paper pp-${tab}`} aria-label={t.preview}>
              <FilePreview locale={inFile}>
                <ChapterBody report={report} />
              </FilePreview>
            </section>
          )}
          {deck && (
            <FilePreview locale={inFile}>
              <ol className="pp-slides" aria-label={t.preview}>
                {deck.slides.map((s, i) => (
                  <SlidePreview key={i} slide={s} label={t.slide(i + 1, deck.slides.length)} />
                ))}
              </ol>
            </FilePreview>
          )}
        </div>
      </PageTabs>
    </div>
  );
};
