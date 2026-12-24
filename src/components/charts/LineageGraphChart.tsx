import React, { useEffect, useMemo, useRef, useState } from "react";
import * as echarts from "echarts";
import { Download } from "lucide-react";
import type { LineageGraph } from "../../types/domain";
import { useI18n } from "../../i18n";
import { StatusBadge } from "../StatusBadge";

const COL_LABELS_EN = ["Plan", "Hypothesis", "Analysis", "Run", "Artifact"];
const COL_LABELS_AR = ["الخطة", "الفرضية", "التحليل", "التشغيل", "المخرج"];

function statusBorder(status: string): string {
  const s = status.toLowerCase();
  if (s === "verified" || s === "pass" || s === "parsed") return "#2d6a4f";
  if (s === "inadmissible" || s === "blocked" || s === "malformed") return "#a62b2b";
  if (s === "review_required" || s === "pending_review" || s === "restricted_hidden") return "#a66318";
  if (s === "disabled" || s === "not_run") return "#7b8794";
  return "#1e4b6e";
}

export const LineageGraphChart: React.FC<{
  graph: LineageGraph;
  selectedKey?: string;
  onSelectNode: (entityType: string, entityId: string) => void;
}> = ({ graph, selectedKey, onSelectNode }) => {
  const { locale, t } = useI18n();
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
        name: n.label.length > 20 ? `${n.label.slice(0, 18)}…` : n.label,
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
          color: isSelected ? "#e8f0f7" : "#ffffff",
          borderColor: isSelected ? "#1e4b6e" : border,
          borderWidth: isSelected ? 2.5 : 1.3,
        },
        label: {
          show: true,
          fontSize: maxPerCol > 12 ? 9 : 10,
          color: "#1f2933",
          fontWeight: isSelected ? ("bold" as const) : ("normal" as const),
        },
      };
    });

    const edges = graph.edges.map((e) => ({
      source: e.sourceKey,
      target: e.targetKey,
      relation: e.relation,
      lineStyle: {
        color: e.verificationState === "incomplete" ? "#a66318" : "#9fb3c8",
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
        fill: "#52606d",
        font: "600 11px system-ui, sans-serif",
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
            return `Relation: <strong>${p.data?.relation ?? ""}</strong>`;
          }
          return `<strong>${p.data?.rawLabel ?? ""}</strong><br/>${p.data?.rawSublabel ?? ""}<br/>${p.data?.value ?? ""}`;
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
            lineStyle: { width: 2.4, color: "#1e4b6e" },
          },
          left: 68,
          right: 84,
          top: 32,
          bottom: 18,
        },
      ],
    };
  }, [graph, locale, selectedKey]);

  useEffect(() => {
    if (mode !== "chart" || !containerRef.current) return;
    const chart = echarts.init(containerRef.current, undefined, { renderer: "svg" });
    instanceRef.current = chart;
    chart.setOption(option);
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
      <div className="row-wrap" style={{ justifyContent: "space-between", alignItems: "center" }}>
        <div>
          <h3 className="sheet-title">{t.evidence.visualGraph}</h3>
          <div className="sheet-meta">
            {graph.nodes.length} nodes · {graph.edges.length} directed edges · Click any node to inspect upstream &amp; downstream links
          </div>
        </div>
        <div className="row-wrap" style={{ gap: 6 }}>
          {mode === "chart" && (
            <button type="button" className="btn btn-sm" onClick={handleExportSvg}>
              <Download size={12} aria-hidden="true" />
              {t.results.exportSvg}
            </button>
          )}
          <div className="tabs" role="tablist" aria-label="Lineage display mode">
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
          className="lineage-canvas"
          role="img"
          aria-label="Interactive 5-column lineage graph showing Plan, Hypothesis, Analysis, Run, and Artifact nodes."
        />
      ) : (
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Column</th>
                <th>Type</th>
                <th>Label</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {graph.nodes.map((n) => (
                <tr key={n.key}>
                  <td className="num">{n.column + 1}</td>
                  <td className="mono">{n.entityType}</td>
                  <td>
                    <button
                      type="button"
                      className="prov-link"
                      onClick={() => onSelectNode(n.entityType, n.entityId)}
                    >
                      {n.label}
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
