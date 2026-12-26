import React from "react";
import { Mixed } from "./Mixed";
import type { Bars } from "../types/dataAnalysis";

/** Lengths beside one another. The number is written on each, so the picture carries nothing alone. */
export const BarsFigure: React.FC<{ bars: Bars }> = ({ bars: { caption, max, bars } }) => (
  <figure className="pp-bars">
    <figcaption>
      <Mixed>{caption}</Mixed>
    </figcaption>
    <ul>
      {bars.map((b, i) => (
        <li key={i}>
          <Mixed className="pp-bar-name">{b.name}</Mixed>
          <span className="pp-bar-track" aria-hidden="true">
            <span style={{ inlineSize: `${max > 0 ? Math.min(100, Math.max(0, (100 * b.value) / max)) : 0}%` }} />
          </span>
          <Mixed className="pp-bar-text">{b.text}</Mixed>
        </li>
      ))}
    </ul>
  </figure>
);
