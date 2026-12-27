import React from "react";
import { useI18n } from "../i18n";
import { aiText } from "../i18n/ai";
import type { OwnersFound } from "../views/numbersInAiText";
import { plain } from "../views/thesisNumbers";
import { Mixed } from "./Mixed";
import "../styles/data-analysis.css";

/** Says which numbers of a text by the assistant belong to something else than the text says, and which could not be checked. */
export const NumberOwners: React.FC<{
  found: OwnersFound;
  /** Numbers that are marked already, because no result has them. */
  marked?: string[];
  /** The text speaks of what someone else wrote, so a wrong number in it may be told of and not claimed. */
  retold?: boolean;
}> = ({ found, marked = [], retold = false }) => {
  const { locale } = useI18n();
  const t = aiText[locale];
  const known = marked.map(plain);
  const open = [...(retold ? found.wrong.map((w) => w.said) : []), ...found.open].filter((said) => !known.some((n) => said.endsWith(n)));
  return (
    <>
      {!retold && found.wrong.length > 0 && (
        <div className="callout callout-warn ai-owners" role="alert">
          <p>
            <strong>{t.wrongOwner}</strong>
          </p>
          {found.wrong.map((w, i) => (
            <p key={i}>
              <Mixed>{w.reason}</Mixed>
            </p>
          ))}
        </div>
      )}
      {open.length > 0 && (
        <p className="sheet-meta">
          <Mixed>{t.openOwner([...new Set(open)].map((said) => `\u2066${said}\u2069`).join(locale === "ar" ? "، " : ", "))}</Mixed>
        </p>
      )}
    </>
  );
};
