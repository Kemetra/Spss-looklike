import { useState } from "react";
import { useI18n } from "../i18n";
import { chapterText, documentText } from "../i18n/chapter";
import { useLook, type Look } from "../look";
import type { Chapter } from "./chapter";
import { buildChapter } from "./chapterReport";
import type { OutputItem } from "./outputs";
import { saveReports } from "./saveReports";
import { useThesisFiles } from "./thesisFiles";
import { chapterIn, itemsIn, sayIn, type ThesisWords } from "./thesisWords";

/** The chapter in one language: the texts of the person are exchanged first, and the decisions stay. */
export const chapterReport = (chapter: Chapter, items: OutputItem[], words: ThesisWords, look: Look, locale: "ar" | "en", /** The results in this language, where they are known already. */ said = itemsIn(items, words, locale)) =>
  buildChapter(chapterIn(chapter, items, words, locale), said, look, locale);

/** Saving the results chapter, from whichever page shows it. */
export function useChapterFile(chapter: Chapter, items: OutputItem[]) {
  const { locale } = useI18n();
  const look = useLook();
  const files = useThesisFiles();
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<{ file: string } | { error: unknown } | null>(null);
  const save = async (kind: "docx" | "pdf") => {
    setSaving(true);
    try {
      const file = await files.save({
        title: chapterText[locale].save,
        name: (l) => sayIn(files.words, l)(chapter.title.trim()) || documentText(l, chapter.feminine).title,
        ext: kind,
        write: (dest, l, terms) => saveReports(dest, [chapterReport(chapter, items, files.words, look, l)], look, 0, terms),
      });
      if (file) setSaved({ file });
    } catch (error) {
      setSaved({ error });
    } finally {
      setSaving(false);
    }
  };
  return { files, save, saving, saved, forget: () => setSaved(null) };
}
