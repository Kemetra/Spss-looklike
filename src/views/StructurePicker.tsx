import React, { useRef, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Mixed, NameOption } from "../components/Mixed";
import { ItemPairs } from "./ItemPairs";
import { Moderators } from "./Moderators";
import { RestPairs } from "./RestPairs";
import { ModelEditor } from "../components/model/ModelEditor";
import { useI18n } from "../i18n";
import { dataAnalysisText } from "../i18n/dataAnalysis";
import type { Construct } from "../types/dataAnalysis";
import { historyFor, changed, modelOf, undone, type ModelHistory } from "./modelEdits";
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
  /** The place, among the axes of the drawing, of the one that is chosen there. The list beside it marks the same one. */
  const [onDrawing, setOnDrawing] = useState<number | null>(null);
  const toItems = (i: number) => {
    const own = places.current[i];
    const list = own?.querySelector("details");
    if (list) list.open = true;
    own?.scrollIntoView?.({ block: "center" });
    // The list of its items, or the first of the axes that it can be made of.
    own?.querySelector<HTMLElement>("summary, input[type=checkbox]")?.focus({ preventScroll: true });
  };
  const comma = locale === "ar" ? "، " : ", ";
  // Arrows join the axes that stand in the model themselves.
  const ends = constructs.flatMap((_, i) => (form.inner.has(i) ? [] : [i]));
  const drawn = !form.fair && !form.bias && ends.length > 1;
  const marked = drawn && onDrawing !== null ? ends[onDrawing] : undefined;
  const simple = constructs.flatMap((c, i) => (c.parts ? [] : [i]));
  const sources = (to: number) => paths.filter(([, b]) => b === to).map(([from]) => nameOf(from));
  /** The place among `ends`, which are all that the drawing shows. */
  const shown = (i: number) => ends.indexOf(i);
  const needsOf = (i: number) => {
    const { items, parts } = form.constructs[i];
    if (parts) return parts.length < 2 ? "axes" : undefined;
    return items.length === 0 ? "items" : undefined;
  };

  return (
    <div className="model-room">
      {drawn && (
        <figure className="da-figure model-canvas" aria-label={t.model.preview}>
          <ModelEditor
            axes={ends.map((i) => ({ name: nameOf(i), madeOf: form.constructs[i].parts ? "axes" : "items", needs: needsOf(i) }))}
            paths={paths.map(([from, to]) => [shown(from), shown(to)])}
            moderations={form.moderations.map(([from, by, to]) => ({ from: shown(from), by: shown(by), to: shown(to), text: "", clear: true }))}
            rests={form.rests.map(([a, b]) => [shown(a), shown(b)])}
            label={t.model.preview}
            onChange={(next) => setPaths(next.map(([from, to]) => [ends[from], ends[to]]))}
            onUndo={history.past.length > 0 ? undo : undefined}
            onItems={(i) => toItems(ends[i])}
            onAxis={setOnDrawing}
          />
        </figure>
      )}
      <div className="stack model-parts">
        <fieldset className="da-field stack">
          <legend className="field-label">{s.constructs}</legend>
          <p className="sheet-meta">{s.constructsHint}</p>
          {form.sem && <p className="sheet-meta">{form.bias ? s.biasItems : form.fair ? s.fairItems : s.itemsNeeded}</p>}
          {constructs.map((c, i) => {
            const items = form.constructs[i].items;
            return (
              <div key={i} className={marked === i ? "da-construct is-on" : "da-construct"} ref={(el) => void (places.current[i] = el)}>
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
                {c.parts && form.ofAxes ? (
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
                              change({ constructs: constructs.map((x, k) => (k === i ? { ...x, parts } : x)), paths: choices.paths.filter((p) => !p.some((k) => parts.includes(k))) });
                            }}
                          />
                          <Mixed>{nameOf(j)}</Mixed>
                        </label>
                      ))}
                    {!form.sem && <label className="da-check">
                      <input type="checkbox" checked={c.formative} onChange={(e) => edit(i, { formative: e.target.checked })} />
                      <span>
                        {s.partsMake}
                        <span className="sheet-meta"> {s.partsMakeHint}</span>
                      </span>
                    </label>}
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
                            onChange={() => edit(i, { items: items.includes(o.key) ? items.filter((k) => k !== o.key) : [...items, o.key], ...(c.parts && { parts: undefined }) })}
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
            {form.ofAxes && simple.filter((i) => !form.inner.has(i)).length > 1 && (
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

        {drawn && (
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
        {!form.sem && <Moderators form={form} change={change} ends={ends} nameOf={nameOf} />}

        <RestPairs form={form} change={(rests) => change({ rests })} nameOf={nameOf} />

        {form.sem && !form.bias && <ItemPairs form={form} change={(errors) => change({ errors })} />}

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

        {form.noCompare !== "no" && form.groups.length > 0 && (
          <div className="da-field stack">
            <label className="field-label" htmlFor="da-sem-group">
              {s.semGroup}
            </label>
            <select id="da-sem-group" className="select" value={form.group} disabled={form.noCompare !== null} onChange={(e) => change({ semGroup: e.target.value })}>
              <option value="">{s.compareNone}</option>
              {form.groups.map((c) => (
                <NameOption key={c.key} value={c.key}>{c.name}</NameOption>
              ))}
            </select>
            <p className="sheet-meta">{form.noCompare === null ? s.semGroupHint : t.errors[form.noCompare]}</p>
          </div>
        )}
        {!form.sem && form.single && form.groups.length > 0 && <p className="sheet-meta">{s.compareNot}</p>}
        {!form.sem && !form.single && paths.length > 0 && form.groups.length > 0 && (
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

        {(form.sem || constructs.length > 1) && constructs.length > 0 && form.unfinished && <p className="sheet-meta">{form.layered ? s.partsUnfinished : s.unfinished}</p>}
        {form.twoAlone && !form.unfinished && <p className="callout callout-warn">{s.twoAlone(form.twoAlone)}</p>}
        {form.noOrder && <p className="callout callout-warn">{t.errors.parts_with_order}</p>}
        {form.sameName && !form.unfinished && <p className="callout callout-warn">{s.sameName}</p>}
        {!form.sem && paths.length > 0 && form.alone.length > 0 && !form.unfinished && <p className="sheet-meta">{s.alone(form.alone.join(comma))}</p>}
      </div>
    </div>
  );
};
