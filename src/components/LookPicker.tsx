import React, { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { useI18n } from "../i18n";
import { looksText } from "../i18n/looks";
import { FONT_LETTERS, LOOK_STYLES, MAX_SETUPS, NAME_LETTERS, SIZES, addSetup, changeSetup, isNumbered, removeSetup, setLook, useSavedLook } from "../look";
import { LookFrame } from "./LookFrame";

const FONTS = ["Simplified Arabic", "Traditional Arabic", "Sakkal Majalla", "Times New Roman", "Arial"];

/** A whole number that is kept as soon as it can be used; what cannot be used goes back when the person leaves the field. */
const NumberField: React.FC<{ label: string; value: number; min: number; max: number; onChange: (n: number) => void }> = ({ label, value, min, max, onChange }) => {
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <label className="look-field">
      {label}
      <input
        className="input look-number"
        type="number"
        dir="ltr"
        min={min}
        max={max}
        value={typed ?? value}
        onChange={(e) => {
          const n = Number(e.target.value);
          setTyped(e.target.value);
          if (Number.isInteger(n) && n >= min && n <= max) onChange(n);
        }}
        onBlur={() => setTyped(null)}
      />
    </label>
  );
};

/** The looks as small samples, and the settings of the one that is chosen. */
export const LookPicker: React.FC<{ /** What else belongs to the files, such as their language. */ children?: React.ReactNode }> = ({ children }) => {
  const { locale } = useI18n();
  const t = looksText[locale];
  const look = useSavedLook();
  const setup = look.setups[look.chosen];
  const [font, setFont] = useState<string | null>(null);
  /** The samples are drawn only while they can be seen. */
  const [open, setOpen] = useState(false);
  return (
    <details className="look-menu" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        {t.title}: <strong>{t.styles[look.style][0]}</strong>
      </summary>
      {open && (
        <fieldset className="look-picker" aria-label={t.title}>
          <div className="look-choices">
            {LOOK_STYLES.map((style) => (
              <label key={style} className="look-choice">
                <span className="look-name">
                  <input type="radio" name="look" checked={look.style === style} onChange={() => setLook({ style })} />
                  <strong>{t.styles[style][0]}</strong>
                </span>
                <span className="sheet-meta">{t.styles[style][1]}</span>
                <span className="look-sample" aria-hidden="true">
                  <LookFrame as={style}>
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>{t.sampleGroup}</th>
                          <th>{t.sampleMean}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {t.sampleRows.map((name, i) => (
                          <tr key={name}>
                            <td>{name}</td>
                            <td className="tabular">{["3.42", "3.87"][i]}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </LookFrame>
                </span>
              </label>
            ))}
          </div>
          {isNumbered(look) && (
            <div className="look-settings">
              {look.style === "thesis" && (
                <>
                  <label className="look-field">
                    {t.setup}
                    <select className="select" value={look.chosen} onChange={(e) => setLook({ chosen: Number(e.target.value) })}>
                      {look.setups.map((s, i) => (
                        <option key={i} value={i}>
                          {s.name.trim() || t.unnamed(i + 1)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="look-field">
                    {t.setupName}
                    <input
                      className="input"
                      maxLength={NAME_LETTERS}
                      placeholder={t.unnamed(look.chosen + 1)}
                      value={setup.name}
                      onChange={(e) => changeSetup({ name: e.target.value })}
                    />
                  </label>
                  <button type="button" className="btn btn-sm" onClick={addSetup} disabled={look.setups.length >= MAX_SETUPS}>
                    <Plus size={15} aria-hidden="true" />
                    {t.addSetup}
                  </button>
                  {look.setups.length > 1 && (
                    <button type="button" className="btn btn-sm" onClick={removeSetup}>
                      <Trash2 size={15} aria-hidden="true" />
                      {t.removeSetup}
                    </button>
                  )}
                  <span className="look-break" />
                  <label className="look-field">
                    {t.font}
                    <input
                      className="input"
                      list="look-fonts"
                      dir="ltr"
                      maxLength={FONT_LETTERS}
                      value={font ?? setup.font}
                      onChange={(e) => {
                        setFont(e.target.value);
                        if (e.target.value.trim()) changeSetup({ font: e.target.value });
                      }}
                      onBlur={() => setFont(null)}
                    />
                    <datalist id="look-fonts">
                      {FONTS.map((f) => (
                        <option key={f} value={f} />
                      ))}
                    </datalist>
                  </label>
                  <NumberField label={t.textSize} value={setup.textSize} {...SIZES} onChange={(textSize) => changeSetup({ textSize })} />
                  <NumberField label={t.tableSize} value={setup.tableSize} {...SIZES} onChange={(tableSize) => changeSetup({ tableSize })} />
                </>
              )}
              <NumberField label={t.firstTable} value={look.firstTable} min={1} max={999} onChange={(firstTable) => setLook({ firstTable })} />
            </div>
          )}
          <p className="sheet-meta">{t.hint}</p>
          {look.style === "thesis" && <p className="sheet-meta">{t.thesisHint}</p>}
          {look.style !== "app" && <p className="sheet-meta">{t.wide}</p>}
          {children}
        </fieldset>
      )}
    </details>
  );
};
