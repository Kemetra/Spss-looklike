import React from "react";
import { Mixed } from "../components/Mixed";
import { useI18n } from "../i18n";
import { theoriesText } from "../i18n/theories";
import type { Choices, readChoices } from "./analysisChoices";
import { describeTheory, hasTies, saysSomething, type TheoryChoice, type TheoryChoices } from "./theories";

type Form = NonNullable<ReturnType<typeof readChoices>["theories"]>;

/** The two theories in choices instead of formulas, each with the sentence it amounts to. */
export const TheoryPicker: React.FC<{ form: Form; choices: Choices; change: (patch: Partial<Choices>) => void }> = ({ form, choices, change }) => {
  const { locale } = useI18n();
  const t = theoriesText[locale];
  const factors = choices.theoryAbout === "factors";
  const { targets } = form;
  const nameOf = (id: string) => targets.find((x) => x.id === id)?.name ?? id;
  const update = (i: number, patch: Partial<TheoryChoice>) =>
    change({ theories: choices.theories.map((x, j) => (i === j ? { ...x, ...patch } : x)) as TheoryChoices["theories"] });
  const withValue = (entries: Record<string, number>, id: string, value: string) => {
    const rest = Object.fromEntries(Object.entries(entries).filter(([k]) => k !== id));
    return value === "" ? rest : { ...rest, [id]: Number(value) };
  };

  if (targets.length < (factors ? 1 : 2)) return null;
  return (
    <>
      <p className="callout callout-info">{t.before}</p>
      <div className="theory-pair">
        {form.both.map((theory, i) => {
          const choice = choices.theories[i];
          const said = saysSomething(theory);
          const named = { ...theory, claims: theory.claims.map((c) => ({ ...c, target: nameOf(c.target) })) };
          return (
            <fieldset key={i} className="da-question theory">
              <legend>{t.titles[i]}</legend>
              <input className="input" aria-label={`${t.titles[i]}: ${t.name}`} placeholder={t.name} maxLength={60} value={choice.name} onChange={(e) => update(i, { name: e.target.value })} />
              <table className="theory-table">
                <thead>
                  <tr>
                    <th />
                    {factors && <th>{t.signHead}</th>}
                    {(!factors || targets.length > 1) && <th>{factors ? t.strengthHead : t.placeHead}</th>}
                  </tr>
                </thead>
                <tbody>
                  {targets.map(({ id, name }) => {
                    const sign = choice.signs[id];
                    return (
                      <tr key={id}>
                        <th scope="row">
                          <Mixed>{name}</Mixed>
                        </th>
                        {factors && (
                          <td>
                            <select className="select" aria-label={`${t.titles[i]}: ${t.sign(name)}`} value={sign ?? ""} onChange={(e) => update(i, { signs: withValue(choice.signs, id, e.target.value) })}>
                              <option value="">{t.notSaid}</option>
                              {["1", "-1", "0"].map((s) => (
                                <option key={s} value={s}>
                                  {t.signs[s]}
                                </option>
                              ))}
                            </select>
                          </td>
                        )}
                        {(!factors || targets.length > 1) && (
                          <td>
                            <select
                              className="select"
                              aria-label={`${t.titles[i]}: ${t.place(name)}`}
                              disabled={factors && sign !== 1 && sign !== -1}
                              value={theory.claims.find((c) => c.target === id)?.place ?? ""}
                              onChange={(e) => update(i, { places: withValue(choice.places, id, e.target.value) })}
                            >
                              <option value="">{t.notSaid}</option>
                              {targets.map((_, p) => (
                                <option key={p} value={p + 1}>
                                  {p > 0 ? p + 1 : factors ? t.strongest : t.highest}
                                </option>
                              ))}
                            </select>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {hasTies(theory) && (
                <div className="row-wrap">
                  <span>{t.tied}</span>
                  {[true, false].map((v) => (
                    <label key={String(v)} className="da-check">
                      <input type="radio" name={`theory-tied-${i}`} checked={choice.tiedEqual === v} onChange={() => update(i, { tiedEqual: v })} />
                      <span>{v ? t.tiedEqual : t.tiedOpen}</span>
                    </label>
                  ))}
                </div>
              )}
              <p className="theory-says">{said ? <><strong>{t.says}</strong> {describeTheory(named, factors, locale)}</> : <span className="sheet-meta">{factors ? t.emptyFactors : t.empty}</span>}</p>
            </fieldset>
          );
        })}
      </div>
      {form.same && <p className="callout callout-warn">{t.same}</p>}
    </>
  );
};

/** What the theories are about, and the result that both explain. */
export const TheoryQuestion: React.FC<{ choices: Choices; change: (patch: Partial<Choices>) => void }> = ({ choices, change }) => {
  const { locale } = useI18n();
  const t = theoriesText[locale];
  return (
    <fieldset className="da-field">
      <legend className="field-label">{t.about}</legend>
      <div className="da-kinds">
        {(["groups", "factors"] as const).map((v) => (
          <label key={v} className="da-kind">
            <input type="radio" name="theory-about" checked={choices.theoryAbout === v} onChange={() => change({ theoryAbout: v })} />
            <span>
              <strong>{t[v]}</strong>
              <span className="sheet-meta">{t[`${v}Hint`]}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
};
