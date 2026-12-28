import React from "react";
import { useI18n } from "../i18n";
import { fileNowText } from "../i18n/fileNow";
import type { Preparation } from "../types/dataAnalysis";
import { useDataToday } from "../views/filesNow";

/** Says before a change of the data is saved which saved results it reaches. Nothing is calculated by itself. */
export const Reaches: React.FC<{ next: Preparation }> = ({ next }) => {
  const { locale } = useI18n();
  const { touched: t, unsure: u } = fileNowText[locale];
  const { wouldTouch, wouldBeUnsure, hypothesesOf, results = 0 } = useDataToday();
  if (!wouldTouch || results === 0) return null;
  const reached = wouldTouch(next);
  const unsure = wouldBeUnsure?.(next) ?? [];
  const hypotheses = hypothesesOf?.(reached) ?? [];
  return (
    <span className="sheet-meta" role="status">
      {reached.length > 0 ? t.would(reached.length, results) : unsure.length === 0 && t.none} {hypotheses.length > 0 && t.hypotheses(hypotheses.join(locale === "ar" ? "، " : ", "))}
      {unsure.length > 0 && ` ${u.would(unsure.length)}`}
    </span>
  );
};
