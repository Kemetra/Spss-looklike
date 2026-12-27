import React from "react";
import { useI18n } from "../i18n";
import type { DataColumn } from "../types/dataAnalysis";
import { ticks } from "./ticks";
import { Mixed } from "./Mixed";

const [MOST_PEOPLE, MOST_VALUES] = [400, 30];
const [WIDE, SIDE, LEAST] = [420, 14, 40];

/** How the answers of one column are spread: a dot for each person where there is room, else a bar for each answer. Counts only; nothing is calculated here. */
export const DotColumn: React.FC<{ column: DataColumn; /** A strip in a list of columns that has the name already. */ strip?: boolean }> = ({ column: c, strip = false }) => {
  const { tx } = useI18n();
  const answers = c.answers.filter((a) => a.count > 0);
  const missing = c.missing > 0 && <span className="sheet-meta">{tx(`${c.missing} empty`, `${c.missing} فارغة`)}</span>;
  const head = !strip && (
    <figcaption>
      <Mixed>{c.name}</Mixed> {missing}
    </figcaption>
  );
  if (answers.length === 0) {
    const [low, high] = [c.low, c.high];
    return (
      <figure className={strip ? "dots dots-strip" : "dots"}>
        {head}
        <p className="sheet-meta">
          {typeof low === "number" && typeof high === "number"
            ? tx(`Answers from \u2066${low}\u2069 to \u2066${high}\u2069, from ${c.valid} people.`, `الإجابات من \u2066${low}\u2069 إلى \u2066${high}\u2069، وعددها ${c.valid}.`)
            : tx(`${c.valid} answers.`, `عدد الإجابات: ${c.valid}.`)}
        </p>
      </figure>
    );
  }
  const most = Math.max(...answers.map((a) => a.count));
  const people = answers.reduce((n, a) => n + a.count, 0);
  const crowded = people > MOST_PEOPLE || answers.length > MOST_VALUES;
  // Answers in words have no place on a scale of numbers.
  if (c.labelled || c.kind === "text") {
    return (
      <figure className={strip ? "dots dots-strip" : "dots"}>
        {head}
        <ul>
          {answers.map((a) => (
            <li key={`${a.value}${a.text}`}>
              <Mixed>{a.text}</Mixed>
              <span className="dots-row" aria-hidden="true">
                {crowded ? <i style={{ width: `${(100 * a.count) / most}%` }} /> : Array.from({ length: a.count }, (_, i) => <b key={i} />)}
              </span>
              <span className="dots-count">{a.count}</span>
            </li>
          ))}
        </ul>
      </figure>
    );
  }
  const values = answers.map((a) => a.value);
  const marks = ticks(Math.min(...values), Math.max(...values));
  const [from, to] = [marks[0], marks[marks.length - 1]];
  const x = (v: number) => SIDE + ((v - from) / (to - from || 1)) * (WIDE - 2 * SIDE);
  // The dots of two answers never touch, and a tall pile gets thinner dots.
  const gaps = [...values].sort((a, b) => a - b).map((v, i, all) => (i > 0 ? x(v) - x(all[i - 1]) : WIDE));
  const size = Math.min(8, Math.max(2, Math.min(...gaps) - 1), Math.max(2, 130 / most));
  const tall = Math.max(LEAST, most * size);
  return (
    <figure className={strip ? "dots dots-strip" : "dots"}>
      {head}
      <svg viewBox={`0 0 ${WIDE} ${tall + 24}`} style={{ direction: "ltr" }} role="img" aria-label={answers.map((a) => `${a.text}: ${a.count}`).join(tx(", ", "، "))}>
        {answers.map((a) =>
          crowded ? (
            <rect key={a.value} x={x(a.value) - size / 2} width={size} y={tall - (tall * a.count) / most} height={(tall * a.count) / most} fill="var(--step-2)" />
          ) : (
            Array.from({ length: a.count }, (_, i) => <circle key={`${a.value}-${i}`} cx={x(a.value)} cy={tall - size * (i + 0.5)} r={size * 0.46} fill="var(--step-2)" />)
          ),
        )}
        <line x1={SIDE - 6} x2={WIDE - SIDE + 6} y1={tall + 2} y2={tall + 2} stroke="var(--border-strong)" />
        {marks.map((v) => (
          <text key={v} x={x(v)} y={tall + 18} textAnchor="middle">
            {v}
          </text>
        ))}
      </svg>
    </figure>
  );
};
