import React, { useState } from "react";
import { Plus, X } from "lucide-react";
import { DiagramCanvas, freePlace } from "../components/DiagramCanvas";
import { useI18n } from "../i18n";
import { causeMapText } from "../i18n/causeMap";
import { dataAnalysisText } from "../i18n/dataAnalysis";
import type { DataColumn, DiagramNode } from "../types/dataAnalysis";
import type { Choices, MapChoice, readChoices } from "./analysisChoices";
import { MAX_MAP_NODES, wouldLoop, type MapRole } from "./causeMap";

type Cause = NonNullable<ReturnType<typeof readChoices>["cause"]>;
const TONES: Record<MapRole, DiagramNode["tone"]> = { hold: "accent", between: "plain", after: "plain", opens: "plain", lacking: "warn", free: "plain" };

/** The drawing of a cause map, and what it says about the columns. */
export const CauseMapPicker: React.FC<{ cause: Cause; columns: DataColumn[]; change: (patch: Partial<Choices>) => void }> = ({ cause, columns, change }) => {
  const { locale } = useI18n();
  const t = dataAnalysisText[locale];
  const m = causeMapText[locale];
  const comma = locale === "ar" ? "، " : ", ";
  const { map, graph, focal, outcome, answer, chosen, roles } = cause;
  const [hidden, setHidden] = useState("");
  const [ends, setEnds] = useState({ from: "", to: "" });
  const [problem, setProblem] = useState<string | null>(null);

  const nameOf = (id: string) => map.nodes.find((n) => n.id === id)?.name ?? columns.find((c) => c.key === id)?.name ?? "";
  const names = (ids: string[]) => ids.map(nameOf).join(comma);
  const draw = (patch: Partial<MapChoice>, others: Partial<Choices> = {}) => {
    setProblem(null);
    change({ ...others, map: { ...map, ...patch } });
  };
  const withNode = (nodes: MapChoice["nodes"], id: string, place = freePlace(nodes), name?: string) =>
    nodes.some((n) => n.id === id) ? nodes : [...nodes, { id, x: place[0], y: place[1], ...(name ? { name } : {}) }];

  /** Puts the cause or the result on the map, with the arrow that the question is about. */
  const setEnd = (field: "focal" | "outcome", key: string) => {
    if (!key) return draw({}, { [field]: "" });
    const taken = (x: number) => map.nodes.some((n) => Math.abs(n.x - x) < 160 && Math.abs(n.y - 220) < 64);
    const x = field === "focal" ? 90 : 670;
    const nodes = withNode(map.nodes, key, taken(x) ? undefined : [x, 220]);
    const [from, to] = field === "focal" ? [key, outcome] : [focal, key];
    const joined = map.arrows.some((a) => [a.from, a.to].includes(from) && [a.from, a.to].includes(to));
    const arrow = from && to && from !== to && !joined && !wouldLoop({ ...graph, nodes: nodes.map((n) => n.id) }, from, to);
    draw({ nodes, arrows: arrow ? [...map.arrows, { from, to }] : map.arrows }, { [field]: key });
  };

  const connect = (from: string, to: string) => {
    if (from === to || map.arrows.some((a) => a.from === from && a.to === to)) return;
    if (wouldLoop(graph, from, to)) return setProblem(m.loop(nameOf(from), nameOf(to)));
    draw({ arrows: [...map.arrows, { from, to }] });
  };
  const cutArrow = (from: string, to: string) => draw({ arrows: map.arrows.filter((a) => a.from !== from || a.to !== to) });
  const addHidden = () => {
    const name = hidden.trim();
    if (!name) return;
    const next = 1 + Math.max(0, ...graph.hidden.map((id) => Number(id.slice(1))));
    draw({ nodes: withNode(map.nodes, `H${next}`, undefined, name) });
    setHidden("");
  };

  const nodes = map.nodes.map((n): DiagramNode => {
    const role = roles[n.id];
    const end = n.id === focal ? m.focalNote : n.id === outcome ? m.outcomeNote : "";
    const isHidden = n.name !== undefined;
    return {
      id: n.id, x: n.x, y: n.y, label: nameOf(n.id), dashed: isHidden,
      note: end || (isHidden ? m.hiddenNote : role && m.notes[role]) || undefined,
      tone: end ? "strong" : role ? TONES[role] : "plain",
    };
  });
  const byRole = (role: MapRole) => map.nodes.map((n) => n.id).filter((id) => roles[id] === role && !graph.hidden.includes(id));

  const pickEnd = (id: string, label: string, value: string, list: DataColumn[], field: "focal" | "outcome") => (
    <div className="da-field">
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      <select id={id} className="select" value={value} onChange={(e) => setEnd(field, e.target.value)}>
        <option value="">{t.choose}</option>
        {list.map((c) => (
          <option key={c.key} value={c.key}>
            {c.name}
          </option>
        ))}
      </select>
    </div>
  );
  const pickBox = (id: "from" | "to") => (
    <label className="row-wrap">
      {m[id]}
      <select className="select" value={ends[id]} onChange={(e) => setEnds({ ...ends, [id]: e.target.value })}>
        <option value="">{t.choose}</option>
        {map.nodes.map((n) => (
          <option key={n.id} value={n.id}>
            {nameOf(n.id)}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <>
      <div className="map-tools">
        {pickEnd("da-map-focal", m.focal, focal, cause.focals, "focal")}
        {pickEnd("da-map-outcome", m.outcome, outcome, cause.outcomes.filter((c) => c.key !== focal), "outcome")}
        <div className="da-field">
          <label className="field-label" htmlFor="da-map-add">
            {m.addColumn}
          </label>
          <select id="da-map-add" className="select" value="" disabled={cause.full} onChange={(e) => draw({ nodes: withNode(map.nodes, e.target.value) })}>
            <option value="">{t.choose}</option>
            {cause.others.map((c) => (
              <option key={c.key} value={c.key}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <form
          className="da-field"
          onSubmit={(e) => {
            e.preventDefault();
            addHidden();
          }}
        >
          <label className="field-label" htmlFor="da-map-hidden">
            {m.addHidden}
          </label>
          <div className="map-add">
            <input id="da-map-hidden" className="input" value={hidden} maxLength={60} placeholder={m.hiddenExample} disabled={cause.full} onChange={(e) => setHidden(e.target.value)} />
            <button type="submit" className="btn" disabled={cause.full || !hidden.trim()}>
              {m.add}
            </button>
          </div>
        </form>
      </div>
      {cause.full && <p className="sheet-meta">{m.full(MAX_MAP_NODES)}</p>}

      {map.nodes.length === 0 ? (
        <p className="callout callout-info">{m.start}</p>
      ) : (
        <div>
          <p className="sheet-meta">{m.how}</p>
          <DiagramCanvas
            nodes={nodes}
            arrows={map.arrows}
            label={m.canvas}
            edits={{
              onMove: (id, x, y) => change({ map: { ...map, nodes: map.nodes.map((n) => (n.id === id ? { ...n, x, y } : n)) } }),
              onConnect: connect,
              onDeleteNode: (id) =>
                draw({ nodes: map.nodes.filter((n) => n.id !== id), arrows: map.arrows.filter((a) => a.from !== id && a.to !== id) }),
              onDeleteArrow: (a) => cutArrow(a.from, a.to),
            }}
          />
          {problem && (
            <p className="callout callout-warn" role="alert">
              {problem}
            </p>
          )}
          <details className="da-preview">
            <summary>{m.lists}</summary>
            <div className="row-wrap">
              {pickBox("from")}
              {pickBox("to")}
              <button type="button" className="btn btn-sm" disabled={!ends.from || !ends.to || ends.from === ends.to} onClick={() => connect(ends.from, ends.to)}>
                <Plus size={14} aria-hidden="true" />
                {m.addArrow}
              </button>
            </div>
            <ul className="map-arrows">
              {map.arrows.map((a) => (
                <li key={`${a.from}>${a.to}`}>
                  <button type="button" className="btn btn-sm" aria-label={m.removeArrow(nameOf(a.from), nameOf(a.to))} onClick={() => cutArrow(a.from, a.to)}>
                    <bdi>{nameOf(a.from)}</bdi> {locale === "ar" ? "←" : "→"} <bdi>{nameOf(a.to)}</bdi>
                    <X size={13} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          </details>
        </div>
      )}

      {answer?.state === "no_route" && <p className="callout callout-warn">{m.noRoute(nameOf(focal), nameOf(outcome))}</p>}
      {answer?.state === "reversed" && <p className="callout callout-warn">{m.reversed(nameOf(focal), nameOf(outcome))}</p>}
      {answer && chosen && (
        <section aria-label={m.advice}>
          <h3 className="da-table-title">{m.advice}</h3>
          {answer.sets.length > 1 && (
            <fieldset className="da-question">
              <legend>{m.choice}</legend>
              {answer.sets.slice(0, 8).map((s) => (
                <label key={s.hold.join()} className="da-check">
                  <input type="radio" name="da-map-hold" checked={s === chosen} onChange={() => draw({ hold: s.hold })} />
                  <span>{names(s.hold) || m.nothing}</span>
                </label>
              ))}
            </fieldset>
          )}
          <ul className="map-advice">
            {(["hold", "between", "opens", "after", "free"] as const).map((role) => byRole(role).length > 0 && <li key={role}>{m.reasons[role](names(byRole(role)))}</li>)}
            {chosen.hold.length === 0 && <li>{m.nothing}.</li>}
          </ul>
          {chosen.lacking.length > 0 && <p className="callout callout-warn">{m.open(chosen.lacking.map(nameOf))}</p>}
          <p className="sheet-meta">{m.assumption}</p>
        </section>
      )}
    </>
  );
};
