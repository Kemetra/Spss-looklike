import React, { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Mixed, NameOption } from "../components/Mixed";
import { ItemPairs } from "./ItemPairs";
import { Moderators } from "./Moderators";
import { StructureDiagram } from "../components/StructureDiagram";
import { useI18n } from "../i18n";
import { dataAnalysisText } from "../i18n/dataAnalysis";
import type { Construct } from "../types/dataAnalysis";
import { MAX_CONSTRUCTS, besideName, leadsTo, withoutConstruct, type Choices, type readChoices } from "./analysisChoices";

/** An axis that can go into the model as it is. */
interface Ready {
  name: string;
  items: string[];
  range: [number, number] | null;
}
/** With more axes than this, what leads to each one is folded into a line. */
const MOST_OPEN = 5;

type Form = NonNullable<ReturnType<typeof readChoices>["structure"]>;

/** Two numbers that count only together. Saved when the person leaves a box. */
const RangeInputs: React.FC<{ name: string; range: Construct["range"]; onChange: (range: [number, number] | null) => void }> = ({ name, range, onChange }) => {
  const { locale } = useI18n();
  const s = dataAnalysisText[locale].structure;
  const [typed, setTyped] = useState(() => (range ?? ["", ""]).map(String));
  const [low, high] = typed.map((v) => (v.trim() === "" ? NaN : Number(v)));
  const empty = typed.every((v) => v.trim() === "");
  const good = low < high;
  const save = () => {
    const next: [number, number] | null = good ? [low, high] : null;
    if (JSON.stringify(next) !== JSON.stringify(range ?? null)) onChange(next);
  };
  return (
    <div className="stack">
      <span>{s.range}</span>
      <div className="row-wrap">
        {[s.low(name), s.high(name)].map((label, i) => (
          <input
            key={i}
            className="input da-number"
            type="number"
            step="any"
            aria-label={label}
            title={label}
            value={typed[i]}
            onChange={(e) => setTyped(typed.map((v, j) => (j === i ? e.target.value : v)))}
            onBlur={save}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          />
        ))}
      </div>
      <p className="sheet-meta">{empty || good ? s.rangeHint : s.rangeWrong}</p>
    </div>
  );
};

/** The items of one construct. The list opens by itself while it is empty, and stays open as items are picked. */
const ItemList: React.FC<{ empty: boolean; summary: string; children: React.ReactNode }> = ({ empty, summary, children }) => {
  const [open, setOpen] = useState(empty);
  return (
    <details className="da-preview" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>{summary}</summary>
      {children}
    </details>
  );
};

/** What leads to one axis. In a large model it is one line that says what is chosen, and opens. */
const Leading: React.FC<{ name: string; folded: boolean; chosen: string; children: React.ReactNode }> = ({ name, folded, chosen, children }) => {
  const group = (
    <div className="da-role" role="group" aria-label={name}>
      {!folded && <span>{name}</span>}
      {children}
    </div>
  );
  if (!folded) return group;
  return (
    <details className="da-leading">
      <summary>
        <span>{name}</span> <Mixed className="sheet-meta">{chosen}</Mixed>
      </summary>
      {group}
    </details>
  );
};

/** The constructs of a PLS-SEM or CB-SEM model, the items of each, and what leads to what. */
export const StructurePicker: React.FC<{
  form: Form;
  choices: Choices;
  change: (patch: Partial<Choices>) => void;
  /** Axes from the preparation, so nobody enters them twice. */
  axes: Ready[];
  /** Axes that the names of the columns point to. */
  found: Ready[];
}> = ({ form, choices, change, axes, found }) => {
  const { locale } = useI18n();
  const t = dataAnalysisText[locale];
  const s = t.structure;
  const { constructs, paths } = choices;
  const nameOf = (i: number) => constructs[i].name.trim() || s.unnamed(i + 1);
  const edit = (i: number, patch: Partial<Construct>) => change({ constructs: constructs.map((c, j) => (j === i ? { ...c, ...patch } : c)) });
  const owner = (key: string) => constructs.findIndex((c) => c.items.includes(key));
  const isNew = (a: Ready) => !constructs.some((c) => c.name.trim() === a.name) && a.items.every((k) => owner(k) < 0);
  const missingAxes = axes.filter(isNew);
  const prepared = new Set(axes.flatMap((a) => a.items));
  const suggested = found.filter((a) => isNew(a) && a.items.every((k) => !prepared.has(k) && form.options.some((o) => o.key === k)));
  const room = MAX_CONSTRUCTS - constructs.length;
  const put = (list: Ready[]) => change({ constructs: [...constructs, ...list.map(({ name, items, range }) => ({ name, items, range, formative: false }))].slice(0, MAX_CONSTRUCTS) });
  const comma = locale === "ar" ? "، " : ", ";
  // Arrows join the axes that stand in the model themselves.
  const ends = constructs.flatMap((_, i) => (form.inner.has(i) ? [] : [i]));
  const simple = constructs.flatMap((c, i) => (c.parts ? [] : [i]));
  const sources = (to: number) => paths.filter(([, b]) => b === to).map(([from]) => nameOf(from));

  return (
    <>
      <fieldset className="da-field stack">
        <legend className="field-label">{s.constructs}</legend>
        <p className="sheet-meta">{s.constructsHint}</p>
        {form.sem && <p className="sheet-meta">{form.bias ? s.biasItems : form.fair ? s.fairItems : s.itemsNeeded}</p>}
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
              {c.parts && !form.sem ? (
                <div className="da-role" role="group" aria-label={`${s.parts}: ${nameOf(i)}`}>
                  <span>{s.parts}</span>
                  <p className="sheet-meta">{s.partsHint}</p>
                  {simple
                    .filter((j) => !form.inner.has(j) || c.parts!.includes(j))
                    .map((j) => (
                      <label key={j} className="da-check">
                        <input
                          type="checkbox"
                          checked={c.parts!.includes(j)}
                          onChange={() => {
                            const parts = c.parts!.includes(j) ? c.parts!.filter((k) => k !== j) : [...c.parts!, j];
                            // The arrows of a part go: the axis around it has arrows of its own.
                            change({ constructs: constructs.map((x, k) => (k === i ? { ...x, parts } : x)), paths: paths.filter((p) => !p.some((k) => parts.includes(k))) });
                          }}
                        />
                        <Mixed>{nameOf(j)}</Mixed>
                      </label>
                    ))}
                  <label className="da-check">
                    <input type="checkbox" checked={c.formative} onChange={(e) => edit(i, { formative: e.target.checked })} />
                    <span>
                      {s.partsMake}
                      <span className="sheet-meta"> {s.partsMakeHint}</span>
                    </span>
                  </label>
                </div>
              ) : (
              <ItemList empty={items.length === 0} summary={`${s.items} (${t.selected(items.length)})`}>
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
                          <Mixed>{o.name}</Mixed>
                          {" "}
                          <Mixed className="sheet-meta">{besideName(o)}</Mixed>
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
                {!form.sem && <RangeInputs key={String(c.range)} name={nameOf(i)} range={c.range} onChange={(range) => edit(i, { range })} />}
              </ItemList>
              )}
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
          {!form.sem && simple.filter((i) => !form.inner.has(i)).length > 1 && (
            <button
              type="button"
              className="btn btn-sm"
              disabled={constructs.length >= MAX_CONSTRUCTS}
              onClick={() => change({ constructs: [...constructs, { name: "", items: [], formative: false, parts: [] }] })}
            >
              <Plus size={14} aria-hidden="true" />
              {s.addOfAxes}
            </button>
          )}
          {missingAxes.length > 0 && (
            <button type="button" className="btn btn-sm" onClick={() => put(missingAxes)}>
              {s.useAxes(missingAxes.length)}
            </button>
          )}
          {suggested.length > 0 && room > 0 && (
            <button type="button" className="btn btn-sm" aria-describedby="da-found-axes" onClick={() => put(suggested)}>
              {s.findAxes(Math.min(suggested.length, room))}
            </button>
          )}
        </div>
        {suggested.length > 0 && room > 0 && (
          <p id="da-found-axes" className="sheet-meta">
            {s.findAxesHint(suggested.slice(0, room).map((a) => a.name).join(comma))}
          </p>
        )}
      </fieldset>

      {!form.fair && !form.bias && ends.length > 1 && (
        <fieldset className="da-field stack">
          <legend className="field-label">{s.arrows}</legend>
          <p className="sheet-meta">{form.sem ? s.arrowsOptional : s.arrowsHint}</p>
          {ends.map((to) => (
            <Leading key={to} name={s.leadsTo(nameOf(to))} folded={constructs.length > MOST_OPEN} chosen={sources(to).join(comma) || s.noArrow}>
              {ends.map((from) => {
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
                    <Mixed>{nameOf(from)}</Mixed>
                  </label>
                );
              })}
            </Leading>
          ))}
        </fieldset>
      )}

      {!form.sem && <Moderators form={form} change={change} ends={ends} nameOf={nameOf} />}

      {form.sem && !form.bias && <ItemPairs form={form} change={(errors) => change({ errors })} />}

      {form.fair && (
        <div className="da-field stack">
          <label className="field-label" htmlFor="da-fair-group">
            {s.fairGroup}
          </label>
          <select id="da-fair-group" className="select" value={form.group} onChange={(e) => change({ modelGroup: e.target.value })}>
            <option value="">{t.choose}</option>
            {form.groups.map((c) => (
              <NameOption key={c.key} value={c.key}>{c.name}</NameOption>
            ))}
          </select>
          <p className="sheet-meta">{form.groups.length > 0 ? s.fairGroupHint : s.fairNoGroups}</p>
        </div>
      )}
      {form.fair && form.constructs.some((c) => c.items.length > 2) && (
        <details className="da-preview" open={form.released.length > 0 || undefined}>
          <summary>{s.released}</summary>
          <p className="sheet-meta">{s.releasedHint}</p>
          <div className="da-columns">
            {form.constructs.flatMap((c) => c.items).flatMap((k) => form.options.filter((o) => o.key === k)).map((o) => (
              <label key={o.key} className="da-check">
                <input
                  type="checkbox"
                  checked={form.released.includes(o.key)}
                  onChange={() => change({ released: form.released.includes(o.key) ? form.released.filter((k) => k !== o.key) : [...form.released, o.key] })}
                />
                <Mixed>{o.name}</Mixed>
              </label>
            ))}
          </div>
        </details>
      )}
      {form.fewEqual.length > 0 && !form.unfinished && <p className="callout callout-warn">{s.fewEqual(form.fewEqual.join(comma))}</p>}

      {form.single && form.groups.length > 0 && <p className="sheet-meta">{s.compareNot}</p>}
      {!form.sem && !form.single && paths.length > 0 && form.groups.length > 0 && (
        <div className="da-field stack">
          <label className="field-label" htmlFor="da-model-group">
            {s.compare}
          </label>
          <select id="da-model-group" className="select" value={form.group} onChange={(e) => change({ modelGroup: e.target.value })}>
            <option value="">{s.compareNone}</option>
            {form.groups.map((c) => (
              <NameOption key={c.key} value={c.key}>{c.name}</NameOption>
            ))}
          </select>
          <p className="sheet-meta">{s.compareHint}</p>
        </div>
      )}

      {(form.sem || constructs.length > 1) && constructs.length > 0 && form.unfinished && <p className="sheet-meta">{form.layered ? s.partsUnfinished : s.unfinished}</p>}
      {form.sameName && !form.unfinished && <p className="callout callout-warn">{s.sameName}</p>}
      {!form.sem && paths.length > 0 && form.alone.length > 0 && !form.unfinished && <p className="sheet-meta">{s.alone(form.alone.join(comma))}</p>}
      {!form.fair && !form.bias && paths.length > 0 && (
        <figure className="da-figure" aria-label={t.model.preview}>
          <StructureDiagram constructs={ends.map((i) => ({ name: nameOf(i), note: "" }))} paths={paths.map(([from, to]) => ({ from: ends.indexOf(from), to: ends.indexOf(to), text: "", clear: true }))} moderations={form.moderations.map((m) => m.map((i) => ends.indexOf(i))).map(([from, by, to]) => ({ from, by, to, text: "", clear: true }))} label={t.model.preview} />
        </figure>
      )}
    </>
  );
};
