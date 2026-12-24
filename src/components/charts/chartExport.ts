import { CHART, CHART_FONT } from "./theme";

const PAD = 16;

function wrap(text: string, maxWidth: number, font: string): string[] {
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) return [text];
  ctx.font = font;
  const lines: string[] = [];
  for (const word of text.split(" ")) {
    const last = lines[lines.length - 1];
    if (last !== undefined && ctx.measureText(`${last} ${word}`).width <= maxWidth) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
}

const xml = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * A saved picture travels without the page around it, so its title, review state and notes are drawn inside it.
 */
export function framedSvg(
  chartDataUrl: string,
  size: { width: number; height: number },
  text: { title: string; state: string | null; notes: string[]; dir: "rtl" | "ltr" },
): { svg: string; width: number; height: number } {
  const inner = decodeURIComponent(chartDataUrl.slice(chartDataUrl.indexOf(",") + 1)).replace(/^<\?xml[^>]*\?>\s*/, "");
  const { width } = size;
  const room = width - PAD * 2;
  const x = text.dir === "rtl" ? width - PAD : PAD;
  let y = PAD;
  const block = (content: string, px: number, weight: number, color: string) =>
    wrap(content, room, `${weight} ${px}px ${CHART_FONT}`)
      .map((line) => {
        y += px * 1.55;
        return `<text x="${x}" y="${y.toFixed(1)}" direction="${text.dir}" text-anchor="start" font-size="${px}" font-weight="${weight}" fill="${color}">${xml(line)}</text>`;
      })
      .join("");

  const head = block(text.title, 16, 700, CHART.ink) + (text.state ? block(text.state, 13, 600, CHART.err) : "");
  const chartY = y + 10;
  y = chartY + size.height;
  const foot = text.notes.map((n) => block(n, 11, 400, CHART.muted)).join("");
  const height = Math.ceil(y + PAD);

  return {
    width,
    height,
    svg:
      `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="${xml(CHART_FONT)}">` +
      `<rect width="${width}" height="${height}" fill="#ffffff"/>${head}<g transform="translate(0 ${chartY})">${inner}</g>${foot}</svg>`,
  };
}
