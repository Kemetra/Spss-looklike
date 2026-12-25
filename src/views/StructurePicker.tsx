import React from "react";
import { Plus, Trash2 } from "lucide-react";
import { ItemPairs } from "./ItemPairs";
import { StructureDiagram } from "../components/StructureDiagram";
import { useI18n } from "../i18n";
import { dataAnalysisText } from "../i18n/dataAnalysis";
import type { Construct } from "../types/dataAnalysis";
import { MAX_CONSTRUCTS, leadsTo, withoutConstruct, type Choices, type readChoices } from "./analysisChoices";

type Form = NonNullable<ReturnType<typeof readChoices>["structure"]>;

/** The constructs of a PLS-SEM or CB-SEM model, the items of each, and what leads to what. */
export const StructurePicker: React.FC<{
  form: Form;
  choices: Choices;
  change: (patch: Partial<Choices>) => void;
  /** Axes from the preparation, so nobody enters them twice. */
  axes: { name: string; items: string[] }[];
}> = ({ form, choices, change, axes }) => {
  const { locale } = useI18n();
  const t = dataAnalysisText[locale];
  const s = t.structure;
  const { constructs, paths } = choices;
  const nameOf = (i: number) => constructs[i].name.trim() || s.unnamed(i + 1);
  const edit = (i: number, patch: Partial<Construct>) => change({ constructs: constructs.map((c, j) => (j === i ? { ...c, ...patch } : c)) });
  const owner = (key: string) => constructs.findIndex((c) => c.items.includes(key));
  const missingAxes = axes.filter((a) => !constructs.some((c) => c.name.trim() === a.name) && a.items.every((k) => owner(k) < 0));

  return (
    <>
      <fieldset className="da-field stack">
        <legend className="field-label">{s.constructs}</legend>
        <p className="sheet-meta">{s.constructsHint}</p>
        {form.sem && <p className="sheet-meta">{s.itemsNeeded}</p>}
        {constructs.map((c, i) => {
          const items = form.constructs[i].items;
          return (
            <div key={i} className="da-construct">
              <div className="row-wrap">
                {/* Saved when the person leaves the box: every letter would otherwise be a new model. */}
                <input
                  key={c.name}
                  className="input"
                  aria-label={s.name(i + 1)}
                  placeholder={s.name(i + 1)}
                  defaultValue={c.name}
                  maxLength={60}
                  onBlur={(e) => e.target.value.trim() !== c.name && edit(i, { name: e.target.value.trim() })}
                  onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                />
                <button type="button" className="btn btn-sm" aria-label={s.remove(nameOf(i))} title={s.remove(nameOf(i))} onClick={() => change(withoutConstruct(choices, i))}>
                  <Trash2 size={14} aria-hidden="true" />
                </button>
              </div>
              <details className="da-preview" open={items.length === 0 || undefined}>
                <summary>
                  {s.items} ({t.selected(items.length)})
                </summary>
                <div className="da-columns">
                  {form.options
                    .filter((o) => owner(o.key) < 0 || owner(o.key) === i)
                    .map((o) => (
                      <label key={o.key} className="da-check">
                        <input
                          type="checkbox"
                          checked={items.includes(o.key)}
                          onChange={() => edit(i, { items: items.includes(o.key) ? items.filter((k) => k !== o.key) : [...items, o.key] })}
                        />
                        <span>
                          <bdi>{o.name}</bdi>
                          {o.description && <span className="sheet-meta"> {o.description}</span>}
                        </span>
                      </label>
                    ))}
                </div>
                {!form.sem && (
                  <label className="da-check">
                    <input type="checkbox" checked={c.formative} onChange={(e) => edit(i, { formative: e.target.checked })} />
                    <span>
                      {s.formative}
                      <span className="sheet-meta"> {s.formativeHint}</span>
                    </span>
                  </label>
                )}
              </details>
            </div>
          );
        })}
        <div className="row-wrap">
          <button
            type="button"
            className="btn btn-sm"
            disabled={constructs.length >= MAX_CONSTRUCTS}
            onClick={() => change({ constructs: [...constructs, { name: "", items: [], formative: false }] })}
          >
            <Plus size={14} aria-hidden="true" />
            {s.add}
          </button>
          {missingAxes.length > 0 && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() =>
                change({ constructs: [...constructs, ...missingAxes.map(({ name, items }) => ({ name, items, formative: false }))].slice(0, MAX_CONSTRUCTS) })
              }
            >
              {s.useAxes(missingAxes.length)}
            </button>
          )}
        </div>
      </fieldset>

      {constructs.length > 1 && (
        <fieldset className="da-field stack">
          <legend className="field-label">{s.arrows}</legend>
          <p className="sheet-meta">{form.sem ? s.arrowsOptional : s.arrowsHint}</p>
          {constructs.map((_, to) => (
            <div key={to} className="da-role" role="group" aria-label={s.leadsTo(nameOf(to))}>
              <span>{s.leadsTo(nameOf(to))}</span>
              {constructs.map((_, from) => {
                if (from === to) return null;
                const at = paths.findIndex(([a, b]) => a === from && b === to);
                // An arrow back to where a route started would make a circle.
                const circle = at < 0 && leadsTo(paths, to, from);
                return (
                  <label key={from} className="da-check" title={circle ? s.circle : undefined}>
                    <input
                      type="checkbox"
                      checked={at >= 0}
                      disabled={circle}
                      onChange={() => change({ paths: at >= 0 ? paths.filter((_, i) => i !== at) : [...paths, [from, to]] })}
                    />
                    <bdi>{nameOf(from)}</bdi>
                  </label>
                );
              })}
            </div>
          ))}
        </fieldset>
      )}

      {form.sem && <ItemPairs form={form} change={(errors) => change({ errors })} />}

      {(form.sem || constructs.length > 1) && constructs.length > 0 && form.unfinished && <p className="sheet-meta">{s.unfinished}</p>}
      {form.sameName && !form.unfinished && <p className="callout callout-warn">{s.sameName}</p>}
      {!form.sem && paths.length > 0 && form.alone.length > 0 && !form.unfinished && <p className="sheet-meta">{s.alone(form.alone.join(locale === "ar" ? "، " : ", "))}</p>}
      {paths.length > 0 && (
        <figure className="da-figure" aria-label={t.model.preview}>
          <StructureDiagram constructs={constructs.map((_, i) => ({ name: nameOf(i), note: "" }))} paths={paths.map(([from, to]) => ({ from, to, text: "", clear: true }))} label={t.model.preview} />
        </figure>
      )}
    </>
  );
};
