import React, { useMemo, useState } from "react";
import { InOrder, Mixed } from "./Mixed";
import type { ParsedTable, WorkspaceOverview } from "../types/domain";
import { useI18n, type Locale } from "../i18n";
import { formatNumber } from "../study/findings";

interface Estimate {
  est: number;
  se: number | null;
  lo: number;
  hi: number;
  p: number | null;
  pHolm: number | null;
}

export interface TermRow {
  termId: string;
  label: string;
  hypothesis: string | null;
  expected: "positive" | "negative" | null;
  robust: Estimate | null;
  conventional: Estimate | null;
}

export interface HypothesisData {
  rows: TermRow[];
  missing: string[];
  sampleN: string | null;
  robustName: string | null;
  /** "95%" when the file states its level; intervals are never assumed to be 95%. */
  level: string | null;
}

const ROBUST_NAMES: Record<string, { en: string; ar: string }> = {
  hc3: { en: "robust (HC3)", ar: "متين HC3" },
  cluster_robust: { en: "cluster-robust", ar: "متين للتجميع" },
  bootstrap_bca: { en: "bootstrap (BCa)", ar: "بإعادة المعاينة" },
};

/** Reads a coefficient table as one row per term. File order is kept; nothing is ranked by significance. */
export function readHypotheses(table: ParsedTable, overview: WorkspaceOverview, locale: Locale): HypothesisData {
  const col = (name: string) => table.headers.findIndex((h) => h.toLowerCase() === name);
  const [term, label, seType, est, se, lo, hi, p, holm] = [
    "term_id",
    "term_label",
    "se_type",
    "estimate",
    "std_error",
    "ci_lower",
    "ci_upper",
    "p_value",
    "p_holm",
  ].map(col);
  const rows = new Map<string, TermRow>();
  let robustName: string | null = null;

  for (const r of table.rows) {
    const termId = r[term]?.raw ?? "";
    const construct = overview.constructs.find((c) => c.code === termId);
    // A hypothesis owns a term only when its own wording names that term.
    const hyp = overview.hypotheses.find((h) => h.statement.includes(`(${termId})`));
    let row = rows.get(termId);
    if (!row) {
      row = {
        termId,
        label:
          (construct && (locale === "ar" && construct.labelAr ? construct.labelAr : construct.label)) ||
          r[label]?.raw ||
          termId,
        hypothesis: hyp?.code ?? null,
        expected: hyp ? (/\bpositively\b/i.test(hyp.statement) ? "positive" : /\bnegatively\b/i.test(hyp.statement) ? "negative" : null) : null,
        robust: null,
        conventional: null,
      };
      rows.set(termId, row);
    }
    const estimate = r[est]?.numeric;
    const lower = r[lo]?.numeric;
    const upper = r[hi]?.numeric;
    if (typeof estimate !== "number" || typeof lower !== "number" || typeof upper !== "number") continue;
    const value: Estimate = {
      est: estimate,
      se: r[se]?.numeric ?? null,
      lo: lower,
      hi: upper,
      p: r[p]?.numeric ?? null,
      pHolm: r[holm]?.numeric ?? null,
    };
    const type = (r[seType]?.raw ?? "").toLowerCase();
    if (type.startsWith("conventional")) row.conventional = value;
    else {
      row.robust = value;
      robustName = ROBUST_NAMES[type]?.[locale] ?? r[seType]?.raw ?? null;
    }
  }

  const all = [...rows.values()];
  const level = table.rows[0]?.[col("ci_level")]?.numeric;
  return {
    level: typeof level === "number" ? `${Number((level * 100).toFixed(2))}%` : null,
    rows: all.filter((r) => r.robust || r.conventional),
    missing: all.filter((r) => !r.robust && !r.conventional).map((r) => r.label),
    sampleN: table.sampleNSummary ?? null,
    robustName,
  };
}

const main = (r: TermRow): Estimate => (r.robust ?? r.conventional)!;

type Side = "above" | "below" | "spans";
const sideOf = (e: Estimate): Side => (e.lo > 0 ? "above" : e.hi < 0 ? "below" : "spans");

/** Says what the intervals show, never that a hypothesis is supported or proved. */
export function intervalHeadline(data: HypothesisData, locale: Locale): string {
  const count = (s: Side) => data.rows.filter((r) => sideOf(main(r)) === s).length;
  const parts: string[] = [];
  const add = (side: Side, en: string, one: string, two: string, many: string) => {
    const n = count(side);
    if (n === 0) return;
    if (locale === "en") parts.push(`${n} ${n === 1 ? "interval" : "intervals"} ${n === 1 ? en.replace("include ", "includes ") : en}`);
    else if (n === 1) parts.push(`فترة ${one}`);
    else if (n === 2) parts.push(`فترتان ${two}`);
    else parts.push(`${n} ${n <= 10 ? "فترات" : "فترة"} ${many}`);
  };
  add("above", "above zero", "فوق الصفر", "فوق الصفر", "فوق الصفر");
  add("below", "below zero", "تحت الصفر", "تحت الصفر", "تحت الصفر");
  add("spans", "include zero", "تشمل الصفر", "تشملان الصفر", "تشمل الصفر");
  return parts.join(locale === "ar" ? "، و" : ", ");
}

const SIDE_TEXT: Record<Side, { en: string; ar: string }> = {
  above: { en: "Entirely above zero", ar: "الفترة كلها فوق الصفر" },
  below: { en: "Entirely below zero", ar: "الفترة كلها تحت الصفر" },
  spans: { en: "Includes zero", ar: "الفترة تشمل الصفر" },
};

const ROW = 63;

function pickStep(span: number): number {
  return [0.05, 0.1, 0.2, 0.25, 0.5, 1, 2, 5, 10, 20, 50, 100].find((s) => span / s <= 8) ?? span / 6;
}

function formatP(p: number | null): string {
  if (p === null) return "NA";
  return p < 0.001 ? "< 0.001" : p.toFixed(3);
}

export const HypothesisFigure: React.FC<{ data: HypothesisData; outcome: string | null; verified: boolean }> = ({
  data,
  outcome,
  verified,
}) => {
  const { locale, tx } = useI18n();
  const interval = data.level ? tx(`${data.level} interval`, `فترة ثقة ${data.level}`) : tx("Confidence interval", "فترة الثقة");
  const hasBoth = data.rows.some((r) => r.robust && r.conventional);
  const [useRobust, setUseRobust] = useState(true);

  const axis = useMemo(() => {
    const values = data.rows.flatMap((r) => [r.robust, r.conventional].filter((e) => e !== null).flatMap((e) => [e.lo, e.hi]));
    const lo = Math.min(0, ...values);
    const hi = Math.max(0, ...values);
    const step = pickStep(hi - lo || 1);
    const min = lo - step * 0.45;
    const max = hi + step * 0.45;
    const ticks: number[] = [];
    for (let k = Math.ceil(min / step); k * step <= max; k++) ticks.push(k * step);
    return { min, max, ticks, digits: step < 0.1 ? 2 : step < 1 ? 1 : 0 };
  }, [data.rows]);

  const x = (v: number) => `${(((v - axis.min) / (axis.max - axis.min)) * 100).toFixed(3)}%`;
  const width = (a: number, b: number) => `${(((b - a) / (axis.max - axis.min)) * 100).toFixed(3)}%`;
  const height = data.rows.length * ROW;

  const robustLabel = data.robustName ?? tx("robust", "متين");
  const pickEstimate = (r: TermRow): Estimate =>
    (hasBoth ? (useRobust ? r.robust : r.conventional) : null) ?? main(r);

  return (
    <>
      <section>
        <div className="figure-legend">
          <h2>
            {outcome
              ? tx(`How each scale relates to ${outcome}`, `علاقة كل بُعد بـ«${outcome}»`)
              : tx("Estimates and intervals", "التقديرات وفترات الثقة")}
          </h2>
          <span>
            <svg width="34" height="16" aria-hidden="true">
              <rect x="0.6" y="0.6" width="32.8" height="14.8" rx="4" fill="var(--mark-soft)" stroke="var(--mark)" strokeWidth="1.2" />
            </svg>
            {hasBoth ? `${interval}${tx(", robust", " المتينة")}` : interval}
          </span>
          {hasBoth && (
            <span>
              <svg width="34" height="16" aria-hidden="true">
                <path d="M0 8h34" stroke="var(--mark)" strokeWidth="2.5" />
              </svg>
              {tx("Conventional interval", "الفترة التقليدية")}
            </span>
          )}
          <span>
            <svg width="18" height="18" aria-hidden="true">
              <circle cx="9" cy="9" r="7" fill={verified ? "var(--mark)" : "var(--surface-paper)"} stroke="var(--mark)" strokeWidth="3.5" />
            </svg>
            {verified ? tx("Estimate", "التقدير") : tx("Estimate not reviewed yet", "تقدير لم يُراجَع")}
          </span>
        </div>

        <div className="forest">
          <div className="forest-col">
            {data.rows.map((r) => (
              <div key={r.termId}>
                <strong>
                  {r.hypothesis && <Mixed className="hyp-code">{r.hypothesis}</Mixed>}
                  <InOrder>{r.label}</InOrder>
                </strong>
                <small>
                  {r.expected
                    ? r.expected === "positive"
                      ? tx("Plan expects: positive", "المتوقع في الخطة: علاقة موجبة")
                      : tx("Plan expects: negative", "المتوقع في الخطة: علاقة سالبة")
                    : r.hypothesis
                      ? ""
                      : tx("No hypothesis names it", "لا توجد فرضية تخصّه")}
                </small>
              </div>
            ))}
          </div>

          <svg
            className="forest-plot"
            height={height + 56}
            role="img"
            aria-label={tx(
              "Estimates with confidence intervals. The same values are in the table below.",
              "التقديرات وفترات الثقة، والقيم نفسها في الجدول التالي.",
            )}
          >
            {axis.ticks.map((v) => {
              const zero = Math.abs(v) < 1e-9;
              return (
                <g key={v}>
                  <line x1={x(v)} x2={x(v)} y1={0} y2={height + (zero ? 4 : 0)} stroke={zero ? "var(--text-primary)" : "var(--grid-line)"} strokeWidth={zero ? 1.5 : 1} />
                  <text className={zero ? "zero" : undefined} x={x(v)} y={height + 21}>
                    {zero ? "0" : formatNumber(v, axis.digits)}
                  </text>
                </g>
              );
            })}
            <text className="zero" x={x(0)} y={height + 45} direction={locale === "ar" ? "rtl" : "ltr"}>
              {tx("no relationship", "لا علاقة")}
            </text>
            {data.rows.map((r, i) => {
              const m = main(r);
              const y = i * ROW + 40;
              return (
                <g key={r.termId}>
                  <line x1="0" x2="100%" y1={i * ROW + 0.5} y2={i * ROW + 0.5} stroke="var(--state-ok-border)" />
                  <rect x={x(m.lo)} y={y - 8} width={width(m.lo, m.hi)} height={16} rx={4} fill="var(--mark-soft)" stroke="var(--mark)" strokeWidth={1.2} />
                  {r.robust && r.conventional && (
                    <line x1={x(r.conventional.lo)} x2={x(r.conventional.hi)} y1={y} y2={y} stroke="var(--mark)" strokeWidth={2.5} />
                  )}
                  <circle cx={x(m.est)} cy={y} r={7} fill={verified ? "var(--mark)" : "var(--surface-paper)"} stroke="var(--mark)" strokeWidth={3.5} />
                  <text className="value" x={x(m.est)} y={y - 16}>
                    {formatNumber(m.est)}
                  </text>
                </g>
              );
            })}
            <line x1="0" x2="100%" y1={height - 0.5} y2={height - 0.5} stroke="var(--state-ok-border)" />
          </svg>

          <div className="forest-col forest-reading">
            {data.rows.map((r) => (
              <div key={r.termId}>{SIDE_TEXT[sideOf(main(r))][locale]}</div>
            ))}
          </div>
        </div>
      </section>

      <section>
        <div className="sheet-header" style={{ marginBottom: 4 }}>
          <h2 className="sheet-title">{tx("Values", "القيم التفصيلية")}</h2>
          {hasBoth && (
            <div className="tabs" role="group" aria-label={tx("Standard error type", "نوع الخطأ المعياري")}>
              <button type="button" className="tab-btn" aria-pressed={useRobust} onClick={() => setUseRobust(true)}>
                {tx(`Standard error: ${robustLabel}`, `خطأ معياري ${robustLabel}`)}
              </button>
              <button type="button" className="tab-btn" aria-pressed={!useRobust} onClick={() => setUseRobust(false)}>
                {tx("Conventional", "خطأ معياري تقليدي")}
              </button>
            </div>
          )}
        </div>
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>{tx("Scale", "البُعد")}</th>
                <th>{tx("Coefficient", "المعامل")}</th>
                <th>{tx("Standard error", "الخطأ المعياري")}</th>
                <th>{interval}</th>
                <th>{tx("p value", "قيمة p")}</th>
                <th>{tx("p after Holm", "قيمة p بعد تصحيح Holm")}</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((r) => {
                const e = pickEstimate(r);
                return (
                  <tr key={r.termId}>
                    <td>
                      <strong>
                        {r.hypothesis && <Mixed className="hyp-code">{r.hypothesis}</Mixed>}
                        <InOrder>{r.label}</InOrder>
                      </strong>
                    </td>
                    <td className="tabular">
                      <bdi dir="ltr">{formatNumber(e.est, 3)}</bdi>
                    </td>
                    <td className="tabular">{e.se === null ? "NA" : formatNumber(e.se, 3)}</td>
                    <td className="tabular">
                      <bdi dir="ltr">
                        [{formatNumber(e.lo, 3)}, {formatNumber(e.hi, 3)}]
                      </bdi>
                    </td>
                    <td className="tabular">
                      <bdi dir="ltr">{formatP(e.p)}</bdi>
                    </td>
                    <td className="tabular">
                      <bdi dir="ltr">{formatP(e.pHolm)}</bdi>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="sheet-meta" style={{ marginTop: 8 }}>
          {data.sampleN && tx(`Sample size: ${data.sampleN}.`, `حجم العيّنة: ${data.sampleN}.`)}{" "}
          {data.missing.length > 0 &&
            tx(`No estimate in this file for: ${data.missing.join(", ")}.`, `بلا تقدير في هذا الملف: ${data.missing.join("، ")}.`)}
        </p>
      </section>
    </>
  );
};
