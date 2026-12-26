import React from "react";
import { useI18n } from "../i18n";
import { fileNowText } from "../i18n/fileNow";
import type { Preparation } from "../types/dataAnalysis";
import { useDataToday } from "../views/filesNow";

/** Says before a change of the data is saved which saved results it reaches. Nothing is calculated by itself. */
export const Reaches: React.FC<{ next: Preparation }> = ({ next }) => {
  const { locale } = useI18n();
  const t = fileNowText[locale].touched;
  const { wouldTouch, hypothesesOf, results = 0 } = useDataToday();
  if (!wouldTouch || results === 0) return null;
  const reached = wouldTouch(next);
  const hypotheses = hypothesesOf?.(reached) ?? [];
  return (
    <span className="sheet-meta" role="status">
      {reached.length === 0 ? t.none : t.would(reached.length, results)} {hypotheses.length > 0 && t.hypotheses(hypotheses.join(locale === "ar" ? "، " : ", "))}
    </span>
  );
};
