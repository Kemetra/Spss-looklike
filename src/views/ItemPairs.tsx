import React, { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Mixed } from "../components/Mixed";
import { useI18n } from "../i18n";
import { dataAnalysisText } from "../i18n/dataAnalysis";
import type { Choices, readChoices } from "./analysisChoices";

type Form = NonNullable<ReturnType<typeof readChoices>["structure"]>;

/** Pairs of items that may share something beside their axes: their errors are correlated. */
export const ItemPairs: React.FC<{ form: Form; change: (errors: Choices["errors"]) => void }> = ({ form, change }) => {
  const { locale } = useI18n();
  const s = dataAnalysisText[locale].structure;
  const choose = dataAnalysisText[locale].choose;
  const [picked, setPicked] = useState<[string, string]>(["", ""]);
  const items = form.constructs.flatMap((c) => (c.items.length > 1 ? c.items : [])).flatMap((k) => form.options.filter((o) => o.key === k));
  const nameOf = (key: string) => items.find((o) => o.key === key)?.name ?? "";
  const [a, b] = picked.map((k) => (items.some((o) => o.key === k) ? k : ""));
  const known = form.errors.some((p) => p.includes(a) && p.includes(b));
  if (items.length < 2) return null;
  return (
    <details className="da-preview" open={form.errors.length > 0 || undefined}>
      <summary>{s.pairs}</summary>
      <p className="sheet-meta">{s.pairsHint}</p>
      {form.errors.map((pair) => {
        const text = pair.map(nameOf).join(" ↔ ");
        return (
          <div key={pair.join()} className="row-wrap">
            <Mixed>{text}</Mixed>
            <button type="button" className="btn btn-sm" aria-label={s.remove(text)} title={s.remove(text)} onClick={() => change(form.errors.filter((p) => p !== pair))}>
              <Trash2 size={14} aria-hidden="true" />
            </button>
          </div>
        );
      })}
      <div className="row-wrap">
        {[a, b].map((value, i) => (
          <select key={i} className="input" aria-label={s.pairItem(i + 1)} value={value} onChange={(e) => setPicked(i === 0 ? [e.target.value, b] : [a, e.target.value])}>
            <option value="">{choose}</option>
            {items.map((o) => (
              <option key={o.key} value={o.key} disabled={o.key === (i === 0 ? b : a)}>
                {o.name}
              </option>
            ))}
          </select>
        ))}
        <button
          type="button"
          className="btn btn-sm"
          disabled={!a || !b || known}
          onClick={() => {
            change([...form.errors, [a, b]]);
            setPicked(["", ""]);
          }}
        >
          <Plus size={14} aria-hidden="true" />
          {s.pairAdd}
        </button>
      </div>
    </details>
  );
};
