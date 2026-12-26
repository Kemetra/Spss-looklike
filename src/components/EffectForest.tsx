import React from "react";
import { X } from "lucide-react";
import { Mixed } from "./Mixed";
import { useI18n } from "../i18n";
import { outputsText } from "../i18n/outputs";
import { effectForests } from "../views/effectForest";
import type { OutputItem } from "../views/outputs";
import { ReportFigures } from "./ReportFigures";

/** One picture of every effect size that was saved, with its interval. */
export const EffectForest: React.FC<{ items: OutputItem[]; onClose: () => void }> = ({ items, onClose }) => {
  const { locale } = useI18n();
  const t = outputsText[locale].effects;
  const { figures, without } = effectForests(items, locale);
  return (
    <section className="sheet stack" aria-label={t.title}>
      <div className="out-head">
        <h2 className="sheet-title">{t.title}</h2>
        <button type="button" className="btn btn-sm" onClick={onClose}>
          <X size={15} aria-hidden="true" />
          {t.close}
        </button>
      </div>
      {figures.length === 0 ? (
        <p>{t.none}</p>
      ) : (
        <>
          <p>{t.hint}</p>
          <ReportFigures figures={figures} />
          <p className="sheet-meta">{t.caution}</p>
        </>
      )}
      {without.length > 0 && (
        <div className="sheet-meta">
          {t.without}
          <ul>
            {without.map((name) => (
              <li key={name}>
                <Mixed>{name}</Mixed>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
};
