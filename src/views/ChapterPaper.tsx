import React, { useDeferredValue, useMemo } from "react";
import { ChapterBody } from "../components/ChapterBody";
import { PaperHead } from "../components/PaperHead";
import { LEAST_PAGE, PaperPage } from "../components/PaperPage";
import { useFocus } from "../components/WorkPanes";
import { useI18n } from "../i18n";
import { chapterText, documentText } from "../i18n/chapter";
import { useLook } from "../look";
import type { Chapter } from "./chapter";
import { BEFORE, placesOf } from "./chapterEntries";
import { chapterReport, type useChapterFile } from "./chapterFile";
import type { OutputItem } from "./outputs";
import { blocksOnPaper } from "./paper";
import { itemsIn } from "./thesisWords";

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
  const { locale } = useI18n();
  const t = chapterText[locale];
  const look = useLook();
  const { unfold } = useFocus();
  // The page may follow a little later, so that typing never waits for it.
  const [own, results] = [useDeferredValue(chapter), useDeferredValue(items)];
  const { shown, words } = files;
  const said = useMemo(() => itemsIn(results, words, shown), [results, words, shown]);
  const { report, parts } = useMemo(() => {
    const made = chapterReport(own, results, words, look, shown, said);
    const blocks = made.blocks ?? [];
    return {
      report: blocksOnPaper(made, shown),
      parts: placesOf(blocks, own.hypotheses.map((h) => h.id), documentText(shown, own.feminine)),
    };
  }, [own, results, words, look, shown, said]);
  const open = (id: string) => {
    unfold();
    onPart(id);
  };
  const untested = chapter.hypotheses.filter((h) => !h.results.some((l) => items.some((i) => i.id === l.itemId))).length;
  return (
    <section className="cw-paper" aria-label={t.asSaved}>
      <PaperHead
        says={t.asSaved}
        only={t.only}
        files={[{ name: "PDF", save: () => void save("pdf") }, { name: t.save, save: () => void save("docx") }]}
        saving={saving && t.saving}
        saved={saved}
        savedText={t.saved}
        hint={t.inWord}
      />
      {untested > 0 && <p className="sheet-meta cw-note">{t.untested(untested)}</p>}
      <PaperPage locale={shown} least={LEAST_PAGE}>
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
