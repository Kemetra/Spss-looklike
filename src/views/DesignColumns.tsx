import React from "react";
import { Plus, X } from "lucide-react";
import { Mixed } from "../components/Mixed";
import { useI18n } from "../i18n";
import { planningText } from "../i18n/planning";
import { MAX_DESIGNS, askedIn, type Study, type StudyDesign } from "./planning";
import { newId } from "./scales";

type NumberField = "people" | "places" | "each" | "alike" | "leave" | "missing" | "alpha";

/** The designs as columns of one table, so that what differs between them stands on one line. */
export const DesignColumns: React.FC<{ study: Study; designs: StudyDesign[]; onChange: (patch: Partial<Study>) => void }> = ({ study, designs, onChange }) => {
  const { locale } = useI18n();
  const t = planningText[locale].rehearsal.designs;
  const set = (id: string, patch: Partial<StudyDesign>) => onChange({ designs: designs.map((d) => (d.id === id ? { ...d, ...patch } : d)) });
  // Without the last design only a number of people is left, as before the comparison.
  const remove = (design: StudyDesign) => {
    const designsLeft = designs.filter((d) => d !== design);
    onChange(designsLeft.length > 0 ? { designs: designsLeft } : { designs: undefined, seed: undefined, people: String(askedIn(design) ?? study.people) });
  };
  const number = (d: StudyDesign, i: number, field: NumberField, label: string) => (
    <input className="input pl-number" inputMode="decimal" dir="ltr" aria-label={`${t.name(i)}: ${label}`} placeholder={field === "alpha" ? t.asWritten : undefined} value={d[field]} onChange={(e) => set(d.id, { [field]: e.target.value })} />
  );
  const row = (key: string, label: string, cell: (d: StudyDesign, i: number) => React.ReactNode) => (
    <tr key={key}>
      <th scope="row">
        <Mixed>{label}</Mixed>
      </th>
      {designs.map((d, i) => (
        <td key={d.id}>{cell(d, i)}</td>
      ))}
    </tr>
  );
  const inPlaces = designs.some((d) => d.inPlaces);

  return (
    <>
      <div>
        <h2 className="sheet-title">{t.title}</h2>
        <p className="sheet-meta">{t.hint}</p>
      </div>
      <div className="table-scroll pl-designs-frame">
        <table className="data-table pl-designs">
          <thead>
            <tr>
              <th scope="col">{t.setting}</th>
              {designs.map((d, i) => (
                <th key={d.id} scope="col">
                  <span className="pl-design-name">
                    {t.name(i)}
                    <button type="button" className="btn btn-sm pl-remove" aria-label={t.remove(t.name(i))} title={t.remove(t.name(i))} onClick={() => remove(d)}>
                      <X size={14} aria-hidden="true" />
                    </button>
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {row("reach", t.reach, (d, i) => (
              <select className="select" aria-label={`${t.name(i)}: ${t.reach}`} value={d.inPlaces ? "places" : "alone"} onChange={(e) => set(d.id, { inPlaces: e.target.value === "places" })}>
                <option value="alone">{t.alone}</option>
                <option value="places">{t.inPlaces}</option>
              </select>
            ))}
            {row("people", t.people, (d, i) =>
              !d.inPlaces ? (
                number(d, i, "people", t.people)
              ) : (
                <div className="pl-places">
                  <label className="sheet-meta">
                    {t.places}
                    {number(d, i, "places", t.places)}
                  </label>
                  <label className="sheet-meta">
                    {t.each}
                    {number(d, i, "each", t.each)}
                  </label>
                  {askedIn(d) !== null && <span className="sheet-meta">{t.total(askedIn(d)!)}</span>}
                </div>
              ),
            )}
            {inPlaces && row("alike", t.alike, (d, i) => d.inPlaces && number(d, i, "alike", t.alike))}
            {inPlaces &&
              study.groups.map((g) =>
                row(g.id, t.divides(g.name.trim() || "..."), (d, i) =>
                  d.inPlaces && (
                    <select
                      className="select"
                      aria-label={`${t.name(i)}: ${t.divides(g.name.trim() || "...")}`}
                      value={d.whole.includes(g.id) ? "whole" : "inside"}
                      onChange={(e) => set(d.id, { whole: e.target.value === "whole" ? [...d.whole, g.id] : d.whole.filter((id) => id !== g.id) })}
                    >
                      <option value="inside">{t.inside}</option>
                      <option value="whole">{t.whole}</option>
                    </select>
                  ),
                ),
              )}
            {row("leave", t.leave, (d, i) => number(d, i, "leave", t.leave))}
            {row("missing", t.missing, (d, i) => number(d, i, "missing", t.missing))}
            {row("alpha", t.alpha, (d, i) => number(d, i, "alpha", t.alpha))}
          </tbody>
        </table>
      </div>
      {inPlaces && <p className="sheet-meta">{t.alikeHint}</p>}
      {designs.length < MAX_DESIGNS && (
        <div>
          <button type="button" className="btn" onClick={() => onChange({ designs: [...designs, { ...designs[designs.length - 1], id: newId() }] })}>
            <Plus size={15} aria-hidden="true" />
            {t.add}
          </button>
        </div>
      )}
    </>
  );
};
