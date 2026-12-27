import React, { useId, useState } from "react";
import { Mixed } from "./Mixed";
import { ColumnOptions } from "./ColumnOptions";
import { useI18n } from "../i18n";
import { analysisName, explainError } from "../i18n/dataAnalysis";
import { studyDesignText } from "../i18n/studyDesign";
import type { AnalysisKind, DatasetSummary, Design, Preparation, Rows } from "../types/dataAnalysis";
import { fileColumns } from "../views/analysisChoices";
import { NEEDS, fitOf, remedyFor, sayDesign } from "../views/studyDesign";

const ALL: Rows[] = ["apart", "pairs", "times", "places"];
/** Chosen in the list of columns when none of them says it. An empty value means that nothing is chosen yet. */
const NONE = "none";

type Save = (design: Design | undefined) => Promise<unknown>;

/**
 * How the answers were collected, asked once for a file. What the file shows is offered beside the question and is never
 * taken for the answer.
 */
export const DesignQuestion: React.FC<{ data: DatasetSummary; preparation: Preparation; busy: boolean; onSave: Save; /** Leads to the step that puts two people in one row. */ onJoin?: () => void }> = ({ data, preparation, busy, onSave, onJoin }) => {
  const { locale } = useI18n();
  const t = studyDesignText[locale];
  const n = locale === "ar" ? 1 : 0;
  const name = useId();
  const saved = preparation.design;
  const [open, setOpen] = useState(!saved);
  const [rows, setRows] = useState<Rows | null>(saved?.rows ?? null);
  const [unit, setUnit] = useState(saved ? saved.unit ?? NONE : "");
  const [error, setError] = useState<unknown>(null);
  const nameOf = (key: string) => data.columns.find((c) => c.key === key)?.name ?? key;
  const units = fileColumns(data).filter((c) => c.distinct > 1 && c.distinct < c.valid);
  const sign = saved ? undefined : data.designSign?.unit;

  const save = async (design: Design | undefined) => {
    const problem = await onSave(design);
    setError(problem);
    if (problem !== null) return;
    setOpen(!design);
    if (!design) {
      setRows(null);
      setUnit("");
    }
  };
  const record = data.design;
  if (saved && record && !open)
    return (
      <div className="stack">
        <p>{sayDesign(record, Boolean(data.joined))![n]}</p>
        {record.unit !== null && !data.joined && <p className="sheet-meta">{record.shared > 0 ? t.shared(record.shared, data.rows, record.units) : t.nobody(record.unit)}</p>}
        {record.unit === null && record.rows !== "apart" && <p className="sheet-meta">{t.noUnitHint}</p>}
        {!data.joined && (
          <div className="row-wrap">
            {onJoin && record.shared > 0 && (record.rows === "pairs" || record.rows === "times") && (
              <button type="button" className="btn btn-sm" disabled={busy} onClick={onJoin}>
                {t.toJoin}
              </button>
            )}
            <button type="button" className="btn btn-sm" disabled={busy} onClick={() => setOpen(true)}>
              {t.change}
            </button>
          </div>
        )}
      </div>
    );
  return (
    <div className="stack">
      <p className="sheet-meta">{t.hint}</p>
      {sign && <p className="callout callout-info">{t.sign(nameOf(sign))}</p>}
      <div role="radiogroup" aria-label={t.title}>
        {ALL.map((r) => (
          <label key={r} className="da-check">
            <input
              type="radio"
              name={name}
              checked={rows === r}
              onChange={() => {
                setRows(r);
                // The column that gave the sign is a good place to begin. The person still saves it.
                if (r !== "apart" && unit === "" && sign && units.some((c) => c.key === sign)) setUnit(sign);
              }}
            />
            <span>
              {t.rows[r][0]}
              <span className="sheet-meta"> {t.rows[r][1]}</span>
            </span>
          </label>
        ))}
      </div>
      {rows && rows !== "apart" && (
        <label className="da-field">
          <span className="field-label">{t.unit[rows]}</span>
          <select className="select" value={unit} onChange={(e) => setUnit(e.target.value)}>
            <option value="">{t.choose}</option>
            <ColumnOptions columns={units} />
            <option value={NONE}>{t.noUnit}</option>
          </select>
          {unit === NONE && <span className="sheet-meta">{t.noUnitHint}</span>}
        </label>
      )}
      {error !== null && (
        <p className="callout callout-err" role="alert">
          {explainError(error, locale)}
        </p>
      )}
      <div className="row-wrap">
        <button
          type="button"
          className="btn"
          disabled={busy || !rows || (rows !== "apart" && unit === "")}
          onClick={() => rows && save({ rows, unit: rows === "apart" || unit === NONE ? null : unit })}
        >
          {t.save}
        </button>
        {saved && (
          <>
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => {
                setRows(saved.rows);
                setUnit(saved.unit ?? NONE);
                setError(null);
                setOpen(false);
              }}
            >
              {t.keep}
            </button>
            <button type="button" className="btn" disabled={busy} onClick={() => save(undefined)}>
              {t.forget}
            </button>
          </>
        )}
      </div>
    </div>
  );
};

/** Said before an analysis runs, when the way the answers were collected does not suit it. */
export const DesignFit: React.FC<{
  data: DatasetSummary;
  preparation: Preparation;
  asked: { kind: AnalysisKind; group?: string; second?: string };
  onJoin: () => void;
  /** Goes on with "People inside places". `unit`: the column of the places. */
  onNested: (unit: string | null) => void;
}> = ({ data, preparation: { design }, asked, onJoin, onNested }) => {
  const { locale } = useI18n();
  const t = studyDesignText[locale];
  const n = locale === "ar" ? 1 : 0;
  const fit = fitOf(data, design, asked);
  if (!design || !data.design || (fit !== "places" && fit !== "unfit")) return null;
  const { nested } = NEEDS[asked.kind];
  return (
    <div className="callout callout-warn" role="status">
      <div className="callout-lines">
        <p>
          {t[fit]} <Mixed>{remedyFor(asked.kind, data.design, analysisName)[n]}</Mixed>
        </p>
        <div className="row-wrap">
          {fit === "unfit" && design.unit !== null && (
            <button type="button" className="btn btn-sm" onClick={onJoin}>
              {t.toJoin}
            </button>
          )}
          {nested && (
            <button type="button" className="btn btn-sm" onClick={() => onNested(design.unit)}>
              {t.useNested}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
