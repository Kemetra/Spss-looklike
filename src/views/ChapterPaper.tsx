import React, { useDeferredValue, useMemo } from "react";
import { FileDown, Maximize2, Minimize2 } from "lucide-react";
import { api } from "../api/client";
import { ChapterBody } from "../components/ChapterBody";
import { PaperPage } from "../components/PaperPage";
import { useFocus } from "../components/WorkPanes";
import { useI18n } from "../i18n";
import { chapterText, documentText } from "../i18n/chapter";
import { explainOutputError } from "../i18n/outputs";
import { useLook } from "../look";
import type { Chapter } from "./chapter";
import { BEFORE, placesOf } from "./chapterEntries";
import { chapterReport, type useChapterFile } from "./chapterFile";
import type { OutputItem } from "./outputs";
import { onPaper } from "./paper";
import { FileLanguagePicker } from "./thesisFiles";
import { itemsIn } from "./thesisWords";

/** Smaller than this, the text of the page is hard to read. */
const LEAST = 0.82;

/** The chapter as it will be saved, with a button at each part that opens it beside the page. */
export const ChapterPaper: React.FC<{
  chapter: Chapter;
  items: OutputItem[];
  file: ReturnType<typeof useChapterFile>;
  /** The part that is open. */
  part: string | null;
  /** "Hypothesis 2", in the language of the screen. */
  nameOf: (id: string) => string;
  onPart: (id: string) => void;
}> = ({ chapter, items, file: { files, save, saving, saved }, part, nameOf, onPart }) => {
  const { locale, tx } = useI18n();
  const t = chapterText[locale];
  const look = useLook();
  const { focused, setFocused, unfold } = useFocus();
  // The page may follow a little later, so that typing never waits for it.
  const [own, results] = [useDeferredValue(chapter), useDeferredValue(items)];
  const { shown, words } = files;
  const said = useMemo(() => itemsIn(results, words, shown), [results, words, shown]);
  const { report, parts } = useMemo(() => {
    const made = chapterReport(own, results, words, look, shown, said);
    const blocks = made.blocks ?? [];
    return {
      report: { ...made, blocks: blocks.map((b) => (b.type === "table" && b.own ? onPaper(b, shown) : b)) },
      parts: placesOf(blocks, own.hypotheses.map((h) => h.id), documentText(shown, own.feminine)),
    };
  }, [own, results, words, look, shown, said]);
  const open = (id: string) => {
    unfold();
    onPart(id);
  };
  const only = focused ? tx("Show everything", "أظهر كل شيء") : t.only;
  const untested = chapter.hypotheses.filter((h) => !h.results.some((l) => items.some((i) => i.id === l.itemId))).length;
  return (
    <section className="cw-paper" aria-label={t.asSaved}>
      <header className="cw-head">
        <div className="cw-bar">
          <p className="cw-says">{t.asSaved}</p>
          <FileLanguagePicker />
          <div className="cw-files">
            <button type="button" className="btn btn-sm" aria-pressed={focused} title={only} aria-label={only} onClick={() => setFocused(!focused)}>
              {focused ? <Minimize2 size={15} aria-hidden="true" /> : <Maximize2 size={15} aria-hidden="true" />}
              {focused && only}
            </button>
            {api.isTauri() && (
              <>
                <button type="button" className="btn btn-sm" onClick={() => save("pdf")} disabled={saving}>
                  <FileDown size={15} aria-hidden="true" />
                  PDF
                </button>
                <button type="button" className="btn btn-sm btn-primary" onClick={() => save("docx")} disabled={saving}>
                  <FileDown size={15} aria-hidden="true" />
                  {saving ? t.saving : t.save}
                </button>
              </>
            )}
          </div>
        </div>
        {saved &&
          ("file" in saved ? (
            <p role="status">
              {t.saved(saved.file)} <span className="sheet-meta">{t.inWord}</span>
            </p>
          ) : (
            <p className="callout callout-err" role="alert">
              {explainOutputError(saved.error, locale)}
            </p>
          ))}
      </header>
      {untested > 0 && <p className="sheet-meta cw-note">{t.untested(untested)}</p>}
      <PaperPage locale={shown} least={LEAST}>
        <ChapterBody
          report={report}
          parts={parts.map((p) => ({ ...p, edit: t.edit(p.id === BEFORE ? t.before : nameOf(p.id)) }))}
          current={part}
          title={{ edit: t.edit(t.setup), onEdit: () => open("setup") }}
          onEdit={open}
        />
      </PaperPage>
    </section>
  );
};
