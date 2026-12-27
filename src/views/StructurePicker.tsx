import React, { useRef, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Mixed, NameOption } from "../components/Mixed";
import { ItemPairs } from "./ItemPairs";
import { ModelEditor } from "../components/model/ModelEditor";
import { useI18n } from "../i18n";
import { dataAnalysisText } from "../i18n/dataAnalysis";
import type { Construct } from "../types/dataAnalysis";
import { historyFor, changed, modelOf, undone, type ModelHistory } from "./modelEdits";
import { MAX_CONSTRUCTS, besideName, leadsTo, partsFor, withoutConstruct, type Choices, type readChoices } from "./analysisChoices";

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

/** "This axis is made of other axes": instead of items, it takes axes that have items of their own. */
const MadeOf: React.FC<{ sem: boolean; choices: Choices; at: number; nameOf: (i: number) => string; change: (patch: Partial<Choices>) => void }> = ({ sem, choices, at, nameOf, change }) => {
  const { locale } = useI18n();
  const s = dataAnalysisText[locale].structure;
  const { constructs, paths } = choices;
  const { parts } = constructs[at];
  const free = partsFor(constructs, at);
  const inside = constructs.some((c) => c.parts?.includes(at));
  // Two axes are needed beside this one.
  if (!parts && (inside || free.length < 2)) return null;
  const edit = (patch: Partial<Construct>, arrows = paths) => change({ constructs: constructs.map((c, i) => (i === at ? { ...c, ...patch } : c)), paths: arrows });
  return (
    <>
      <label className="da-check">
        <input type="checkbox" checked={Boolean(parts)} onChange={() => edit({ items: [], parts: parts ? undefined : [] })} />
        <span>
          {s.madeOf}
          <span className="sheet-meta"> {sem ? s.madeOfHint : s.madeOfHintPls}</span>
        </span>
      </label>
      {parts && (
        <div className="da-role" role="group" aria-label={s.itsAxes}>
          <span>{s.itsAxes}</span>
          {free.map((i) => (
            <label key={i} className="da-check">
              <input
                type="checkbox"
                checked={parts.includes(i)}
                // The arrows go to the axis that holds it.
                onChange={() => (parts.includes(i) ? edit({ parts: parts.filter((p) => p !== i) }) : edit({ parts: [...parts, i].sort((a, b) => a - b) }, paths.filter((ends) => !ends.includes(i))))}
              />
              <Mixed>{nameOf(i)}</Mixed>
            </label>
          ))}
          <p className="sheet-meta">{free.length < 2 ? s.axesFirst : s.itsAxesHint}</p>
        </div>
      )}
    </>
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
  /** Every change of the form. What changes the model itself is remembered here, so that it can be taken back. */
  change: (patch: Partial<Choices>) => void;
  /** Axes from the preparation, so nobody enters them twice. */
  axes: Ready[];
  /** Axes that the names of the columns point to. */
  found: Ready[];
}> = ({ form, choices, change: tell, axes, found }) => {
  const { locale } = useI18n();
  const t = dataAnalysisText[locale];
  const s = t.structure;
  const { constructs } = choices;
  /** The arrows of this model. Those that end at an axis inside another one wait beside it, for an analysis that has no such axes. */
  const { paths } = form;
  const setPaths = (next: Choices["paths"]) => change({ paths: [...next, ...choices.paths.filter((p) => !paths.includes(p))] });
  const [kept, setKept] = useState<ModelHistory>(() => ({ now: modelOf(choices), past: [] }));
  const history = historyFor(kept, choices);
  const change = (patch: Partial<Choices>) => {
    setKept(changed(history, patch));
    tell(patch);
  };
  const undo = () => {
    const back = undone(history);
    setKept(back);
    tell(back.now);
  };
  const nameOf = (i: number) => constructs[i].name.trim() || s.unnamed(i + 1);
  const edit = (i: number, patch: Partial<Construct>) => change({ constructs: constructs.map((c, j) => (j === i ? { ...c, ...patch } : c)) });
  const owner = (key: string) => constructs.findIndex((c) => c.items.includes(key));
  const isNew = (a: Ready) => !constructs.some((c) => c.name.trim() === a.name) && a.items.every((k) => owner(k) < 0);
  const missingAxes = axes.filter(isNew);
  const prepared = new Set(axes.flatMap((a) => a.items));
  const suggested = found.filter((a) => isNew(a) && a.items.every((k) => !prepared.has(k) && form.options.some((o) => o.key === k)));
  const room = MAX_CONSTRUCTS - constructs.length;
  const put = (list: Ready[]) => change({ constructs: [...constructs, ...list.map(({ name, items, range }) => ({ name, items, range, formative: false }))].slice(0, MAX_CONSTRUCTS) });
  const places = useRef<(HTMLDivElement | null)[]>([]);
  const toItems = (i: number) => {
    const list = places.current[i]?.querySelector("details");
    if (list) list.open = true;
    places.current[i]?.scrollIntoView?.({ block: "center" });
    places.current[i]?.querySelector("summary")?.focus({ preventScroll: true });
  };
  const comma = locale === "ar" ? "، " : ", ";
  const sources = (to: number) => paths.filter(([, b]) => b === to).map(([from]) => nameOf(from));
  const inside = new Set(form.parts);
  const madeHere = (i: number) => !form.fair && constructs[i].parts !== undefined;
  const parts = form.constructs.flatMap((c, of) => (c.parts ?? []).map((axis) => [of, axis] as const));
  const needsOf = (i: number) => {
    const { items, parts: own } = form.constructs[i];
    if (madeHere(i)) return (own?.length ?? 0) < 2 ? "axes" : undefined;
    return items.length === 0 ? "items" : undefined;
  };

  return (
    <>
      <fieldset className="da-field stack">
        <legend className="field-label">{s.constructs}</legend>
        <p className="sheet-meta">{s.constructsHint}</p>
        {form.sem && <p className="sheet-meta">{form.fair ? s.fairItems : s.itemsNeeded}</p>}
        {constructs.map((c, i) => {
          const items = form.constructs[i].items;
          return (
            <div key={i} className="da-construct" ref={(el) => void (places.current[i] = el)}>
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
              <ItemList empty={items.length === 0} summary={madeHere(i) ? `${s.itsAxes} (${t.selected(form.constructs[i].parts?.length ?? 0)})` : `${s.items} (${t.selected(items.length)})`}>
                {!form.fair && <MadeOf sem={form.sem} choices={choices} at={i} nameOf={nameOf} change={change} />}
                {!madeHere(i) && <div className="da-columns">
                  {form.options
                    .filter((o) => owner(o.key) < 0 || owner(o.key) === i)
                    .map((o) => (
                      <label key={o.key} className="da-check">
                        <input
                          type="checkbox"
                          checked={items.includes(o.key)}
                          onChange={() => edit(i, { items: items.includes(o.key) ? items.filter((k) => k !== o.key) : [...items, o.key], ...(c.parts && { parts: undefined }) })}
                        />
                        <span>
                          <Mixed>{o.name}</Mixed>
                          {" "}
                          <Mixed className="sheet-meta">{besideName(o)}</Mixed>
                        </span>
                      </label>
                    ))}
                </div>}
                {!form.sem && (
                  <label className="da-check">
                    <input type="checkbox" checked={c.formative} onChange={(e) => edit(i, { formative: e.target.checked })} />
                    <span>
                      {madeHere(i) ? s.partsMake : s.formative}
                      <span className="sheet-meta"> {madeHere(i) ? s.partsMakeHint : s.formativeHint}</span>
                    </span>
                  </label>
                )}
                {!form.sem && !form.layered && <RangeInputs key={String(c.range)} name={nameOf(i)} range={c.range} onChange={(range) => edit(i, { range })} />}
              </ItemList>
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

      {!form.fair && constructs.length - inside.size > 1 && (
        <fieldset className="da-field stack">
          <legend className="field-label">{s.arrows}</legend>
          <p className="sheet-meta">{form.sem ? s.arrowsOptional : s.arrowsHint}</p>
          {inside.size > 0 && <p className="sheet-meta">{s.partsNoArrow(form.parts.map(nameOf).join(comma))}</p>}
          {constructs.map((_, to) => !inside.has(to) && (
            <Leading key={to} name={s.leadsTo(nameOf(to))} folded={constructs.length > MOST_OPEN} chosen={sources(to).join(comma) || s.noArrow}>
              {constructs.map((_, from) => {
                if (from === to || inside.has(from)) return null;
                const at = paths.findIndex(([a, b]) => a === from && b === to);
                // An arrow back to where a route started would make a circle.
                const circle = at < 0 && leadsTo(paths, to, from);
                return (
                  <label key={from} className="da-check" title={circle ? s.circle : undefined}>
                    <input
                      type="checkbox"
                      checked={at >= 0}
                      disabled={circle}
                      onChange={() => setPaths(at >= 0 ? paths.filter((_, i) => i !== at) : [...paths, [from, to]])}
                    />
                    <Mixed>{nameOf(from)}</Mixed>
                  </label>
                );
              })}
            </Leading>
          ))}
        </fieldset>
      )}
      {!form.fair && constructs.length > 1 && (
        <figure className="da-figure" aria-label={t.model.preview}>
          <ModelEditor
            axes={constructs.map((_, i) => ({ name: nameOf(i), needs: needsOf(i), madeUp: form.sem ? undefined : form.constructs[i].formative }))}
            paths={paths}
            parts={parts}
            label={t.model.preview}
            onChange={setPaths}
            onUndo={history.past.length > 0 ? undo : undefined}
            onItems={toItems}
          />
        </figure>
      )}

      {form.sem && <ItemPairs form={form} change={(errors) => change({ errors })} />}

      {form.fair && (
        <div className="da-field stack">
          <label className="field-label" htmlFor="da-fair-group">
            {s.fairGroup}
          </label>
          <select id="da-fair-group" className="select" value={form.group} onChange={(e) => tell({ modelGroup: e.target.value })}>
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

      {form.layered && <p className="sheet-meta">{s.madeLess}</p>}
      {!form.sem && !form.layered && paths.length > 0 && form.groups.length > 0 && (
        <div className="da-field stack">
          <label className="field-label" htmlFor="da-model-group">
            {s.compare}
          </label>
          <select id="da-model-group" className="select" value={form.group} onChange={(e) => tell({ modelGroup: e.target.value })}>
            <option value="">{s.compareNone}</option>
            {form.groups.map((c) => (
              <NameOption key={c.key} value={c.key}>{c.name}</NameOption>
            ))}
          </select>
          <p className="sheet-meta">{s.compareHint}</p>
        </div>
      )}

      {(form.sem || constructs.length > 1) && constructs.length > 0 && form.unfinished && <p className="sheet-meta">{s.unfinished}{constructs.some((_, i) => madeHere(i)) && ` ${s.madeUnfinished}`}</p>}
      {form.twoAlone && !form.unfinished && <p className="callout callout-warn">{s.twoAlone(form.twoAlone)}</p>}
      {form.elsewhere.length > 0 && <p className="callout callout-warn">{s.onlyModels(form.elsewhere.join(comma))}</p>}
      {form.sameName && !form.unfinished && <p className="callout callout-warn">{s.sameName}</p>}
      {!form.sem && paths.length > 0 && form.alone.length > 0 && !form.unfinished && <p className="sheet-meta">{s.alone(form.alone.join(comma))}</p>}
    </>
  );
};
