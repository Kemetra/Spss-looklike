import React from "react";
import { useI18n } from "../i18n";
import { aiText } from "../i18n/ai";
import { quotedNames } from "../i18n/thesisWording";
import type { Open, OwnersFound } from "../views/numbersInAiText";
import { plain } from "../views/thesisNumbers";
import { Mixed } from "./Mixed";
import "../styles/data-analysis.css";

/** The number itself: "0.476" of "B = 0.476", "35.2" of "35.2%". */
const numberOf = (text: string) => plain(text).replace(/(?<=\d),(?=\d)/g, ".").match(/\d*\.?\d+/g)?.at(-1) ?? "";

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
  const known = new Set(marked.map(numberOf));
  const all: Open[] = [...(retold ? found.wrong.map((w) => ({ said: w.said, owner: [] })) : []), ...found.open];
  const open = all.filter(({ said }, i) => !said.split(/, (?=\D)/).every((one) => known.has(numberOf(one))) && all.findIndex((o) => o.said === said) === i);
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
          <Mixed>{t.openOwner(open.map(({ said, owner }) => (owner.length > 0 ? t.ownerOf(`\u2066${said}\u2069`, quotedNames(owner, locale)) : `\u2066${said}\u2069`)).join(locale === "ar" ? "، " : ", "))}</Mixed>
        </p>
      )}
    </>
  );
};
