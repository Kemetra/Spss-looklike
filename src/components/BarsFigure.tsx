import React from "react";
import type { Bars } from "../types/dataAnalysis";

/** Lengths beside one another. The number is written on each, so the picture carries nothing alone. */
export const BarsFigure: React.FC<{ bars: Bars }> = ({ bars: { caption, max, bars } }) => (
  <figure className="pp-bars">
    <figcaption>
      <bdi>{caption}</bdi>
    </figcaption>
    <ul>
      {bars.map((b, i) => (
        <li key={i}>
          <bdi className="pp-bar-name">{b.name}</bdi>
          <span className="pp-bar-track" aria-hidden="true">
            <span style={{ inlineSize: `${max > 0 ? Math.min(100, Math.max(0, (100 * b.value) / max)) : 0}%` }} />
          </span>
          <bdi className="pp-bar-text">{b.text}</bdi>
        </li>
      ))}
    </ul>
  </figure>
);
