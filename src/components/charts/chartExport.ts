import { CHART, CHART_FONT } from "./theme";

const PAD = 16;

/** The saved picture has no fonts of the page with it, so the computer writes it in a font of its own, which can be wider. */
const FONTS = [CHART_FONT, CHART_FONT.replace(/^'[^']*', /, "")];

function wrap(text: string, maxWidth: number, style: string): string[] {
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) return [text];
  const widthOf = (line: string) => Math.max(...FONTS.map((font) => ((ctx.font = `${style} ${font}`), ctx.measureText(line).width)));
  const lines: string[] = [];
  for (const word of text.split(" ")) {
    const last = lines[lines.length - 1];
    if (last !== undefined && widthOf(`${last} ${word}`) <= maxWidth) lines[lines.length - 1] = `${last} ${word}`;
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
    wrap(content, room * 0.95, `${weight} ${px}px`)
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
