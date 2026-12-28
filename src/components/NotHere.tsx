import React from "react";
import { useI18n } from "../i18n";
import { dataAnalysisText } from "../i18n/dataAnalysis";
import { notHereText } from "../i18n/notHere";
import type { NotHere, Opened } from "../views/notHere";

/** Methods that somebody named and that are not in the plan: why, and what can be opened instead. Without `onOpen` it says where that is. */
export const NotHereList: React.FC<{ list: NotHere[]; onOpen?: (opened: Opened) => void }> = ({ list, onOpen }) => {
  const { locale } = useI18n();
  const t = notHereText[locale];
  if (list.length === 0) return null;
  return (
    <div className="callout callout-info" role="note" aria-label={t.title}>
      <ul className="not-here">
        {list.map(({ id, name, why, open }) => (
          <li key={id}>
            <p>
              <strong>{name}</strong>
            </p>
            <p>{why}</p>
            {open &&
              (onOpen ? (
                <button type="button" className="link" onClick={() => onOpen(open)}>
                  {t.open(dataAnalysisText[locale].kinds[open.kind][0])}
                </button>
              ) : (
                <p>{t.at(dataAnalysisText[locale].kinds[open.kind][0])}</p>
              ))}
          </li>
        ))}
      </ul>
    </div>
  );
};
