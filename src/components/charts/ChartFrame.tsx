import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import * as echarts from "echarts";
import { Download } from "lucide-react";
import type { ParsedTable } from "../../types/domain";
import { EvidenceTable } from "../EvidenceTable";
import { useI18n } from "../../i18n";
import { framedSvg } from "./chartExport";
import { CHART_TEXT } from "./theme";

/** The review state of the numbers being drawn, written into every saved picture. */
export const ChartStateNote = createContext<string | null>(null);

function sanitizeFilename(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 48) || "thesis_studio_chart";
}

function triggerDownload(url: string, filename: string) {
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
}

export const ChartFrame: React.FC<{
  title: string;
  subtitle?: string;
  sourcePath: string;
  option: echarts.EChartsOption;
  table: ParsedTable;
  caveat: string;
  /** Pixels; tall enough for one readable line per row. */
  height?: number;
  onTraceSource?: () => void;
}> = ({ title, subtitle, sourcePath, option, table, caveat, height, onTraceSource }) => {
  const { t, tx, dir } = useI18n();
  const stateNote = useContext(ChartStateNote);
  const [mode, setMode] = useState<"chart" | "table">("chart");
  const containerRef = useRef<HTMLDivElement | null>(null);
  const instanceRef = useRef<echarts.ECharts | null>(null);

  useEffect(() => {
    if (mode !== "chart" || !containerRef.current) return;
    const chart = echarts.init(containerRef.current, undefined, { renderer: "svg" });
    instanceRef.current = chart;
    chart.setOption({ textStyle: CHART_TEXT, ...option });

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

  const framed = () => {
    const chart = instanceRef.current;
    if (!chart) return null;
    return framedSvg(
      chart.getDataURL({ type: "svg", backgroundColor: "#ffffff" }),
      { width: chart.getWidth(), height: chart.getHeight() },
      {
        title,
        state: stateNote,
        notes: [[subtitle, caveat].filter(Boolean).join(" · "), `${tx("Source:", "المصدر:")} \u2066${sourcePath}\u2069`],
        dir,
      },
    );
  };

  const svgUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

  const handleExportSvg = () => {
    const picture = framed();
    if (picture) triggerDownload(svgUrl(picture.svg), `${sanitizeFilename(title)}.svg`);
  };

  const handleExportPng = () => {
    const picture = framed();
    if (!picture) return;
    const img = new Image();
    const scale = 3;
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = picture.width * scale;
      canvas.height = picture.height * scale;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      triggerDownload(canvas.toDataURL("image/png"), `${sanitizeFilename(title)}_3x.png`);
    };
    img.src = svgUrl(picture.svg);
  };

  return (
    <div className="chart-frame">
      <div className="row-wrap row-between" style={{ alignItems: "flex-start" }}>
        <div>
          <h3 className="sheet-title">{title}</h3>
          <div className="sheet-meta" style={{ marginTop: 2 }}>
            {subtitle && <>{subtitle} · </>}
            {tx("Source:", "المصدر:")} <span className="mono">{sourcePath}</span>
          </div>
        </div>
        <div className="row-wrap" style={{ gap: 6 }}>
          {mode === "chart" && (
            <>
              <button type="button" className="btn btn-sm" onClick={handleExportSvg}>
                <Download size={12} aria-hidden="true" />
                {t.results.exportSvg}
              </button>
              <button type="button" className="btn btn-sm" onClick={handleExportPng}>
                <Download size={12} aria-hidden="true" />
                {t.results.exportPng}
              </button>
            </>
          )}
          <div className="tabs" role="tablist" aria-label={tx(`Display of ${title}`, `طريقة عرض ${title}`)}>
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
      </div>

      {mode === "chart" ? (
        <div
          ref={containerRef}
          className="chart-canvas on-paper"
          style={height ? { height } : undefined}
          role="img"
          aria-label={`${title}. ${caveat} ${tx("Switch to the table for exact values.", "اختر عرض الجدول لقراءة الأرقام.")}`}
        />
      ) : (
        <EvidenceTable table={table} onInspectSource={onTraceSource} />
      )}

      <p className="sheet-meta" dir={dir}>
        {caveat}
      </p>
    </div>
  );
};
