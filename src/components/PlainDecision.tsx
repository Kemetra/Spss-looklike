import React, { useMemo } from "react";
import { useI18n } from "../i18n";
import { plainDecisionText } from "../i18n/plainDecision";
import type { Decision, Linked } from "../views/chapter";
import { plainDecision } from "../views/plainDecision";
import { Disclosure } from "./Disclosure";
import { Mixed } from "./Mixed";

/** What the decision on a hypothesis means, in everyday words, and what its symbols say. It stands on the screen only and is no text of the chapter. */
export const PlainDecision: React.FC<{ decision: Decision; linked: Linked[] }> = ({ decision, linked }) => {
  const { locale } = useI18n();
  const t = plainDecisionText[locale];
  const { say, symbols } = useMemo(() => plainDecision(decision, linked, locale), [decision, linked, locale]);
  if (say.length === 0) return null;
  return (
    <section className="plain-decision" aria-label={t.title}>
      <h3>{t.title}</h3>
      {say.map((text) => (
        <p key={text}>
          <Mixed>{text}</Mixed>
        </p>
      ))}
      {symbols.length > 0 && (
        <Disclosure title={t.symbols}>
          <dl>
            {symbols.map((symbol) => (
              <div key={symbol}>
                <dt dir="ltr">{symbol}</dt>
                <dd>
                  <Mixed>{t.of[symbol]}</Mixed>
                </dd>
              </div>
            ))}
          </dl>
        </Disclosure>
      )}
    </section>
  );
};
