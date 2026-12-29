import React, { useId, useState } from "react";
import { Mixed } from "./Mixed";
import { ColumnOptions } from "./ColumnOptions";
import { useI18n } from "../i18n";
import { analysisName, explainError } from "../i18n/dataAnalysis";
import { sheetDesignText } from "../i18n/sheetDesign";
import { studyDesignText } from "../i18n/studyDesign";
import type { AnalysisKind, Chance, DatasetSummary, Design, Preparation, Rows } from "../types/dataAnalysis";
import { fileColumnNames, fileColumns } from "../views/analysisChoices";
import { numberOf } from "../views/repeat";
import { saysOtherwise, type SheetSays } from "../views/sheetDesign";
import { NEEDS, fitOf, remedyFor, sayChance, sayDesign } from "../views/studyDesign";

const ALL: Rows[] = ["apart", "pairs", "times", "places"];
/** Chosen in the list of columns when none of them says it. An empty value means that nothing is chosen yet. */
const NONE = "none";
/** More answers than this make no groups that somebody formed. */
const MOST_GROUPS = 20;
/** Factors of one experiment. */
const MOST_COLUMNS = 4;

type Save = (design: Design | undefined) => Promise<unknown>;

/** With two people in one row the columns of the file stand there twice, under other keys. The answer names those of the file. */
const columnsOfFile = (data: DatasetSummary) => fileColumns({ ...data, columns: data.joined?.before ?? data.columns });

/** Whether chance decided who came into which group, and which columns hold those groups. */
const ChanceQuestion: React.FC<{ data: DatasetSummary; decided: boolean | null; groups: string[]; onChange: (decided: boolean, groups: string[]) => void }> = ({ data, decided, groups, onChange }) => {
  const { locale } = useI18n();
  const { choose, noUnit, chance: t } = studyDesignText[locale];
  const name = useId();
  const columns = columnsOfFile(data).filter((c) => (c.distinct > 1 && c.distinct <= MOST_GROUPS) || groups.includes(c.key));
  const lists = groups[0] === NONE || groups.length >= MOST_COLUMNS ? groups : [...groups, ""];
  return (
    <>
      <div role="radiogroup" aria-label={t.title}>
        <p className="field-label">{t.title}</p>
        <p className="sheet-meta">{t.hint}</p>
        {[true, false].map((said) => (
          <label key={String(said)} className="da-check">
            <input type="radio" name={name} checked={decided === said} onChange={() => onChange(said, groups)} />
            <span>
              {(said ? t.yes : t.no)[0]}
              <span className="sheet-meta"> {(said ? t.yes : t.no)[1]}</span>
            </span>
          </label>
        ))}
      </div>
      {decided &&
        lists.map((key, i) => (
          <label key={i} className="da-field">
            <span className="field-label">{i === 0 ? t.column : t.another}</span>
            <select
              className="select"
              value={key}
              onChange={({ target: { value } }) => onChange(true, value === NONE ? [NONE] : groups.map((k, at) => (at === i ? value : k)).concat(i === groups.length ? [value] : []).filter(Boolean))}
            >
              <option value="">{i === 0 ? choose : t.none}</option>
              <ColumnOptions columns={columns.filter((c) => c.key === key || !groups.includes(c.key))} />
              {i === 0 && <option value={NONE}>{noUnit}</option>}
            </select>
            {key === NONE && <span className="sheet-meta">{t.noColumn}</span>}
          </label>
        ))}
    </>
  );
};

/** What the sheet for the answers said of the people. One press takes it over, and what does not fit the file stands beside it. */
const FromSheet: React.FC<{ says: SheetSays; busy: boolean; onTake: (design: Design) => void }> = ({ says: { offers, role, conflicts }, busy, onTake }) => {
  const { locale } = useI18n();
  const t = sheetDesignText[locale];
  return (
    <div className={`callout ${conflicts.length > 0 ? "callout-warn" : "callout-info"}`} data-from="sheet">
      <div className="callout-lines">
        {offers.length > 0 && <p><strong>{t.title}</strong></p>}
        {offers.map((o) => (
          <p key={o.rows}>
            {t.says[o.rows](o.name)} {o.rows === "pairs" && role && t.role(role.name, role.people)}
          </p>
        ))}
        {conflicts.map((c) => <p key={c.code + c.name}>{t.conflict(c)}</p>)}
        {offers.length > 1 && <p>{t.two}</p>}
        {offers.length > 0 && (
          <>
            <div className="row-wrap">
              {offers.map((o) => (
                <button key={o.rows} type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={() => onTake({ rows: o.rows, unit: o.unit })}>
                  {t.take[o.rows]}
                </button>
              ))}
            </div>
            <p className="sheet-meta">{t.confirm}</p>
          </>
        )}
      </div>
    </div>
  );
};

/**
 * How the answers were collected, asked once for a file. What the file shows is offered beside the question and is never
 * taken for the answer.
 */
export const DesignQuestion: React.FC<{ data: DatasetSummary; preparation: Preparation; busy: boolean; onSave: Save; /** Leads to the step that puts two people in one row. */ onJoin?: () => void; /** What the sheet for the answers said of the people. */ says?: SheetSays | null }> = ({ data, preparation, busy, onSave, onJoin, says = null }) => {
  const { locale } = useI18n();
  const t = studyDesignText[locale];
  const n = locale === "ar" ? 1 : 0;
  const name = useId();
  const saved = preparation.design;
  const [open, setOpen] = useState(!saved);
  const [rows, setRows] = useState<Rows | null>(saved?.rows ?? null);
  const [unit, setUnit] = useState(saved ? saved.unit ?? NONE : "");
  const [decided, setDecided] = useState<boolean | null>(saved?.chance?.decided ?? null);
  const [groups, setGroups] = useState<string[]>(saved?.chance?.decided ? saved.chance.groups ?? [NONE] : []);
  const [error, setError] = useState<unknown>(null);
  const nameOf = (key: string) => data.columns.find((c) => c.key === key)?.name ?? fileColumnNames(data)[Number(numberOf(key)) - 1] ?? key;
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
      setDecided(null);
      setGroups([]);
    }
  };
  const chance: Chance | null = decided === null ? null : { decided, groups: decided && groups[0] !== NONE ? groups : null };
  /** Groups of chance without their column are half an answer. */
  const halfSaid = chance?.groups?.length === 0;
  const record = data.design;
  /** Two people in one row settle how the rows go together, until they are taken apart again. */
  const locked = Boolean(saved && data.joined);
  if (saved && record && !open)
    return (
      <div className="stack">
        <p>{sayDesign(record, Boolean(data.joined))![n]}</p>
        {record.unit !== null && !data.joined && <p className="sheet-meta">{record.shared > 0 ? t.shared(record.shared, data.rows, record.units) : t.nobody(record.unit)}</p>}
        {record.unit === null && record.rows !== "apart" && <p className="sheet-meta">{t.noUnitHint}</p>}
        {saysOtherwise(says, saved) && (
          <div className="callout callout-warn" data-from="sheet">
            <div className="callout-lines">
              <p>{sheetDesignText[locale].otherwise} {says!.offers.map((o) => sheetDesignText[locale].says[o.rows](o.name)).join(" ")}</p>
            </div>
          </div>
        )}
        {saved.chance ? (
          <p>{sayChance({ ...saved.chance, groups: saved.chance.groups && saved.chance.groups.map(nameOf) })[n]}</p>
        ) : (
          <p className="sheet-meta">{t.chance.unsaid}</p>
        )}
        <div className="row-wrap">
          {onJoin && !data.joined && record.shared > 0 && (record.rows === "pairs" || record.rows === "times") && (
            <button type="button" className="btn btn-sm" disabled={busy} onClick={onJoin}>
              {t.toJoin}
            </button>
          )}
          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => setOpen(true)}>
            {data.joined ? t.chance.change : t.change}
          </button>
        </div>
      </div>
    );
  return (
    <div className="stack">
      {!locked && (
        <>
          <p className="sheet-meta">{t.hint}</p>
          {says && !saved && says.offers.length + says.conflicts.length > 0 && <FromSheet says={says} busy={busy || halfSaid} onTake={(design) => save({ ...design, ...(chance && { chance }) })} />}
          {sign && !says?.offers.some((o) => o.unit === sign) && <p className="callout callout-info">{t.sign(nameOf(sign))}</p>}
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
        </>
      )}
      {rows && (
        <ChanceQuestion
          data={data}
          decided={decided}
          groups={groups}
          onChange={(said, chosen) => {
            setDecided(said);
            setGroups(chosen);
          }}
        />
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
          disabled={busy || !rows || (rows !== "apart" && unit === "") || halfSaid || (locked && !chance)}
          onClick={() => rows && save({ rows, unit: rows === "apart" || unit === NONE ? null : unit, ...(chance && { chance }) })}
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
                setDecided(saved.chance?.decided ?? null);
                setGroups(saved.chance?.decided ? saved.chance.groups ?? [NONE] : []);
                setError(null);
                setOpen(false);
              }}
            >
              {t.keep}
            </button>
            {!locked && (
              <button type="button" className="btn" disabled={busy} onClick={() => save(undefined)}>
                {t.forget}
              </button>
            )}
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
