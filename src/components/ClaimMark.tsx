import React from "react";
import { useI18n } from "../i18n";
import { listInOrder, setText } from "../look";
import { InOrder } from "./Mixed";
import type { Claim } from "../views/claim";

const [WIDE, TALL, EDGE] = [260, 22, 8];

/** The estimate and its interval under the sentence that they stand behind. Values run from left to right in both languages. */
export const ClaimMark: React.FC<{ claim: Claim }> = ({ claim: { value, low, high, none, clear, text } }) => {
  const { locale } = useI18n();
  const [from, to] = [Math.min(none, low), Math.max(none, high)];
  const air = 0.06 * (to - from || 1);
  const x = (v: number) => EDGE + ((v - from + air) / (to - from + 2 * air)) * (WIDE - 2 * EDGE);
  const around = low <= none && high >= none;
  const open = clear === undefined ? around : !clear;
  const y = TALL / 2;
  return (
    <div className="claim-mark">
      <svg viewBox={`0 0 ${WIDE} ${TALL}`} style={{ direction: "ltr" }} aria-hidden="true">
        {!around && <line x1={x(none)} x2={x(low > none ? low : high)} y1={y} y2={y} stroke="var(--text-muted)" strokeWidth={1} />}
        <line className="claim-range" x1={x(low)} x2={x(high)} y1={y} y2={y} stroke="var(--mark)" strokeWidth={open ? 2 : 5} />
        <line x1={x(none)} x2={x(none)} y1={2} y2={TALL - 2} stroke="var(--text-primary)" strokeWidth={1.5} />
        <circle cx={x(value)} cy={y} r={6} fill={open ? "var(--surface-paper)" : "var(--mark)"} stroke="var(--mark)" strokeWidth={2} />
      </svg>
      <p><InOrder>{setText(listInOrder(text, locale))}</InOrder></p>
    </div>
  );
};
