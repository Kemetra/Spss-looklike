import type { Look } from "./look";
import { onPaper, plainColours } from "./components/pictureFile";

/** Results as they go to another program through the clipboard: a table that can be edited there, a picture, or a sentence. */

export interface Copied {
  html: string;
  text: string;
}

const escaped = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const inLines = (text: string) => text.split("\n").map(escaped).join("<br>");

/** The same font and sizes as in the Word file of this look (`font` and `sizes` in `look.rs`). */
const fontOf = (look: Look) => (look.style === "app" || look.style === "spss" ? "Arial" : look.style === "thesis" ? look.font.replace(/["';<>]/g, "").trim() || "Times New Roman" : "Times New Roman");
const tableSizeOf = (look: Look) => (look.style === "thesis" ? look.tableSize : look.style === "app" ? 10 : look.style === "spss" ? 9 : 12);
const sizeOf = (look: Look) => (look.style === "thesis" ? look.textSize : look.style === "app" ? 11 : look.style === "spss" ? 10 : 12);

const paragraph = (text: string, dir: string, style: string) => `<p dir="${dir}" style="margin:0 0 6pt;text-align:${dir === "rtl" ? "right" : "left"};${style}">${inLines(text)}</p>`;

/** Sentences, each in a paragraph of its own. */
export function copiedWords(lines: string[], dir: "rtl" | "ltr", look: Look): Copied {
  const style = `font-family:'${fontOf(look)}';font-size:${sizeOf(look)}pt`;
  return { html: `<div dir="${dir}">${lines.map((l) => paragraph(l, dir, style)).join("")}</div>`, text: lines.join("\n") };
}

/** Parts that stand on a line of their own on the screen. */
const OWN_LINE = ".term, .title-term, .title-number, .title-text";
function wordsIn(el: Element): string {
  let text = "";
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) text += node.textContent ?? "";
    else if (node.nodeType === Node.ELEMENT_NODE) {
      const part = node as Element;
      if (part.matches(OWN_LINE) && text.trim()) text += "\n";
      if (part.tagName === "BR") text += "\n";
      part.childNodes.forEach(walk);
    }
  };
  walk(el);
  return text.trim();
}

/** The rows with a tab between the columns. A heading over several columns leaves the others empty, so every number stays under its own. */
export function plainRows(rows: HTMLTableRowElement[]): string[] {
  const grid: string[][] = rows.map(() => []);
  rows.forEach((row, y) => {
    let x = 0;
    for (const cell of row.cells) {
      while (grid[y][x] !== undefined) x++;
      for (let down = 0; down < cell.rowSpan && y + down < rows.length; down++)
        for (let along = 0; along < cell.colSpan; along++) grid[y + down][x + along] = down + along === 0 ? wordsIn(cell).replace(/\n/g, " ") : "";
    }
  });
  return grid.map((cells) => Array.from(cells, (c) => c ?? "").join("\t"));
}

const SIDES = ["top", "right", "bottom", "left"] as const;
type Side = (typeof SIDES)[number];

/** A table of the page with its title and note, in the chosen look and always as on light paper. `along`: what may not be left behind, such as warnings. */
export function copiedTable(shown: HTMLElement, along: string[], look: Look): Promise<Copied> {
  return onPaper(shown, async (box) => {
    const table = box.querySelector("table")!;
    const view = box.ownerDocument.defaultView!;
    const plain = plainColours();
    const colour = (value: string): string | null => {
      const [named, alpha] = plain(value);
      return alpha === 0 ? null : named;
    };
    const dir = view.getComputedStyle(table).direction === "rtl" ? "rtl" : "ltr";
    const font = `font-family:'${fontOf(look)}'`;
    const lineOf = (el: Element, side: Side): string | null => {
      const seen = view.getComputedStyle(el);
      const width = parseFloat(seen.getPropertyValue(`border-${side}-width`));
      const style = seen.getPropertyValue(`border-${side}-style`);
      const paint = colour(seen.getPropertyValue(`border-${side}-color`));
      return width > 0 && style !== "none" && style !== "hidden" && paint ? `${Math.max(0.5, width * 0.75)}pt ${style} ${paint}` : null;
    };
    const rows = [...table.rows];
    /** Word draws the lines of cells only, so a line of the row or of the table goes to the cells along it. */
    const border = (cell: HTMLTableCellElement, row: HTMLTableRowElement, side: Side): string => {
      const last = rows.indexOf(row) + cell.rowSpan - 1;
      const [first, end] = dir === "rtl" ? ["right", "left"] : ["left", "right"];
      const around: Element[] = [cell];
      const section = row.parentElement!;
      if (side === "top") {
        around.push(row);
        if (row === section.firstElementChild) around.push(section);
        if (rows[0] === row) around.push(table);
      } else if (side === "bottom") {
        around.push(rows[last] ?? row);
        if ((rows[last] ?? row) === section.lastElementChild) around.push(section);
        if (last >= rows.length - 1) around.push(table);
      } else if ((side === first && cell === row.firstElementChild) || (side === end && cell === row.lastElementChild)) around.push(table);
      return around.map((el) => lineOf(el, side)).find(Boolean) ?? "none";
    };
    const cellOf = (cell: HTMLTableCellElement, row: HTMLTableRowElement): string => {
      const own = view.getComputedStyle(cell);
      const behind = [cell, row, row.parentElement!, table].map((el) => colour(view.getComputedStyle(el).backgroundColor)).find(Boolean);
      const align = own.textAlign === "start" ? (own.direction === "rtl" ? "right" : "left") : own.textAlign === "end" ? (own.direction === "rtl" ? "left" : "right") : own.textAlign.replace("-webkit-", "");
      const style = [
        font,
        `font-size:${tableSizeOf(look)}pt`,
        `font-weight:${Number(own.fontWeight) >= 600 ? "bold" : "normal"}`,
        ...(own.fontStyle === "italic" ? ["font-style:italic"] : []),
        `color:${colour(own.color) ?? "#000000"}`,
        ...(behind && behind !== "#ffffff" ? [`background-color:${behind}`] : []),
        `text-align:${align}`,
        `vertical-align:${/^(top|middle|bottom)$/.test(own.verticalAlign) ? own.verticalAlign : "middle"}`,
        "padding:2pt 5pt",
        ...SIDES.map((side) => `border-${side}:${border(cell, row, side)}`),
      ].join(";");
      const tag = cell.tagName.toLowerCase();
      return `<${tag}${cell.colSpan > 1 ? ` colspan="${cell.colSpan}"` : ""}${cell.rowSpan > 1 ? ` rowspan="${cell.rowSpan}"` : ""} style="${escaped(style)}">${inLines(wordsIn(cell))}</${tag}>`;
    };
    const drawn = `<table dir="${dir}" style="border-collapse:collapse;direction:${dir}" cellspacing="0">${rows.map((row) => `<tr>${[...row.cells].map((cell) => cellOf(cell, row)).join("")}</tr>`).join("")}</table>`;
    const title = box.querySelector(".da-table-title");
    const note = box.querySelector(".report-table-note");
    const name = title ? wordsIn(title) : "";
    const under = [...(note ? [wordsIn(note)] : []), ...along];
    const words = `${font};font-size:${sizeOf(look)}pt`;
    return {
      html: `<div dir="${dir}">${name && paragraph(name, dir, `${words};font-weight:bold`)}${drawn}${under.map((l) => paragraph(l, dir, `${words};margin-top:4pt`)).join("")}</div>`,
      text: [name, ...plainRows(rows), ...under].filter(Boolean).join("\n"),
    };
  });
}

/** Puts words or a table on the clipboard. They are made while the browser still knows that the person pressed a button. */
export async function putWords(made: Promise<Copied>): Promise<void> {
  const as = (kind: keyof Copied, type: string) => made.then((m) => new Blob([m[kind]], { type }));
  await navigator.clipboard.write([new ClipboardItem({ "text/html": as("html", "text/html"), "text/plain": as("text", "text/plain") })]);
}

export async function putPicture(made: Promise<Uint8Array>): Promise<void> {
  await navigator.clipboard.write([new ClipboardItem({ "image/png": made.then((m) => new Blob([m as BlobPart], { type: "image/png" })) })]);
}
