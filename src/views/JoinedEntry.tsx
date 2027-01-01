import React, { useEffect, useMemo, useRef, useState } from "react";
import { PencilLine, RotateCcw } from "lucide-react";
import { CopyWith, useAlong } from "../components/CopyPart";
import { InOrder, Mixed } from "../components/Mixed";
import { NumberRoad } from "../components/NumberRoad";
import { NumberAt, ReportBody } from "../components/ReportBody";
import { ReportFigures } from "../components/ReportFigures";
import { useI18n } from "../i18n";
import { joinedText } from "../i18n/joined";
import { thesisMapText } from "../i18n/thesisMap";
import { setText } from "../look";
import type { AnalysisReport, CellSource, JoinedRecord, ReportFigure } from "../types/dataAnalysis";
import { useDataToday } from "./filesNow";
import { isTable, movedIn, type Moved } from "./joinedFit";
import { titleOf } from "./outputExport";
import type { AnalysisItem, OutputItem } from "./outputs";
import { useItemsShown } from "./thesisFiles";

interface Shown {
  number: string;
  at: CellSource;
}

/** More axes than this have names that cannot be read at half the width. */
const MANY = 6;

/** What such a table says before its rows: how it was made, and for two versions of a model what is different in them, with both drawings side by side. */
export const JoinedTop: React.FC<{ lead: string[]; figures?: ReportFigure[]; tools?: boolean }> = ({ lead, figures, tools }) => {
  const { locale } = useI18n();
  const beside = figures?.map((f) => (f.type === "structure" ? { ...f, narrow: true } : f));
  return (
    <>
      {lead.map((p) => (
        <p key={p}><InOrder>{setText(p)}</InOrder></p>
      ))}
      {beside && (
        <>
          <div className={`join-models${beside.some((f) => f.type === "structure" && f.constructs.length > MANY) ? " is-large" : ""}`}>
            <ReportFigures figures={beside} tools={tools} />
          </div>
          <p className="sheet-meta">{joinedText[locale].models.decide}</p>
        </>
      )}
    </>
  );
};

/** A table that was put together, on its page in the output: the way from each number to its result, and what became of these results since. */
export const JoinedEntry: React.FC<{
  item: AnalysisItem;
  items: OutputItem[];
  report: AnalysisReport;
  tableId: (index: number) => string;
  onEdit: () => void;
  onRenew: () => void;
  /** Opens a result, at one of its tables when that is named. */
  onShow: (id: string, table?: string) => void;
  onCode: (id: string) => void;
  /** What a file says under this table, such as that its numbers are old. */
  beside?: string;
}> = ({ item, items, report, tableId, onEdit, onRenew, onShow, onCode, beside }) => {
  const { locale } = useI18n();
  const t = joinedText[locale];
  const [shown, setShown] = useState<Shown | null>(null);
  const { old } = useDataToday();
  const named = useItemsShown(items);
  const record = isTable(item) ? item.result.joined : null;
  const moved = useMemo(() => (record ? movedIn(record, items) : new Map<string, Moved>()), [record, items]);
  const road = useRef<HTMLDivElement | null>(null);
  const along = useAlong(report, report.footnotes, beside);
  useEffect(() => {
    if (shown) road.current?.scrollIntoView?.({ block: "nearest" });
  }, [shown]);
  if (!record) return null;

  const names = new Map(record.sources.map((s, i) => [s.id, report.how?.[i]?.[0] ?? s.name ?? ""]));
  const listed = (which: JoinedRecord["sources"]) => which.map((s) => (locale === "ar" ? `«${names.get(s.id)}»` : `“${names.get(s.id)}”`)).join(locale === "ar" ? "، " : ", ");
  const said = (what: Moved | "old") => listed(record.sources.filter((s) => (what === "old" ? old.some((o) => o.id === s.id) : moved.get(s.id) === what)));
  const source = shown && record.sources.find((s) => s.id === shown.at.item);
  const live = source && named.find((i): i is AnalysisItem => i.id === source.id && i.kind === "analysis");
  const lead = report.paragraphs.filter((p) => !report.cautions?.includes(p));
  // Newer numbers have words of their own above the table, so the note under it does not say them again here.
  const newer = `${t.changed(listed(record.sources.filter((s) => record.changed?.includes(s.id))))} `;
  const tables = report.tables.map((x) => ({ ...x, note: x.note?.replace(newer, "") }));
  // What a result warns of stands under the table that has its numbers, before the other notes.
  const notes = [...(report.cautions ?? []).slice(record.changed?.length ? 1 : 0), ...report.footnotes];

  return (
    <>
      {[said("new") && t.changed(said("new")), said("other") && t.other(said("other")), said("gone") && t.gone(said("gone")), said("old") && t.old(said("old"))].filter(Boolean).map((words, i) => (
        <div key={words} className="callout callout-warn">
          <p>{words}</p>
          {i === 0 && said("new") && (
            <button type="button" className="btn btn-sm" onClick={onRenew}>
              <RotateCcw size={15} aria-hidden="true" />
              {t.take}
            </button>
          )}
        </div>
      ))}
      <div>
        <button type="button" className="btn btn-sm" onClick={onEdit}>
          <PencilLine size={15} aria-hidden="true" />
          {t.edit}
        </button>
      </div>
      <NumberAt.Provider value={{ at: shown?.at ?? null, show: (number, at) => setShown(JSON.stringify(at) === JSON.stringify(shown?.at) ? null : { number, at }) }}>
        <CopyWith.Provider value={along}>
          <ReportBody report={{ ...report, tables, footnotes: notes }} tableId={tableId} top={<JoinedTop lead={lead} figures={report.figures} />} />
        </CopyWith.Provider>
      </NumberAt.Provider>
      <div ref={road}>
        {shown && source && live && (
          <NumberRoad number={shown.number} place={{ itemId: source.id, table: shown.at.table, row: shown.at.row, column: shown.at.column, at: [0, 0] }} about={null} item={{ ...live, result: source.result }} onTable={() => onShow(source.id, shown.at.table)} onCode={() => onCode(source.id)} />
        )}
        {shown && source && !live && (
          <p className="callout">
            <Mixed>{`${shown.at.table}: ${thesisMapText[locale].results.place(shown.at.row, shown.at.column)}`}</Mixed> {t.gone(names.get(source.id) ?? "")}
          </p>
        )}
      </div>
      <section aria-label={t.sources}>
        <h3>{t.sources}</h3>
        <p className="sheet-meta">{t.sourceHint}</p>
        <ul>
          {record.sources.map((s) => {
            const there = named.find((i) => i.id === s.id);
            return (
              <li key={s.id}>
                {there ? (
                  <button type="button" className="link" onClick={() => onShow(s.id)}>
                    <Mixed>{titleOf(there, locale)}</Mixed>
                  </button>
                ) : (
                  <Mixed>{names.get(s.id)}</Mixed>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    </>
  );
};
