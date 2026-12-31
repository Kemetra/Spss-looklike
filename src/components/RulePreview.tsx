import React, { useEffect, useState } from "react";
import { api } from "../api/client";
import { useI18n } from "../i18n";
import { questionnaireText } from "../i18n/questionnaire";
import type { Axis, DatasetSummary, Preparation } from "../types/dataAnalysis";
import { answerRules, neededAnswers } from "../views/questionnaire";

const WAIT = 400;

/** How many people each rule for an axis leaves without a score. It only counts: nothing is saved or changed. */
export const RulePreview: React.FC<{ data: DatasetSummary; axis: Axis; next: (axis: Axis) => Preparation }> = ({ data, axis, next }) => {
  const { locale } = useI18n();
  const t = questionnaireText[locale].axis;
  const [found, setFound] = useState<{ asked: string; lost: [needed: number, people: number][] } | null>(null);
  const rules = [...new Map(answerRules(axis.items.length, axis.minAnswered).map((share) => [neededAnswers(share, axis.items.length), share]))];
  const asked = JSON.stringify([data.token, axis.key, axis.items, rules]);
  useEffect(() => {
    let left = false;
    const timer = setTimeout(async () => {
      try {
        const lost = await Promise.all(
          rules.map(async ([needed, minAnswered]): Promise<[number, number]> => {
            const tried = await api.tryPreparation(data.token, next({ ...axis, minAnswered }));
            const origin = tried.columns.find((c) => c.key === axis.key)?.origin;
            return [needed, origin?.type === "score" ? origin.unscored : 0];
          }),
        );
        if (!left) setFound({ asked, lost });
      } catch {
        // Without the counts the form works as before, and saving says what is wrong.
        if (!left) setFound(null);
      }
    }, WAIT);
    return () => {
      left = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `asked` holds all that the counts depend on.
  }, [asked]);
  if (found?.asked !== asked) return null;
  return (
    <span className="sheet-meta" role="status">
      {found.lost.every(([, people]) => people === 0) ? t.nobodyLost : `${t.lostBy}: ${found.lost.map(([needed, people]) => t.lostWith(needed, axis.items.length, people)).join(locale === "ar" ? "؛ " : "; ")}.`}
    </span>
  );
};
