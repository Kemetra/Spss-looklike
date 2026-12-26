/** One place for chart ink. ECharts draws to SVG and cannot read the CSS tokens. */
export const CHART = {
  accent: "#00747d",
  tint: "#8fc3c6",
  ink: "#10292c",
  muted: "#51676a",
  grid: "#e6eced",
  line: "#bccccd",
  soft: "#e3f1f1",
  amber: "#a8690a",
  err: "#8f2f1c",
} as const;

export const CHART_SERIES = [CHART.accent, CHART.amber, "#5b7276", CHART.tint];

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
