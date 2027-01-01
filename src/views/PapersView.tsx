import React, { useCallback, useMemo, useState } from "react";
import { BarsFigure } from "../components/BarsFigure";
import { ChapterBody } from "../components/ChapterBody";
import { Disclosure } from "../components/Disclosure";
import { LookFrame } from "../components/LookFrame";
import { Mixed } from "../components/Mixed";
import { PageHeader } from "../components/PageHeader";
import { PageTabs } from "../components/PageTabs";
import { PaperHead } from "../components/PaperHead";
import { LEAST_PAGE, PaperPage } from "../components/PaperPage";
import { ReportFigures } from "../components/ReportFigures";
import { WorkPanes } from "../components/WorkPanes";
import { ColumnMeanings } from "../components/ColumnMeanings";
import { useI18n } from "../i18n";
import { PAPERS, papersText, type PaperId } from "../i18n/papers";
import { useLook } from "../look";
import type { DatasetSummary, Meaning, Preparation } from "../types/dataAnalysis";
import type { Choices } from "./analysisChoices";
import { codebookOf } from "./codebook";
import { buildDefinitions } from "./definitionsReport";
import { buildMethod } from "./methodReport";
import { saveDeck, saveReports } from "./saveReports";
import { FilePreview, useItemsShown, useTerms, useThesisSave } from "./thesisFiles";
import { chapterIn, dataIn, itemsIn, papersIn, sayIn, withTerms } from "./thesisWords";
import { titleOf } from "./outputExport";
import type { OutputItem } from "./outputs";
import { MOST_RESULT_SLIDES, analysesIn, chosenIn, mixesCopies, onSlides, type Papers } from "./papers";
import { blocksOnPaper } from "./paper";
import { buildPlain } from "./plainReport";
import { buildReferences } from "./referencesReport";
import { buildDeck, testedIn, type Slide } from "./slides";
import type { useOutputs } from "./useOutputs";
import "../styles/papers.css";
import { useBeside } from "../components/OldNumbers";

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
                <Mixed>{h}</Mixed>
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
  /** What the person said about numbers such as 99, and about numbers that can be amounts. */
  choices: Pick<Choices, "noAnswer" | "roles">;
  busy: boolean;
  /** Saves what the person wrote about the columns. Gives back the problem, or null. */
  onMeanings: (meanings: Meaning[]) => Promise<unknown>;
  /** The paper to begin with. */
  first?: PaperId;
  onOpenData: () => void;
  onBack: () => void;
}> = ({ outputs, data, preparation, choices, busy, onMeanings, first = "method", onOpenData, onBack }) => {
  const { locale } = useI18n();
  const t = papersText[locale];
  const look = useLook();
  const { items, papers, setPapers, chapter } = outputs;
  const [tab, setTab] = useState<PaperId>(first);
  const { files, save: write, saving, saved, forget } = useThesisSave();

  const all = analysesIn(items);
  const chosen = useMemo(() => chosenIn(items, papers), [items, papers]);
  const change = (patch: Partial<Papers>) => {
    forget();
    setPapers({ ...papers, ...patch });
  };

  const titles = useItemsShown(items);
  const titleShown = (item: OutputItem) => titleOf(titles.find((i) => i.id === item.id) ?? item, locale);
  const { words, shown: inFile } = files;
  const beside = useBeside(items, data);
  const reportIn = useCallback(
    (l: "ar" | "en") => {
      if (tab === "definitions") return data && buildDefinitions(...dataIn(data, preparation, words, l), l, choices.noAnswer, codebookOf(data, preparation, choices.noAnswer).version);
      if (tab === "slides" || chosen.length === 0) return null;
      const results = analysesIn(itemsIn(chosen, words, l, items));
      if (tab === "method") return buildMethod(results, l);
      return tab === "references" ? buildReferences(results.map((i) => i.result), l) : buildPlain(results, papersIn(papers, words, l).study, l, beside);
    },
    [tab, data, preparation, choices.noAnswer, chosen, papers, words, items, beside],
  );
  const deckIn = useCallback(
    (l: "ar" | "en") => (tab === "slides" && chosen.length > 0 ? buildDeck(analysesIn(itemsIn(chosen, words, l, items)), papersIn(papers, words, l), l, chapter && { chapter: chapterIn(chapter, items, words, l), items: itemsIn(items, words, l) }, { ...beside, called: sayIn(words, l) }) : null),
    [tab, chosen, papers, words, chapter, items, beside],
  );
  const report = useMemo(() => reportIn(inFile), [reportIn, inFile]);
  const page = useMemo(() => report && blocksOnPaper(report, inFile), [report, inFile]);
  const terms = useTerms(inFile);
  const deck = useMemo(() => withTerms(deckIn(inFile), terms), [deckIn, inFile, terms]);
  const shown = onSlides(chosen, papers, testedIn(chapter)).map((i) => i.id);

  const save = (kind: "docx" | "pdf") => {
    const [ext, name] = deck ? ["pptx", "PowerPoint"] : [kind, kind.toUpperCase()];
    return write({
      title: deck ? t.savePowerPoint : t.save,
      name: (l) => papersText[l].tabs[tab],
      ext,
      kind: name,
      write: async (dest, l, say) => {
        const [slides, paper] = [deckIn(l), reportIn(l)];
        if (slides) await saveDeck(dest, slides, say);
        else if (paper) await saveReports(dest, [paper], look, 0, say);
      },
    });
  };

  const field = (key: "study" | "author" | "place") => (
    <label className="field-over">
      <span className="field-label">{t[key]}</span>
      <input className="input" dir={papers[key] ? "auto" : undefined} value={papers[key]} onChange={(e) => change({ [key]: e.target.value })} />
    </label>
  );

  /** Why there is no page yet. */
  const missing =
    tab === "definitions" ? (
      !data && (
        <div className="callout callout-warn row-wrap">
          <span>{t.noData}</span>
          <button type="button" className="btn btn-sm" onClick={onOpenData}>
            {t.openData}
          </button>
        </div>
      )
    ) : (
      chosen.length === 0 && <p className="callout callout-warn">{all.length === 0 ? t.empty : t.noneChosen}</p>
    );

  const setup = (
    <div className="cw-outline">
      <PageHeader title={t.title} subtitle={t.subtitle} back={{ label: t.back, onClick: onBack }} />
      <PageTabs
        upright
        label={t.title}
        tabs={PAPERS.map((id) => ({ id, label: t.tabs[id] }))}
        current={tab}
        onSelect={(id) => {
          setTab(id);
          forget();
        }}
      >
        <div className="stack">
          <p>{t.about[tab]}</p>
          {(tab === "plain" || tab === "slides") && chosen.length > 0 && (
            <fieldset className="pp-details">
              <legend className="sr-only">{t.details}</legend>
              {field("study")}
              {tab === "slides" && field("author")}
              {tab === "slides" && field("place")}
            </fieldset>
          )}
          {tab === "slides" && chosen.length > 0 && (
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
          {tab === "definitions" && data && <p className="callout callout-info">{t.privacy}</p>}
          {tab === "definitions" && data && <ColumnMeanings key={JSON.stringify([data.fileName, data.sheet])} data={data} preparation={preparation} choices={choices} busy={busy} onSave={onMeanings} />}
          {tab !== "definitions" && mixesCopies(chosen) && <p className="callout callout-warn">{t.mixed}</p>}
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
        </div>
      </PageTabs>
    </div>
  );

  return (
    <div className="stack stack-page an-page">
      <WorkPanes setupLabel={t.outline} setup={setup} strip={t.title} place="papers">
        <section className="cw-paper" aria-label={t.preview}>
          <PaperHead
            says={t.tabs[tab]}
            only={t.only}
            files={deck ? [{ name: t.savePowerPoint, save: () => void save("docx") }] : report ? [{ name: "PDF", save: () => void save("pdf") }, { name: t.save, save: () => void save("docx") }] : []}
            saving={saving && t.saving}
            saved={saved}
          />
          {missing && <div className="cw-note">{missing}</div>}
          {page && (
            <PaperPage locale={inFile} least={LEAST_PAGE}>
              <div className={`pp-${tab}`}>
                <ChapterBody report={page} />
              </div>
            </PaperPage>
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
        </section>
      </WorkPanes>
    </div>
  );
};
