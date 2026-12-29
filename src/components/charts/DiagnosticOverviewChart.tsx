import React, { useMemo } from "react";
import type { ParsedTable } from "../../types/domain";
import { useI18n } from "../../i18n";
import { fileLabel } from "../../study/names";
import { EvidenceTable } from "../EvidenceTable";
import { ChartFrame } from "./ChartFrame";
import { MOST_PANELS, dotPanels, panelsHeight } from "./panels";

export const DiagnosticOverviewChart: React.FC<{
  table: ParsedTable;
  /** Turns a scale code from the file into the name the study gives it. */
  nameOf?: (code: string) => string;
  onTraceSource?: () => void;
}> = ({ table, nameOf = (code) => code, onTraceSource }) => {
  const { locale, tx } = useI18n();
  const { labels, seriesCols, left } = useMemo(() => {
    const labelIdx = 0;
    const numbers = table.headers
      .map((h, i) => ({ name: h, idx: i }))
      .filter((c) => c.idx !== labelIdx && table.rows.some((r) => r[c.idx]?.numeric !== null && r[c.idx]?.numeric !== undefined));
    // Counts, degrees of freedom and the numbers of steps are read in the table. The caption names them.
    const isCount = (name: string) => name.startsWith("n_") || name === "df" || name.includes("step");
    const candidateCols = numbers.filter((c) => !isCount(c.name.toLowerCase()));
    const drawn = candidateCols.slice(0, MOST_PANELS);

    const lbls = table.rows.map((r) => {
      const a = nameOf(r[0]?.raw ?? "");
      const b = table.headers[1]?.toLowerCase().includes("pair") || table.headers[1]?.toLowerCase().includes("step")
        ? ` / ${nameOf(r[1]?.raw ?? "")}`
        : "";
      return `${a}${b}`;
    });
    return { labels: lbls, seriesCols: drawn, left: numbers.filter((c) => !drawn.includes(c)).map((c) => c.name) };
  }, [table, nameOf]);

  const option = useMemo(
    () => dotPanels(labels, [""], seriesCols.map((col) => ({ name: col.name, values: [table.rows.map((r) => (r[col.idx]?.isNa ? null : (r[col.idx]?.numeric ?? null)))] }))),
    [labels, seriesCols, table.rows],
  );

  if (seriesCols.length === 0) return <EvidenceTable table={table} onInspectSource={onTraceSource} />;

  const titleMap: Record<string, string> = {
    diagnostics: tx("Missing values and diagnostics", "القيم المفقودة والفحوص"),
    invariance: tx("Invariance steps", "خطوات ثبات القياس"),
    htmt2: tx("Overlap between scales (HTMT2)", "تداخل الأبعاد HTMT2"),
    nested_steps: tx("Step-by-step comparison", "المقارنة خطوة بخطوة"),
  };

  return (
    <ChartFrame
      title={titleMap[table.schemaKind] ?? fileLabel(table.relativePath, locale)}
      sourcePath={table.relativePath}
      option={option}
      height={panelsHeight(seriesCols.length, labels)}
      table={table}
      caveat={[
        tx(
          "Missing values stay blank, not zero. Each number has its own axis, which begins near its lowest value and not at zero. No cutoff lines are drawn: judge the numbers by your study's own criteria.",
          "القيم المفقودة تبقى فارغة ولا تُرسم صفرًا. لكل رقم محوره، ويبدأ قرب أقل قيمة وليس من الصفر. لا نرسم حدود قبول، فاحكم على الأرقام بمعايير دراستك.",
        ),
        ...(left.length > 0 ? [tx(`Only in the table: ${left.join(", ")}.`, `في الجدول فقط: ${left.join("، ")}.`)] : []),
      ].join(" ")}
      onTraceSource={onTraceSource}
    />
  );
};
