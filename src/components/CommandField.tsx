import React, { useId, useState } from "react";
import { Mixed } from "./Mixed";
import { useI18n } from "../i18n";
import { choiceNames, commandText, optionNames } from "../i18n/commands";
import type { CommandOption } from "../types/commands";
import type { DataColumn } from "../types/dataAnalysis";
import { isNumber, mayBeGroups, plainNumber, startAsGroups, type CommandHint, type FieldMode, type FieldValue } from "../views/commandForm";

const MODES: FieldMode[] = ["column", "columns", "column_name", "formula", "data", "choice", "yes_no", "number", "text", "code"];

const Check: React.FC<{ checked: boolean; onChange: (on: boolean) => void; children: React.ReactNode }> = ({ checked, onChange, children }) => (
  <label className="da-check">
    <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    <span>{children}</span>
  </label>
);

/** One option of a command, drawn by the way it is filled. */
export const CommandField: React.FC<{
  option: CommandOption;
  value: FieldValue;
  columns: DataColumn[];
  hint?: CommandHint;
  onChange: (value: FieldValue) => void;
}> = ({ option, value, columns, hint, onChange }) => {
  const { locale } = useI18n();
  const t = commandText[locale];
  const id = useId();
  const [choosingKind, setChoosingKind] = useState(false);
  const find = (name: string) => columns.find((c) => c.name === name);
  const set = (patch: Partial<FieldValue>) => onChange({ ...value, ...patch });
  const extra = option.name === "...";
  const own = optionNames[locale][option.name];
  const chosen = value.columns ?? [];
  const terms = value.terms ?? [];

  const columnSelect = (selected: string, empty: string, label: string | undefined, pick: (name: string) => void) => (
    <select id={label ? undefined : id} aria-label={label} className="select" value={selected} onChange={(e) => pick(e.target.value)}>
      <option value="">{empty}</option>
      {selected && !find(selected) && <option value={selected}>{selected}</option>}
      {columns.map((c) => (
        <option key={c.key} value={c.name}>
          {c.name}
        </option>
      ))}
    </select>
  );

  const columnList = (label: string, isOn: (name: string) => boolean, toggle: (c: DataColumn, on: boolean) => void) => (
    <div className="da-columns" role="group" aria-label={label}>
      {columns.map((c) => (
        <Check key={c.key} checked={isOn(c.name)} onChange={(on) => toggle(c, on)}>
          <Mixed>{c.name}</Mixed>
          {c.kind === "text" && <span className="sheet-meta"> ({t.textColumn})</span>}
        </Check>
      ))}
    </div>
  );

  const usualText = option.kind === "null" || option.kind === "none" ? t.usual : t.usualIs(`\u2066${option.usual}\u2069`);

  const control = () => {
    switch (value.mode) {
      case "data":
        return (
          <Check checked={Boolean(value.all)} onChange={(all) => set({ all })}>
            {t.allData}
          </Check>
        );
      case "column":
      case "column_name": {
        const column = find(chosen[0] ?? "");
        return (
          <>
            {columnSelect(chosen[0] ?? "", option.kind === "none" ? t.chooseColumn : t.usual, undefined, (name) =>
              set({ columns: name ? [name] : [], groups: startAsGroups(find(name), hint, option.name) }),
            )}
            {value.mode === "column" && mayBeGroups(column) && (
              <Check checked={Boolean(value.groups)} onChange={(groups) => set({ groups })}>
                {t.asGroups}
              </Check>
            )}
          </>
        );
      }
      case "columns":
        return columnList(own ?? option.name, (name) => chosen.includes(name), (c, on) =>
          // In the order of the file, whatever the order of the clicks.
          set({ columns: columns.map((x) => x.name).filter((n) => (n === c.name ? on : chosen.includes(n))) }),
        );
      case "formula":
        return (
          <>
            <div className="da-field">
              <span className="field-label">{t.outcome}</span>
              {columnSelect(value.outcome ?? "", t.noOutcome, t.outcome, (name) =>
                set({ outcome: name || undefined, outcomeGroups: find(name)?.kind === "text", terms: terms.filter((x) => x.column !== name) }),
              )}
            </div>
            {(find(value.outcome ?? "")?.kind === "text" || mayBeGroups(find(value.outcome ?? ""))) && (
              <Check checked={Boolean(value.outcomeGroups)} onChange={(outcomeGroups) => set({ outcomeGroups })}>
                {t.outcomeGroups}
              </Check>
            )}
            <div>
              <span className="field-label">{t.explains}</span>
              {columnList(t.explains, (name) => terms.some((x) => x.column === name), (c, on) =>
                set({
                  terms: on ? [...terms, { column: c.name, groups: startAsGroups(c, hint) }] : terms.filter((x) => x.column !== c.name),
                  outcome: on && value.outcome === c.name ? undefined : value.outcome,
                }),
              )}
            </div>
            {terms
              .filter((x) => mayBeGroups(find(x.column)))
              .map((x) => (
                <Check key={x.column} checked={x.groups} onChange={(groups) => set({ terms: terms.map((o) => (o === x ? { ...x, groups } : o)) })}>
                  <Mixed>{x.column}</Mixed>: {t.asGroups}
                </Check>
              ))}
            {terms.length > 1 && (
              <Check checked={Boolean(value.together)} onChange={(together) => set({ together })}>
                {t.together}
              </Check>
            )}
          </>
        );
      case "yes_no": {
        const usual = option.usual === "TRUE" ? t.yes : option.usual === "FALSE" ? t.no : null;
        return (
          <select id={id} className="select" value={value.text ?? ""} onChange={(e) => set({ text: e.target.value })}>
            <option value="">{usual ? t.usualIs(usual) : t.usual}</option>
            {option.usual !== "TRUE" && <option value="TRUE">{t.yes}</option>}
            {option.usual !== "FALSE" && <option value="FALSE">{t.no}</option>}
          </select>
        );
      }
      case "choice": {
        const usual = option.kind === "choice" ? option.choices[0] : option.kind === "text" || option.kind === "code" ? option.usual : "";
        const name = (c: string) => choiceNames[locale][c] ?? c;
        return (
          <select id={id} className="select" value={value.text ?? ""} onChange={(e) => set({ text: e.target.value })}>
            <option value="">{usual ? t.usualIs(name(usual)) : t.usual}</option>
            {option.choices.filter((c) => c !== usual).map((c) => (
              <option key={c} value={c}>
                {name(c)}
              </option>
            ))}
          </select>
        );
      }
      case "number": {
        const bad = Boolean(value.text?.trim()) && !isNumber(value.text!);
        return (
          <>
            <input
              id={id}
              className="input"
              dir="ltr"
              inputMode="decimal"
              autoComplete="off"
              placeholder={option.kind === "number" ? option.usual.replace(/L$/, "") : undefined}
              aria-invalid={bad}
              aria-describedby={bad ? `${id}-bad` : undefined}
              value={value.text ?? ""}
              onChange={(e) => set({ text: plainNumber(e.target.value) })}
            />
            {bad && (
              <span id={`${id}-bad`} className="cs-bad">
                {t.notNumber}
              </span>
            )}
          </>
        );
      }
      case "text":
        return (
          <textarea
            id={id}
            className="textarea cs-text"
            dir="auto"
            rows={1}
            spellCheck={false}
            placeholder={option.kind === "text" ? option.usual : undefined}
            value={value.text ?? ""}
            onChange={(e) => set({ text: e.target.value })}
          />
        );
      case "code":
        return (
          <textarea
            id={id}
            className="textarea cs-text mono"
            dir="ltr"
            rows={1}
            spellCheck={false}
            aria-describedby={extra ? `${id}-extra` : undefined}
            placeholder={option.kind === "code" ? option.usual : undefined}
            value={value.text ?? ""}
            onChange={(e) => set({ text: e.target.value })}
          />
        );
    }
  };

  const single = !["data", "columns", "formula"].includes(value.mode);
  const title = (
    <>
      {extra ? t.extra : (own ?? <bdi dir="ltr">{option.name}</bdi>)}
      {own && !extra && " "}
      {own && !extra && (
        <bdi dir="ltr" className="cs-name">
          {option.name}
        </bdi>
      )}
    </>
  );
  const modes = extra ? MODES.filter((m) => m === "columns" || m === "code") : MODES.filter((m) => m !== "choice" || option.choices.length > 0);

  return (
    <div className="cs-field" data-option={option.name}>
      <div className="cs-head">
        {single ? (
          <label className="cs-title" htmlFor={id}>
            {title}
          </label>
        ) : (
          <span className="cs-title">{title}</span>
        )}
        {choosingKind ? (
          <select
            className="select cs-kind"
            aria-label={t.changeKind(option.name)}
            autoFocus
            value={value.mode}
            onBlur={() => setChoosingKind(false)}
            onChange={(e) => {
              const mode = e.target.value as FieldMode;
              onChange(mode === "data" ? { mode, all: true } : { mode });
              setChoosingKind(false);
            }}
          >
            {modes.map((m) => (
              <option key={m} value={m}>
                {t.modes[m]}
              </option>
            ))}
          </select>
        ) : (
          <button type="button" className="link cs-kind-link" aria-label={t.changeKind(option.name)} onClick={() => setChoosingKind(true)}>
            {t.kind}: {t.modes[value.mode]}
          </button>
        )}
      </div>
      {value.mode === "code" && !extra && option.kind !== "none" && option.kind !== "null" && <span className="sheet-meta">{usualText}</span>}
      {control()}
      {extra && (
        <span id={`${id}-extra`} className="sheet-meta">
          {t.extraHint}
        </span>
      )}
      {option.about && (
        <p className="cs-about" dir="ltr" lang="en">
          {option.about}
        </p>
      )}
    </div>
  );
};
