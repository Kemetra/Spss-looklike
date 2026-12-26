import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as echarts from "echarts";
import { Download } from "lucide-react";
import type { LineageGraph } from "../../types/domain";
import { useI18n } from "../../i18n";
import { fileLabel, shortNameById } from "../../study/names";
import { StatusBadge } from "../StatusBadge";
import { CHART, CHART_FONT, CHART_TEXT, escapeHtml } from "./theme";

const COL_LABELS_EN = ["Plan", "Hypothesis", "Analysis", "Run", "File"];
const COL_LABELS_AR = ["الخطة", "الفرضية", "التحليل", "التشغيل", "الملف"];

const shorten = (text: string) => (text.length > 22 ? `${text.slice(0, 20)}…` : text);

function statusBorder(status: string): string {
  const s = status.toLowerCase();
  if (s === "verified" || s === "pass" || s === "parsed") return CHART.accent;
  if (s === "inadmissible" || s === "blocked" || s === "malformed") return CHART.err;
  if (s === "review_required" || s === "pending_review" || s === "restricted_hidden") return CHART.amber;
  if (s === "disabled" || s === "not_run") return CHART.line;
  return CHART.muted;
}

export const LineageGraphChart: React.FC<{
  graph: LineageGraph;
  selectedKey?: string;
  onSelectNode: (entityType: string, entityId: string) => void;
}> = ({ graph, selectedKey, onSelectNode }) => {
  const { locale, t, tx } = useI18n();
  const nodeName = useCallback(
    (n: LineageGraph["nodes"][number]) => {
      if (n.entityType === "analysis") return shortNameById(n.entityId, locale) ?? n.label;
      if (n.entityType === "artifact") return fileLabel(n.label, locale);
      return n.label;
    },
    [locale],
  );
  const [mode, setMode] = useState<"chart" | "table">("chart");
  const containerRef = useRef<HTMLDivElement | null>(null);
  const instanceRef = useRef<echarts.ECharts | null>(null);

  const option = useMemo<echarts.EChartsOption>(() => {
    const isRtl = locale === "ar";
    const colCounts = new Map<number, number>();
    const byCol = new Map<number, typeof graph.nodes>();
    for (const n of graph.nodes) {
      const list = byCol.get(n.column) ?? [];
      list.push(n);
      byCol.set(n.column, list);
      colCounts.set(n.column, list.length);
    }
    const maxPerCol = Math.max(1, ...Array.from(colCounts.values()));
    const colStep = 215;
    const rowH = Math.max(24, Math.min(56, 400 / maxPerCol));
    const nodeH = maxPerCol > 12 ? 19 : 26;
    const nodeW = maxPerCol > 12 ? 132 : 144;

    const nodes = graph.nodes.map((n) => {
      const list = byCol.get(n.column) ?? [n];
      const idx = list.findIndex((item) => item.key === n.key);
      const colVisual = isRtl ? 4 - n.column : n.column;
      const offsetY = (idx - (list.length - 1) / 2) * rowH;
      const isSelected = selectedKey === n.key;
      const border = statusBorder(n.status);
      return {
        id: n.key,
        name: n.key,
        value: `${n.entityType} · ${n.status}`,
        x: colVisual * colStep + 80,
        y: 235 + offsetY,
        symbol: "roundRect",
        symbolSize: [nodeW, nodeH],
        entityType: n.entityType,
        entityId: n.entityId,
        rawLabel: n.label,
        rawSublabel: n.sublabel,
        itemStyle: {
          color: isSelected ? CHART.soft : "#ffffff",
          borderColor: isSelected ? CHART.accent : border,
          borderWidth: isSelected ? 2.5 : 1.3,
        },
        label: {
          show: true,
          formatter: shorten(nodeName(n)),
          fontSize: 11,
          color: CHART.ink,
          fontWeight: isSelected ? ("bold" as const) : ("normal" as const),
        },
      };
    });

    const edges = graph.edges.map((e) => ({
      source: e.sourceKey,
      target: e.targetKey,
      relation: e.relation,
      lineStyle: {
        color: e.verificationState === "incomplete" ? CHART.amber : CHART.line,
        width: 1.3,
        curveness: 0.12,
        opacity: 0.85,
      },
    }));

    const colLabels = isRtl ? [...COL_LABELS_AR].reverse() : COL_LABELS_EN;
    const graphic = colLabels.map((lbl, idx) => ({
      type: "text" as const,
      left: `${idx * 19 + 8}%`,
      top: 8,
      style: {
        text: lbl,
        fill: CHART.muted,
        font: `600 13px ${CHART_FONT}`,
      },
    }));

    return {
      tooltip: {
        trigger: "item",
        formatter: (params: unknown) => {
          const p = params as {
            dataType?: string;
            data?: { rawLabel?: string; rawSublabel?: string; value?: string; relation?: string };
          };
          if (p.dataType === "edge") {
            return escapeHtml(p.data?.relation ?? "");
          }
          return `<strong>${escapeHtml(p.data?.rawLabel ?? "")}</strong><br/>${escapeHtml(p.data?.rawSublabel ?? "")}`;
        },
      },
      graphic,
      series: [
        {
          type: "graph",
          layout: "none",
          roam: true,
          edgeSymbol: ["none", "arrow"],
          edgeSymbolSize: [0, 6],
          data: nodes,
          links: edges,
          emphasis: {
            focus: "adjacency",
            lineStyle: { width: 2.4, color: CHART.accent },
          },
          left: 68,
          right: 84,
          top: 32,
          bottom: 18,
        },
      ],
    };
  }, [graph, locale, nodeName, selectedKey]);

  useEffect(() => {
    if (mode !== "chart" || !containerRef.current) return;
    const chart = echarts.init(containerRef.current, undefined, { renderer: "svg" });
    instanceRef.current = chart;
    chart.setOption({ textStyle: CHART_TEXT, ...option });
    chart.on("click", (params: unknown) => {
      const p = params as { dataType?: string; data?: { entityType?: string; entityId?: string } };
      if (p.dataType === "node" && p.data?.entityType && p.data?.entityId) {
        onSelectNode(p.data.entityType, p.data.entityId);
      }
    });
    const observer = new ResizeObserver(() => chart.resize());
    observer.observe(containerRef.current);
    return () => {
      observer.disconnect();
      chart.dispose();
      instanceRef.current = null;
    };
  }, [mode, option, onSelectNode]);

  const handleExportSvg = () => {
    const chart = instanceRef.current;
    if (!chart) return;
    const url = chart.getDataURL({ type: "svg", backgroundColor: "#ffffff" });
    const a = document.createElement("a");
    a.href = url;
    a.download = "thesis_studio_lineage_graph.svg";
    a.click();
  };

  return (
    <div className="chart-frame">
      <div className="row-wrap row-between">
        <div>
          <div className="sheet-meta">
            {tx("Select a box to see its links above.", "اضغط على أي مربع لترى روابطه في الأعلى.")}
          </div>
        </div>
        <div className="row-wrap" style={{ gap: 6 }}>
          {mode === "chart" && (
            <button type="button" className="btn btn-sm" onClick={handleExportSvg}>
              <Download size={12} aria-hidden="true" />
              {t.results.exportSvg}
            </button>
          )}
          <div className="tabs" role="tablist" aria-label={tx("Display", "طريقة العرض")}>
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
          className="lineage-canvas on-paper"
          role="img"
          aria-label={tx(
            "Links from the plan through hypotheses, analyses and runs to result files. The table shows the same links.",
            "الروابط من الخطة إلى الفرضيات والتحليلات والتشغيل وملفات النتائج، والجدول يعرض العناصر نفسها.",
          )}
        />
      ) : (
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>{tx("Type", "النوع")}</th>
                <th>{tx("Name", "الاسم")}</th>
                <th>{tx("State", "الحالة")}</th>
              </tr>
            </thead>
            <tbody>
              {graph.nodes.map((n) => (
                <tr key={n.key}>
                  <td>{(locale === "ar" ? COL_LABELS_AR : COL_LABELS_EN)[n.column]}</td>
                  <td>
                    <button
                      type="button"
                      className="row-button"
                      onClick={() => onSelectNode(n.entityType, n.entityId)}
                    >
                      <bdi dir="auto">{nodeName(n)}</bdi>
                    </button>
                  </td>
                  <td>
                    <StatusBadge status={n.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
