import React from "react";
import { useI18n } from "../i18n";
import { waysText } from "../i18n/ways";
import type { AnalysisItem } from "../views/outputs";
import { waysOf } from "../views/ways";
import { InOrder } from "./Mixed";

/** Said beside a result that was calculated in more than one way on the same data, with the way to the numbers before. */
export const WaysNote: React.FC<{ item: AnalysisItem | null; onShow: () => void }> = ({ item, onShow }) => {
  const { locale } = useI18n();
  const t = waysText[locale];
  const { count, named } = item ? waysOf(item, locale) : { count: 1, named: [] };
  if (count < 2) return null;
  return (
    <div className="callout callout-warn row-wrap ways-note" role="note">
      <span>
        <InOrder>{t.said(count, named)}</InOrder>
      </span>
      <button type="button" className="btn btn-sm" onClick={onShow}>
        {t.show}
      </button>
    </div>
  );
};
