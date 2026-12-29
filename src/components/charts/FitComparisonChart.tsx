import React, { useMemo } from "react";
import type { ParsedTable } from "../../types/domain";
import { useI18n } from "../../i18n";
import { ChartFrame } from "./ChartFrame";
import { dotPanels, panelsHeight } from "./panels";
import { columnIndex as idx } from "./theme";

export const FitComparisonChart: React.FC<{ table: ParsedTable; onTraceSource?: () => void }> = ({
  table,
  onTraceSource,
}) => {
  const { tx } = useI18n();
  const mIdx = idx(table.headers, "model_id");
  const ftIdx = idx(table.headers, "fit_type");
  const cfiIdx = idx(table.headers, "cfi");
  const rmseaIdx = idx(table.headers, "rmsea");
  const admIdx = idx(table.headers, "admissible");

  const { option, height } = useMemo(() => {
    const models = Array.from(new Set(table.rows.map((r) => r[mIdx]?.raw ?? "")));
    // Every type that the file has, so that none is left out in silence.
    const types = Array.from(new Set(table.rows.map((r) => r[ftIdx]?.raw ?? "")));
    const pick = (metricIdx: number) =>
      types.map((type) => models.map((m) => table.rows.find((r) => (r[mIdx]?.raw ?? "") === m && (r[ftIdx]?.raw ?? "") === type)?.[metricIdx]?.numeric ?? null));
    const labels = models.map((m) =>
      table.rows.some((r) => r[mIdx]?.raw === m && r[admIdx]?.raw.toUpperCase() === "FALSE") ? `${m}\n(${tx("not acceptable", "غير مقبول")})` : m,
    );
    const panels = [
      { name: tx("CFI (higher is a better fit)", "CFI (الأعلى مطابقة أفضل)"), values: pick(cfiIdx), usual: [0.8, 1] as [number, number] },
      { name: tx("RMSEA (lower is a better fit)", "RMSEA (الأقل مطابقة أفضل)"), values: pick(rmseaIdx), usual: [0, 0.12] as [number, number] },
    ].filter((p) => p.values.flat().some((v) => v !== null));
    return { option: dotPanels(labels, types, panels), height: panelsHeight(panels.length, models.length, types.length) };
  }, [table, mIdx, ftIdx, cfiIdx, rmseaIdx, admIdx, tx]);

  return (
    <ChartFrame
      title={tx("Model fit: scaled and robust shown apart", "مطابقة النماذج (Scaled, Robust)")}
      subtitle={tx(`Sample size: ${table.sampleNSummary ?? "NA"}`, `حجم العيّنة: ${table.sampleNSummary ?? "NA"}`)}
      sourcePath={table.relativePath}
      option={option}
      height={height}
      table={table}
      caveat={tx(
        "No cutoff lines are drawn, because no cutoff suits every model. Unacceptable models stay visible with a label. The CFI axis starts at 0.80, or lower when a model lies below it.",
        "لا نرسم حدود قبول لأنها لا تناسب كل نموذج. النماذج غير المقبولة تبقى ظاهرة ومكتوبًا عليها ذلك. محور CFI يبدأ من 0.80، أو من أقل منها إذا كان أحد النماذج تحتها.",
      )}
      onTraceSource={onTraceSource}
    />
  );
};
