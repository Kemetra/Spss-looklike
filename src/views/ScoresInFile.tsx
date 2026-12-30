import React, { useMemo } from "react";
import { Mixed } from "../components/Mixed";
import { useI18n } from "../i18n";
import { oldFileText } from "../i18n/oldFile";
import type { Axis, DatasetSummary, Preparation } from "../types/dataAnalysis";
import { ownName } from "./analysisChoices";
import { FILTER, scoresToTake, takeAll } from "./foundScores";
import { isolated, numbersInPlace } from "../i18n/direction";

const MOST_ROWS = 8;

/** The scores that the file holds from earlier work, each to be taken as an axis with its items. */
export const ScoresInFile: React.FC<{
  data: DatasetSummary;
  preparation: Preparation;
  busy: boolean;
  onAxes: (axes: Axis[]) => void;
  onLook: (axis: Axis, total: boolean) => void;
  onMissing: (missing: Preparation["missing"]) => void;
  onAnswers: (column: string) => void;
}> = ({ data, preparation, busy, onAxes, onLook, onMissing, onAnswers }) => {
  const { locale } = useI18n();
  const t = oldFileText[locale];
  const waiting = useMemo(() => scoresToTake(data, preparation), [data, preparation]);
  const together = useMemo(() => takeAll(data, preparation), [data, preparation]);
  if (waiting.length === 0) return null;
  const nameOf = new Map(data.columns.map((c) => [c.key, isolated(c.name, locale)]));
  const comma = locale === "ar" ? "، " : ", ";
  const list = (keys: string[]) => keys.map((k) => nameOf.get(k) ?? k).join(comma);
  const added = together.length - preparation.axes.length;

  return (
    <div className="stack qn-found">
      <div>
        <h3>{t.title}</h3>
        <p className="sheet-meta">{t.hint}</p>
      </div>
      <ul className="qn-list">
        {waiting.map(({ score, column, axis, outside }) => {
          const { sum, ofScores, items, reversed, unturned, short, codesCounted, differing, differingTotal } = score;
          const values = [...new Set(outside.map((o) => o.value))];
          return (
            <li key={column.key}>
              <div className="stack">
                <div>
                  <strong>
                    <Mixed>{column.code ? column.name : (column.description ?? column.name)}</Mixed>
                  </strong>{" "}
                  <span className="sheet-meta">
                    <Mixed>{ownName(column)}</Mixed>
                  </span>
                  <p className="sheet-meta">
                    {ofScores ? t.total(list(items)) : (sum ? t.sum : t.mean)(items.length)}
                    {reversed.length > 0 && `. ${t.turned(list(reversed))}`}
                  </p>
                </div>
                {!ofScores && (
                  <details>
                    <summary>{t.items}</summary>
                    <ul>
                      {items.map((k) => (
                        <li key={k}>
                          <Mixed>{nameOf.get(k)}</Mixed>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
                {unturned.length > 0 && <p className="callout callout-warn">{t.unturned(list(unturned))}</p>}
                {codesCounted > 0 && <p className="callout callout-warn">{t.codes(codesCounted)}</p>}
                {short > 0 && <p className="callout callout-warn">{t.short(short)}</p>}
                {differingTotal > 0 && <p className="callout">{t.differing(differingTotal, differing.slice(0, MOST_ROWS).join(comma) + (differingTotal > MOST_ROWS ? "…" : ""))}</p>}
                {values.map((value) => {
                  const own = outside.filter((o) => o.value === value);
                  return (
                    <div key={value} className="callout callout-warn row-wrap">
                      <span>{t.outside(String(value), own.length)}</span>
                      <button type="button" className="btn btn-sm" disabled={busy} onClick={() => onMissing(waiting.flatMap((w) => w.outside).filter((o, i, all) => o.value === value && all.findIndex((x) => x.column === o.column && x.value === value) === i).map((o) => ({ column: o.column, value })))}>
                        {t.outsideYes(String(value))}
                      </button>
                      <button type="button" className="btn btn-sm" disabled={busy} onClick={() => onAnswers(own[0].column)}>
                        {t.outsideNo}
                      </button>
                    </div>
                  );
                })}
              </div>
              <button type="button" className="btn btn-sm" disabled={busy || outside.length > 0} onClick={() => onLook(axis, ofScores)}>
                {t.look(numbersInPlace(axis.name))}
              </button>
            </li>
          );
        })}
      </ul>
      {added > 0 && (
        <div>
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => onAxes(together)}>
            {waiting.some((w) => w.careful) ? t.allSafe(added) : t.all(added)}
          </button>
        </div>
      )}
    </div>
  );
};

/** The people that somebody chose in SPSS. The file still holds the others, and every analysis would count them. */
export const FilterNotice: React.FC<{ data: DatasetSummary; preparation: Preparation; busy: boolean; onLeaveOut: (excluded: NonNullable<Preparation["excluded"]>) => void }> = ({ data, preparation, busy, onLeaveOut }) => {
  const { locale } = useI18n();
  const t = oldFileText[locale];
  const column = data.columns.find((c) => ownName(c) === FILTER && !c.origin);
  const [out, inside] = [0, 1].map((value) => column?.answers.find((a) => a.value === value));
  if (!column || !out || !inside || data.joined) return null;
  const condition = (column.description ?? "").replace(/\s*\(FILTER\)\s*$/i, "").trim();
  return (
    <div className="callout callout-warn row-wrap">
      <span>{t.filter(condition && isolated(condition, locale), inside.count, inside.count + out.count)}</span>
      <button type="button" className="btn btn-sm" disabled={busy} onClick={() => onLeaveOut([...(preparation.excluded ?? []), { type: "answer", column: column.key, text: out.text }])}>
        {t.filterGo(out.count)}
      </button>
    </div>
  );
};
