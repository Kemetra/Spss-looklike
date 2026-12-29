import React, { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Mixed, NameOption } from "../components/Mixed";
import { useI18n } from "../i18n";
import { dataAnalysisText } from "../i18n/dataAnalysis";
import { MAX_MODERATIONS, leadsTo, type Choices, type readChoices } from "./analysisChoices";
import { productName } from "./plsModeratedReport";

type Form = NonNullable<ReturnType<typeof readChoices>["structure"]>;

/** Axes that may change the strength of an arrow (PLS-SEM). */
export const Moderators: React.FC<{ form: Form; change: (patch: Partial<Choices>) => void; ends: number[]; nameOf: (i: number) => string }> = ({ form, change, ends, nameOf }) => {
  const { locale } = useI18n();
  const s = dataAnalysisText[locale].structure;
  const choose = dataAnalysisText[locale].choose;
  const [arrow, setArrow] = useState("");
  const [by, setBy] = useState("");
  const { paths, moderations } = form;
  const [from, to] = paths.find((p) => p.join() === arrow) ?? [-1, -1];
  const known = (m: number) => moderations.some(([a, b, c]) => c === to && ((a === from && b === m) || (a === m && b === from)));
  // Its own arrow to the result belongs to the test, so it must not make a circle.
  const able = from < 0 ? [] : ends.filter((m) => m !== from && m !== to && !known(m) && !leadsTo(paths, to, m));
  const chosen = able.find((m) => String(m) === by);
  if (ends.length < 3 || paths.length === 0) return null;
  const arrowName = ([a, b]: number[]) => `${nameOf(a)} ${locale === "ar" ? "\u200f←\u200f" : "\u200e→\u200e"} ${nameOf(b)}`;
  return (
    <details className="da-preview" open={moderations.length > 0 || undefined}>
      <summary>{s.moderators}</summary>
      <p className="sheet-meta">{s.moderatorsHint}</p>
      {moderations.map((m) => {
        const text = productName(m.map(nameOf), locale);
        return (
          <div key={m.join()} className="row-wrap">
            <Mixed>{text}</Mixed>
            <button type="button" className="btn btn-sm" aria-label={s.remove(text)} title={s.remove(text)} onClick={() => change({ moderations: moderations.filter((x) => x !== m) })}>
              <Trash2 size={14} aria-hidden="true" />
            </button>
          </div>
        );
      })}
      <div className="row-wrap">
        <select className="input" aria-label={s.moderatedArrow} value={from < 0 ? "" : arrow} onChange={(e) => (setArrow(e.target.value), setBy(""))}>
          <option value="">{s.moderatedArrow}</option>
          {paths.map((p) => (
            <NameOption key={p.join()} value={p.join()}>{arrowName(p)}</NameOption>
          ))}
        </select>
        <select className="input" aria-label={s.moderatorAxis} value={chosen === undefined ? "" : by} disabled={able.length === 0} onChange={(e) => setBy(e.target.value)}>
          <option value="">{able.length === 0 ? choose : s.moderatorAxis}</option>
          {able.map((m) => (
            <NameOption key={m} value={String(m)}>{nameOf(m)}</NameOption>
          ))}
        </select>
        <button
          type="button"
          className="btn btn-sm"
          disabled={chosen === undefined || moderations.length >= MAX_MODERATIONS}
          onClick={() => {
            if (chosen === undefined) return;
            const own = paths.some(([a, b]) => a === chosen && b === to);
            change({ moderations: [...moderations, [from, chosen, to]], paths: own ? paths : [...paths, [chosen, to]] });
            setArrow("");
            setBy("");
          }}
        >
          <Plus size={14} aria-hidden="true" />
          {s.moderatorAdd}
        </button>
      </div>
    </details>
  );
};
