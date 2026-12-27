/** One place for chart ink. ECharts draws to SVG and cannot read the CSS tokens. */
export const CHART = {
  accent: "#17294a",
  mark: "#b23a12",
  tint: "#a3b4ce",
  ink: "#141e30",
  muted: "#43516a",
  grid: "#dfe6f0",
  line: "#b9c6da",
  soft: "#eaf0f8",
  amber: "#8a6100",
  err: "#8c1530",
} as const;

export const CHART_SERIES = ["#2456a6", "#b23a12", "#00806a", "#8a6100"];

/** Single quotes: ECharts copies this into SVG attributes, and double quotes would break every saved picture. */
export const CHART_FONT = "'IBM Plex Sans Arabic', 'Segoe UI', Tahoma, sans-serif";

export const CHART_TEXT = { fontFamily: CHART_FONT, color: CHART.ink, fontSize: 12 };

export const CHART_AXIS_LABEL = { color: CHART.ink, fontSize: 12, fontFamily: CHART_FONT };

export const CHART_SPLIT_LINE = { lineStyle: { color: CHART.grid } };

export function columnIndex(headers: string[], name: string): number {
  return headers.findIndex((h) => h.toLowerCase() === name);
}

/** Tooltip bodies are HTML and labels come from study files. */
export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}
