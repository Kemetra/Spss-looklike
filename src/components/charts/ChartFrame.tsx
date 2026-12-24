import React, { useEffect, useRef, useState } from "react";
import * as echarts from "echarts";
import type { ParsedTable } from "../../types/domain";
import { EvidenceTable } from "../EvidenceTable";
import { useI18n } from "../../i18n";

export const ChartFrame: React.FC<{
  title: string;
  subtitle: string;
  sourcePath: string;
  option: echarts.EChartsOption;
  table: ParsedTable;
  caveat: string;
  onTraceSource?: () => void;
}> = ({ title, subtitle, sourcePath, option, table, caveat, onTraceSource }) => {
  const { t } = useI18n();
  const [mode, setMode] = useState<"chart" | "table">("chart");
  const containerRef = useRef<HTMLDivElement | null>(null);
  const instanceRef = useRef<echarts.ECharts | null>(null);

  useEffect(() => {
    if (mode !== "chart" || !containerRef.current) return;
    const chart = echarts.init(containerRef.current, undefined, { renderer: "svg" });
    instanceRef.current = chart;
    chart.setOption(option);

    const observer = new ResizeObserver(() => {
      chart.resize();
    });
    observer.observe(containerRef.current);

    return () => {
      observer.disconnect();
      chart.dispose();
      instanceRef.current = null;
    };
  }, [mode, option]);

  return (
    <div className="chart-frame">
      <div className="row-wrap" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
        <div>
          <h3 className="sheet-title">{title}</h3>
          <div className="sheet-meta" style={{ marginTop: 2 }}>
            {subtitle} · Source: <span className="mono">{sourcePath}</span>
          </div>
        </div>
        <div className="tabs" role="tablist" aria-label={`Display mode for ${title}`}>
          <button
            type="button"
            role="tab"
            className="tab-btn"
            aria-selected={mode === "chart"}
            onClick={() => setMode("chart")}
          >
            {t.results.chartToggle}
          </button>
          <button
            type="button"
            role="tab"
            className="tab-btn"
            aria-selected={mode === "table"}
            onClick={() => setMode("table")}
          >
            {t.results.tableToggle}
          </button>
        </div>
      </div>

      {mode === "chart" ? (
        <div
          ref={containerRef}
          className="chart-canvas"
          role="img"
          aria-label={`${title}. ${caveat}. Switch to Table View for exact tabular values.`}
        />
      ) : (
        <EvidenceTable table={table} onInspectSource={onTraceSource} />
      )}

      <div className="sheet-meta" style={{ borderTop: "1px solid var(--border-subtle)", paddingTop: 8 }}>
        <strong>Method note:</strong> {caveat}
      </div>
    </div>
  );
};
