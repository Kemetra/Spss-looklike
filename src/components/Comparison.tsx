import React, { useMemo } from "react";
import { useI18n } from "../i18n";
import { repeatText } from "../i18n/repeat";
import { inOnePiece, listInOrder, setText, useLook } from "../look";
import { InOrder, Mixed } from "./Mixed";
import { TableScroll } from "./TableScroll";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { buildReport } from "../views/analysisReport";
import { changedTables } from "../views/compareResults";
import { renamed, sameNumbers, type Renames } from "../views/repeat";
import { useThesisNames } from "../views/thesisFiles";
import { reportWith, sayIn, translated } from "../views/thesisWords";

const NONE: Renames = {};

/** The old and the new numbers of one analysis, each cell beside its own. `names`: columns that have another name now. */
export const Comparison: React.FC<{ before: DataAnalysisResult; after: DataAnalysisResult; names?: Renames }> = ({ before, after, names = NONE }) => {
  const { locale } = useI18n();
  const t = repeatText[locale];
  const same = sameNumbers(before, after);
  const { words, terms } = useThesisNames();
  const look = useLook();
  const [was, is] = useMemo(
    () => [renamed(before, names), after].map((r) => reportWith(buildReport(translated(r, sayIn(words, locale)), locale), terms[locale])),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- The numbers in it are written as the look says.
    [before, after, names, words, terms, locale, look],
  );
  const tables = useMemo(() => changedTables(was, is), [was, is]);
  if (same) return <p>{t.identical}</p>;
  const said = was.paragraphs.join("\n") !== is.paragraphs.join("\n");
  return (
    <div className="stack">
      <p>{tables.length > 0 ? t.changed : t.tiny}</p>
      {before.rowsUsed !== after.rowsUsed && <p>{t.people(before.rowsUsed, after.rowsUsed)}</p>}
      {said && (
        <div className="cmp-said">
          {([[t.saidBefore, was.paragraphs], [t.saidNow, is.paragraphs]] as const).map(([title, lines]) => (
            <div key={title}>
              <h4 className="sheet-meta">{title}</h4>
              {lines.map((p) => (
                <p key={p}><InOrder>{setText(listInOrder(p, locale))}</InOrder></p>
              ))}
            </div>
          ))}
        </div>
      )}
      {tables.length > 0 && <p className="sheet-meta">{t.legend}</p>}
      {tables.map((table, n) => (
        <div key={n}>
          <h4 className="da-table-title">{table.title}</h4>
          <TableScroll name={table.title}>
            <table className="data-table result-table">
              <thead>
                <tr>
                  {table.headers.map((h, i) => (
                    <th key={i} scope="col">
                      <Mixed>{h}</Mixed>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {table.rows.map((row, i) => (
                  <tr key={i}>
                    <th scope="row">
                      <Mixed>{row.label}</Mixed>
                    </th>
                    {row.cells.map((c, j) => (
                      <td key={j} className="tabular">
                        {c.before === c.after ? (
                          <bdi dir="ltr">{c.after && inOnePiece(c.after)}</bdi>
                        ) : (
                          <>
                            {/* The words are for people who hear the page. */}
                            <span className="cmp-old">
                              <span className="sr-only">{t.old} </span>
                              <bdi dir={c.before === null ? undefined : "ltr"}>{c.before === null ? t.absent : inOnePiece(c.before)}</bdi>
                            </span>
                            <span className="cmp-new">
                              <span className="sr-only">{t.now} </span>
                              <bdi dir={c.after === null ? undefined : "ltr"}>{c.after === null ? t.absent : inOnePiece(c.after)}</bdi>
                            </span>
                          </>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        </div>
      ))}
    </div>
  );
};
