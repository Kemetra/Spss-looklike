import { alikeTexts } from "./oneAnswer";
import type { OutputItem } from "./outputs";
import type { Chapter } from "./chapter";
import { fromStudy } from "./resultsForAi";
import type { NamePair } from "./thesisWords";
import { vivaQuestions } from "./viva";

/** The questions of the examiner as the assistant reads them: without the answers that only one person gave, and without evidence that rests on the numbers of a person who stands alone. */
export const questionsForAi = (chapter: Chapter | null, items: OutputItem[], locale: "ar" | "en", names: NamePair[] = [], claims?: Parameters<typeof vivaQuestions>[3]) =>
  fromStudy(chapter, items, locale, names, (study) => vivaQuestions(study.items, study.chapter, locale, claims), (questions, others) =>
    questions.map((q) => {
      const other = others.find((o) => o.id === q.id);
      return {
        ...q,
        evidence: q.evidence.map((e) => ({ ...e, texts: alikeTexts(e.texts, other?.evidence.filter((x) => x.source?.id === e.source?.id).flatMap((x) => x.texts) ?? []).filter(Boolean) })).filter((e) => e.texts.length > 0),
        cover: alikeTexts(q.cover, other?.cover ?? []).filter(Boolean),
      };
    }),
  );
