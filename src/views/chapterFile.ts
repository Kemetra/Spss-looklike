import { useI18n } from "../i18n";
import { chapterText, documentText } from "../i18n/chapter";
import { useLook, type Look } from "../look";
import { useBeside } from "../components/OldNumbers";
import type { Chapter } from "./chapter";
import type { Beside } from "./chapterPlan";
import { buildChapter } from "./chapterReport";
import type { OutputItem } from "./outputs";
import { alikeTexts } from "./oneAnswer";
import { fromStudy } from "./resultsForAi";
import { saveReports } from "./saveReports";
import { useThesisSave } from "./thesisFiles";
import { chapterIn, itemsIn, sayIn, type ThesisWords } from "./thesisWords";

/** The text of the same chapter for the optional assistant: without the answers that only one person gave, and without a sentence that rests on the numbers of a person who stands alone. */
export function chapterForAi(chapter: Chapter, items: OutputItem[], words: ThesisWords, look: Look, locale: "ar" | "en", { standing, stale }: Pick<Beside, "standing" | "stale">) {
  return fromStudy(
    chapterIn(chapter, items, words, locale), itemsIn(items, words, locale), locale, words.names,
    (study) => {
      const report = buildChapter(study.chapter!, study.items, look, locale, { standing, stale, called: sayIn(words, locale) });
      return { ...report, tables: [], blocks: (report.blocks ?? []).filter((b) => b.type === "text") };
    },
    (report, other) => {
      const texts = alikeTexts(report.blocks.map((b) => b.text), other.blocks.map((b) => b.text));
      return { ...report, blocks: report.blocks.map((b, i) => ({ ...b, text: texts[i] })) };
    },
  );
}

/** The chapter in one language: the texts of the person are exchanged first, and the decisions stay. */
export const chapterReport = (chapter: Chapter, items: OutputItem[], words: ThesisWords, look: Look, locale: "ar" | "en", { standing, stale }: Pick<Beside, "standing" | "stale">, /** The results in this language, where they are known already. */ said = itemsIn(items, words, locale)) =>
  buildChapter(chapterIn(chapter, items, words, locale), said, look, locale, { standing, stale, called: sayIn(words, locale) });

/** Saving the results chapter, from whichever page shows it. */
export function useChapterFile(chapter: Chapter, items: OutputItem[]) {
  const { locale } = useI18n();
  const look = useLook();
  const beside = useBeside(items);
  const { save, ...rest } = useThesisSave();
  const { words } = rest.files;
  return {
    ...rest,
    save: (kind: "docx" | "pdf") =>
      save({
        title: chapterText[locale].save,
        name: (l) => sayIn(words, l)(chapter.title.trim()) || documentText(l, chapter.feminine).title,
        ext: kind,
        write: (dest, l, terms) => saveReports(dest, [chapterReport(chapter, items, words, look, l, beside)], look, 0, terms),
      }),
  };
}
