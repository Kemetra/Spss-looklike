import React from "react";
import { ColumnOptions } from "../components/ColumnOptions";
import { Mixed } from "../components/Mixed";
import { useI18n } from "../i18n";
import { dataAnalysisText } from "../i18n/dataAnalysis";
import { furtherText } from "../i18n/further";
import type { DataColumn } from "../types/dataAnalysis";
import { MAX_HIDDEN_GROUPS, besideName, madeFirst, timeOf, type Choices, type FurtherKind, type readChoices } from "./analysisChoices";

const SECOND_LIST = { growth: "reasons", missing_answers: "helpers", profiles: "compare" } as const satisfies Partial<Record<FurtherKind, string>>;

/** What the later analyses ask besides the result and the first list of columns. */
export const FurtherPicker: React.FC<{
  kind: FurtherKind;
  form: NonNullable<ReturnType<typeof readChoices>["further"]>;
  variables: string[];
  columns: DataColumn[];
  choices: Choices;
  change: (next: Partial<Choices>) => void;
}> = ({ kind, form, variables, columns, choices, change }) => {
  const { locale } = useI18n();
  const t = furtherText[locale];
  const common = dataAnalysisText[locale];
  const nameOf = (key: string) => columns.find((c) => c.key === key)?.name ?? key;
  const toggle = (key: string) => change({ others: form.others.includes(key) ? form.others.filter((k) => k !== key) : [...form.others, key] });

  return (
    <>
      {kind === "nested" && variables.length > 0 && (
        <div className="stack" style={{ gap: 4 }}>
          <label className="da-check">
            <input type="checkbox" checked={choices.split} aria-describedby="da-split" onChange={(e) => change({ split: e.target.checked })} />
            <span>{t.split}</span>
          </label>
          <span id="da-split" className="sheet-meta">{t.splitHint}</span>
          <label className="da-check">
            <input type="checkbox" checked={choices.byPlace} aria-describedby="da-by-place" onChange={(e) => change({ byPlace: e.target.checked })} />
            <span>{t.byPlace}</span>
          </label>
          <span id="da-by-place" className="sheet-meta">{t.byPlaceHint}</span>
        </div>
      )}

      {kind === "growth" && variables.length > 0 && (
        <fieldset className="da-question">
          <legend>{t.times}</legend>
          <p className="sheet-meta" id="da-times">{t.timesHint}</p>
          {variables.map((key, i) => (
            <label key={key} className="da-time">
              <Mixed>{nameOf(key)}</Mixed>
              <input
                className="input"
                dir="ltr"
                inputMode="decimal"
                aria-describedby="da-times"
                value={timeOf(choices.times, key, i)}
                onChange={(e) => change({ times: { ...choices.times, [key]: e.target.value } })}
              />
            </label>
          ))}
          {form.timesWrong && <p className="callout callout-warn">{t.timesWrong}</p>}
        </fieldset>
      )}

      {kind === "profiles" && (
        <div className="da-field">
          <label className="field-label" htmlFor="da-count">{t.count}</label>
          <select id="da-count" className="select" value={choices.count ?? ""} onChange={(e) => change({ count: e.target.value === "" ? null : Number(e.target.value) })}>
            <option value="">{t.auto}</option>
            {Array.from({ length: MAX_HIDDEN_GROUPS - 1 }, (_, i) => (
              <option key={i} value={i + 2}>{i + 2}</option>
            ))}
          </select>
          <p className="sheet-meta">{t.caution}</p>
        </div>
      )}

      {kind === "readers" && variables.length > 0 && (
        <fieldset className="da-question">
          <legend>{t.partner}</legend>
          <p className="sheet-meta">{t.partnerHint}</p>
          {variables.map((key, i) => (
            <label key={key} className="da-time">
              <Mixed>{nameOf(key)}</Mixed>
              <select className="select" value={form.partners[i]} onChange={(e) => change({ partners: { ...choices.partners, [key]: e.target.value } })}>
                <option value="">{t.pickPartner}</option>
                <ColumnOptions columns={form.options} />
              </select>
            </label>
          ))}
          {form.samePartner && <p className="callout callout-warn">{t.samePartner}</p>}
        </fieldset>
      )}

      {kind !== "nested" && kind !== "readers" && variables.length > 0 && (
        <fieldset className="da-field">
          <legend className="field-label">{t[SECOND_LIST[kind]]}</legend>
          {kind === "missing_answers" && <p className="sheet-meta">{t.helpersHint}</p>}
          <p className="sheet-meta">{common.selected(form.others.length)}</p>
          <div className="da-columns">
            {madeFirst(form.options).map((c) => (
              <label key={c.key} className="da-check">
                <input type="checkbox" checked={form.others.includes(c.key)} onChange={() => toggle(c.key)} />
                <span>
                  <Mixed>{c.name}</Mixed>
                  {" "}
                  <Mixed className="sheet-meta">{besideName(c)}</Mixed>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {form.tooMany && <p className="callout callout-warn">{kind === "readers" ? t.tooManyPairs : t.tooMany}</p>}
    </>
  );
};
