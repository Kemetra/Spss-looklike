import { useI18n } from "../i18n";
import { chapterText, documentText } from "../i18n/chapter";
import { useLook, type Look } from "../look";
import { useBeside } from "../components/OldNumbers";
import type { Chapter } from "./chapter";
import type { Beside } from "./chapterPlan";
import { buildChapter } from "./chapterReport";
import type { OutputItem } from "./outputs";
import { studyWithoutRare } from "./resultsForAi";
import { saveReports } from "./saveReports";
import { useThesisSave } from "./thesisFiles";
import { chapterIn, itemsIn, sayIn, type ThesisWords } from "./thesisWords";

/** The same chapter for the optional assistant: without the answers that only one person gave. */
export function chapterForAi(chapter: Chapter, items: OutputItem[], words: ThesisWords, look: Look, locale: "ar" | "en", { standing, stale }: Pick<Beside, "standing" | "stale">) {
  const study = studyWithoutRare(chapterIn(chapter, items, words, locale), itemsIn(items, words, locale), locale);
  return buildChapter(study.chapter!, study.items, look, locale, { standing, stale, called: sayIn(words, locale) });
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
