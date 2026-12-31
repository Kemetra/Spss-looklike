import React from "react";
import { Mixed } from "../components/Mixed";
import { useI18n } from "../i18n";
import { dataAnalysisText } from "../i18n/dataAnalysis";
import { isPair, type Choices, type readChoices } from "./analysisChoices";

type Form = NonNullable<ReturnType<typeof readChoices>["structure"]>;

/** Pairs of axes that stand side by side, such as two mediators: what stays unexplained in the two may go together. */
export const RestPairs: React.FC<{ form: Form; change: (rests: Choices["rests"]) => void; nameOf: (i: number) => string }> = ({ form, change, nameOf }) => {
  const { locale } = useI18n();
  const s = dataAnalysisText[locale].structure;
  if (form.beside.length === 0) return null;
  return (
    <details className="da-preview" open={form.rests.length > 0 || undefined}>
      <summary>{s.rests}</summary>
      <p className="sheet-meta">{s.restsHint}</p>
      {form.beside.map(([a, b]) => {
        const chosen = form.rests.some((p) => isPair(p, a, b));
        return (
          <label key={`${a}-${b}`} className="da-check">
            <input type="checkbox" checked={chosen} onChange={() => change(chosen ? form.rests.filter((p) => !isPair(p, a, b)) : [...form.rests, [a, b]])} />
            <Mixed>{`${nameOf(a)} ↔ ${nameOf(b)}`}</Mixed>
          </label>
        );
      })}
    </details>
  );
};
