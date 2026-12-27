import React, { useState } from "react";
import { Check } from "lucide-react";
import { useI18n } from "../i18n";
import { looksText } from "../i18n/looks";
import { FONT_LETTERS, LOOK_STYLES, SIZES, changeLook, earlierSetups, isNumbered, useLook } from "../look";
import { fixed, formatP } from "../views/analysisReport";
import { Choice } from "./Choice";
import { LookFrame } from "./LookFrame";
import { Mixed } from "./Mixed";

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

/** The looks as small samples, how the numbers are written, and what the chosen look asks for. */
export const LookSettings: React.FC = () => {
  const { locale } = useI18n();
  const t = looksText[locale];
  const look = useLook();
  const [font, setFont] = useState<string | null>(null);
  const [setups] = useState(earlierSetups);
  const p = formatP(0.032);
  return (
    <>
      <div className="look-choices" role="radiogroup" aria-label={t.title}>
        {LOOK_STYLES.map((style) => (
          <label key={style} className="look-choice">
            <span className="look-name">
              <input type="radio" name="look" checked={look.style === style} onChange={() => changeLook({ style })} />
              <strong>{t.styles[style][0]}</strong>
              {look.style === style && <Check className="look-tick" size={18} aria-hidden="true" />}
            </span>
            <span className="sheet-meta">{t.styles[style][1]}</span>
            <span className="look-sample on-paper" aria-hidden="true">
              <LookFrame as={style}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>{t.sampleGroup}</th>
                      <th>{t.sampleMean}</th>
                      <th>{t.sampleP}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {t.sampleRows.map((name, i) => (
                      <tr key={name}>
                        <td>{name}</td>
                        <td className="tabular">{fixed([3.4182, 3.8713][i], look.digits)}</td>
                        <td className="tabular">{i === 0 ? <bdi dir="ltr">{`${p}${look.stars ? "*" : ""}`}</bdi> : ""}</td>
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
                {t.font}
                <input
                  className="input"
                  list="look-fonts"
                  dir="ltr"
                  maxLength={FONT_LETTERS}
                  value={font ?? look.font}
                  onChange={(e) => {
                    setFont(e.target.value);
                    if (e.target.value.trim()) changeLook({ font: e.target.value });
                  }}
                  onBlur={() => setFont(null)}
                />
                <datalist id="look-fonts">
                  {FONTS.map((f) => (
                    <option key={f} value={f} />
                  ))}
                </datalist>
              </label>
              <NumberField label={t.textSize} value={look.textSize} {...SIZES} onChange={(textSize) => changeLook({ textSize })} />
              <NumberField label={t.tableSize} value={look.tableSize} {...SIZES} onChange={(tableSize) => changeLook({ tableSize })} />
            </>
          )}
          <NumberField label={t.firstTable} value={look.firstTable} min={1} max={999} onChange={(firstTable) => changeLook({ firstTable })} />
        </div>
      )}
      {look.style === "thesis" && <p className="sheet-meta">{t.thesisHint}</p>}
      {look.style === "thesis" && setups.length > 0 && (
        <p className="row-wrap" role="group" aria-label={t.setups}>
          {t.setups}
          {setups.map(({ name, ...setup }, i) => (
            <button key={i} type="button" className="btn btn-sm" title={`${setup.font} ${setup.textSize} / ${setup.tableSize}`} onClick={() => changeLook(setup)}>
              <Mixed>{name}</Mixed>
            </button>
          ))}
        </p>
      )}
      {look.style !== "app" && <p className="sheet-meta">{t.wide}</p>}
      <div className="choices">
        <Choice label={t.digits} hint={t.digitsHint} value={look.digits} options={[{ value: 3, label: "3.418" }, { value: 2, label: "3.42" }]} onChange={(digits) => changeLook({ digits })} />
        <Choice label={t.zero} hint={t.zeroHint} value={look.zero} options={[{ value: false, label: ".032" }, { value: true, label: "0.032" }]} onChange={(zero) => changeLook({ zero })} />
        <Choice label={t.stars} hint={t.starsHint} value={look.stars} options={[{ value: false, label: t.noStars }, { value: true, label: t.withStars }]} onChange={(stars) => changeLook({ stars })} />
      </div>
    </>
  );
};

/** The same settings in a fold, above the results that they change. */
export const LookPicker: React.FC<{ /** What else belongs to the files, such as their language. */ children?: React.ReactNode }> = ({ children }) => {
  const { locale } = useI18n();
  const t = looksText[locale];
  const look = useLook();
  /** The samples are drawn only while they can be seen. */
  const [open, setOpen] = useState(false);
  return (
    <details className="look-menu" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        {t.title}: <strong>{t.styles[look.style][0]}</strong>
      </summary>
      {open && (
        <fieldset className="look-picker" aria-label={t.title}>
          <LookSettings />
          <p className="sheet-meta">{t.hint}</p>
          {children}
        </fieldset>
      )}
    </details>
  );
};
