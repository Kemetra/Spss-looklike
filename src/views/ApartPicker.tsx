import React, { useEffect, useState } from "react";
import { Rows3 } from "lucide-react";
import { api } from "../api/client";
import { ColumnOptions } from "../components/ColumnOptions";
import { Mixed } from "../components/Mixed";
import { useI18n } from "../i18n";
import { apartText } from "../i18n/apart";
import { explainError } from "../i18n/dataAnalysis";
import type { DataColumn, DatasetSummary, GroupApart } from "../types/dataAnalysis";
import { categoryColumns } from "./analysisChoices";
import { keysOf } from "./repeat";
import type { useDataAnalysis } from "./useDataAnalysis";

/** A group of one has nothing that can be calculated. */
const FEWEST = 2;

type Session = ReturnType<typeof useDataAnalysis>;
interface Run {
  of: number;
  outcomes: { text: string; error: unknown }[];
}

/** Columns whose groups can each have the analysis for themselves: none that the analysis itself uses. */
export function columnsApart(data: DatasetSummary, { request, preparation }: Pick<Session, "request" | "preparation">): DataColumn[] {
  const used = request ? keysOf(request, preparation) : new Set<string>();
  return categoryColumns(data.columns).filter((c) => !used.has(c.key));
}

/** The analysis of the form for each group of a column. Closed until someone needs it, and it changes nothing in the form. */
export const ApartPicker: React.FC<{ session: Session; onShowOutputs: () => void }> = ({ session, onShowOutputs }) => {
  const { locale } = useI18n();
  const t = apartText[locale];
  const { data, request, busy, runGroups } = session;
  const [column, setColumn] = useState("");
  const asked = JSON.stringify([request, column]);
  const [found, setFound] = useState<{ asked: string; groups: GroupApart[]; error: unknown } | null>(null);
  const [run, setRun] = useState<(Run & { asked: string }) | null>(null);

  const columns = data ? columnsApart(data, session) : [];
  const isOffered = columns.some((c) => c.key === column);
  useEffect(() => {
    if (!request || !isOffered) return;
    let current = true;
    const settle = (groups: GroupApart[], error: unknown) => current && setFound({ asked, groups, error });
    api.groupsApart(request, column).then((groups) => settle(groups, null), (error: unknown) => settle([], error));
    return () => {
      current = false;
    };
    // `asked` holds the request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked, isOffered]);

  if (!data) return null;
  const now = found?.asked === asked && isOffered ? found : null;
  const ran = run?.asked === asked ? run : null;
  const ready = now?.groups.filter((g) => g.people >= FEWEST) ?? [];
  const small = now?.groups.filter((g) => g.people < FEWEST) ?? [];
  const comma = locale === "ar" ? "، " : ", ";
  const start = async () => {
    const outcomes: Run["outcomes"] = [];
    const tell = () => setRun({ asked, of: ready.length, outcomes: [...outcomes] });
    tell();
    await runGroups(column, ready.map((g) => g.text), (text, error) => {
      outcomes.push({ text, error });
      tell();
    });
  };
  const running = busy === "groups" && ran ? ready[ran.outcomes.length] : undefined;
  const refused = ran?.outcomes.filter((o) => o.error !== null) ?? [];

  return (
    <details className="an-more">
      <summary>
        {t.title} <span className="sheet-meta">{t.example}</span>
      </summary>
      <div className="stack">
        <p className="sheet-meta">{t.hint}</p>
        {data.joined ? (
          <p className="callout callout-info">{t.pairs}</p>
        ) : !request ? (
          <p className="sheet-meta">{t.first}</p>
        ) : columns.length === 0 ? (
          <p className="sheet-meta">{t.none}</p>
        ) : (
          <div className="da-field">
            <label className="field-label" htmlFor="da-apart">
              {t.column}
            </label>
            <select id="da-apart" className="select" value={isOffered ? column : ""} disabled={busy !== null} onChange={(e) => setColumn(e.target.value)}>
              <option value="">-</option>
              <ColumnOptions columns={columns} />
            </select>
          </div>
        )}
        {now?.error != null && (
          <p className="callout callout-err" role="alert">
            {explainError(now.error, locale)}
          </p>
        )}
        {now && now.groups.length > 0 && (
          <>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    {[t.head.group, t.head.people, t.head.answered].map((h) => (
                      <th key={h} scope="col" style={{ whiteSpace: "normal" }}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {now.groups.map((g) => (
                    <tr key={g.text}>
                      <th scope="row">
                        <Mixed>{g.text}</Mixed>
                      </th>
                      <td>{g.people}</td>
                      <td>{g.answered}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {small.length > 0 && <p>{t.tooSmall(small.map((g) => g.text).join(comma))}</p>}
            <p className="callout callout-warn">{t.caution}</p>
            {ready.length > 0 && (
              <div className="row-wrap">
                <button type="button" className="btn" onClick={start} disabled={busy !== null}>
                  <Rows3 size={15} aria-hidden="true" />
                  {t.run(ready.length)}
                </button>
              </div>
            )}
          </>
        )}
        {ran && (
          <div role="status">
            {running ? <p>{t.running(running.text)}</p> : null}
            {!running && (
              <p className="row-wrap">
                <span>{t.done(ran.outcomes.length - refused.length, ran.of)}</span>
                <button type="button" className="btn btn-sm" onClick={onShowOutputs}>
                  {t.open}
                </button>
              </p>
            )}
            {refused.length > 0 && (
              <>
                <p>{t.refused}</p>
                <ul>
                  {refused.map((o) => (
                    <li key={o.text}>
                      <Mixed>{o.text}</Mixed>: {explainError(o.error, locale)}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}
      </div>
    </details>
  );
};
