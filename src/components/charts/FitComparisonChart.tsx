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
  const estIdx = idx(table.headers, "estimator");
  const admIdx = idx(table.headers, "admissible");

  const { option, height } = useMemo(() => {
    // One row of the drawing for each model. When a file has a model twice with the same type, nothing says which of its rows belong together, so each has a
    // row of its own, with its estimator.
    const typeOf = (r: ParsedTable["rows"][number]) => r[ftIdx]?.raw || tx("type not given", "النوع غير مذكور");
    const nameOf = (r: ParsedTable["rows"][number]) => r[mIdx < 0 ? 0 : mIdx]?.raw ?? "";
    const keys = table.rows.map((r) => JSON.stringify([nameOf(r), typeOf(r)]));
    const repeated = new Set(table.rows.filter((_, i) => keys.indexOf(keys[i]) !== i).map(nameOf));
    const models: { name: string; own: boolean; notAcceptable: boolean; byType: Map<string, ParsedTable["rows"][number]> }[] = [];
    const types: string[] = [];
    for (const r of table.rows) {
      const own = repeated.has(nameOf(r));
      const name = [nameOf(r), own && r[estIdx]?.raw].filter(Boolean).join(", ");
      if (!types.includes(typeOf(r))) types.push(typeOf(r));
      let model = own ? undefined : models.find((m) => !m.own && m.name === name);
      if (!model) models.push((model = { name, own, notAcceptable: false, byType: new Map() }));
      model.byType.set(typeOf(r), r);
      if (r[admIdx]?.raw.toUpperCase() === "FALSE") model.notAcceptable = true;
    }
    const pick = (metricIdx: number) => types.map((type) => models.map((m) => m.byType.get(type)?.[metricIdx]?.numeric ?? null));
    const labels = models.map((m, i) => {
      const before = models.slice(0, i).filter((x) => x.name === m.name).length;
      const name = before > 0 ? `${m.name} (${before + 1})` : m.name;
      return m.notAcceptable ? `${name}\n(${tx("not acceptable", "غير مقبول")})` : name;
    });
    const panels = [
      { name: tx("CFI (higher is a better fit)", "CFI (الأعلى مطابقة أفضل)"), values: pick(cfiIdx), usual: [0.8, 1] as [number, number] },
      { name: tx("RMSEA (lower is a better fit)", "RMSEA (الأقل مطابقة أفضل)"), values: pick(rmseaIdx), usual: [0, 0.12] as [number, number] },
    ].filter((p) => p.values.flat().some((v) => v !== null));
    return { option: dotPanels(labels, types, panels), height: panelsHeight(panels.length, labels, types) };
  }, [table, mIdx, ftIdx, cfiIdx, rmseaIdx, estIdx, admIdx, tx]);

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
