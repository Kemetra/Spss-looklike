import { api } from "../api/client";
import { placeToSave } from "../oneSave";
import { cleanFileName } from "../views/outputExport";

/** Drawings as files that stand on their own: lines that stay sharp at any size, and dots with a size on paper. */

/** What a drawing needs from the styles of the app, written on each of its parts. */
const LOOKS = ["fill", "stroke", "stroke-width", "stroke-dasharray", "stroke-linejoin", "stroke-linecap", "paint-order", "font-family", "font-size", "font-weight", "font-style", "font-variant-numeric", "text-anchor", "direction", "opacity", "display"] as const;
const COLOURS = new Set(["fill", "stroke"]);
/** What a part has without being told, or from the part around it. Writing it down again only makes the file longer. */
const USUAL: Record<string, string> = { fill: "rgb(0, 0, 0) 1", stroke: "none 1", "stroke-width": "1px", "stroke-dasharray": "none", "stroke-linejoin": "miter", "stroke-linecap": "butt", "paint-order": "normal", "font-style": "normal", "font-variant-numeric": "normal", "text-anchor": "start", direction: "ltr", opacity: "1" };

const base64 = (blob: Blob) =>
  new Promise<string>((done, failed) => {
    const reader = new FileReader();
    reader.onload = () => done(String(reader.result));
    reader.onerror = () => failed(reader.error);
    reader.readAsDataURL(blob);
  });

/** The letters of the drawing itself, inside the file: a picture may not load anything. */
async function lettersOf(families: Set<string>, text: string): Promise<string> {
  const codes = [...new Set([...text].map((c) => c.codePointAt(0)!))];
  const covers = (range: string) =>
    !range ||
    range.split(",").some((part) => {
      const [from, to] = part.trim().replace(/^U\+/i, "").split("-").map((h) => parseInt(h, 16));
      return codes.some((c) => c >= from && c <= (to ?? from));
    });
  const faces: string[] = [];
  for (const sheet of document.styleSheets) {
    for (const rule of sheet.cssRules) {
      if (!(rule instanceof CSSFontFaceRule)) continue;
      const family = rule.style.getPropertyValue("font-family").replace(/["']/g, "").trim();
      const url = /url\(["']?([^"')]+)["']?\)/.exec(rule.cssText);
      if (!url || !families.has(family) || !covers(rule.style.getPropertyValue("unicode-range"))) continue;
      const data = url[1].startsWith("data:") ? url[1] : await base64(await (await fetch(new URL(url[1], sheet.href ?? document.baseURI))).blob());
      // The rule may name the same letters a second time, in an older kind of file that a picture cannot load.
      const says = ["font-weight", "font-style", "unicode-range"].flatMap((name) => (rule.style.getPropertyValue(name) ? [`${name}:${rule.style.getPropertyValue(name)}`] : []));
      faces.push(`@font-face{font-family:"${family}";${says.join(";")};src:url("${data}")}`);
    }
  }
  return faces.join("\n");
}

/** A colour as every program reads it: #rrggbb, and how much of it can be seen. The browser may have mixed it from two others. */
export function plainColours(): (colour: string) => [colour: string, alpha: number] {
  const pen = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const known = new Map<string, [string, number]>();
  return (colour) => {
    if (!pen || colour === "none" || colour.startsWith("url(")) return [colour, 1];
    const found = known.get(colour);
    if (found) return found;
    pen.clearRect(0, 0, 1, 1);
    pen.fillStyle = colour;
    pen.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = pen.getImageData(0, 0, 1, 1).data;
    const plain: [string, number] = [`#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`, a / 255];
    known.set(colour, plain);
    return plain;
  };
}

/**
 * The same drawing or table on a page of its own, to read its colours from. That page is always light, whatever the theme of the app is,
 * and the look around the drawing is there too.
 */
export async function onPaper<T, E extends Element>(drawing: E, read: (copy: E) => Promise<T>): Promise<T> {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  frame.style.cssText = "position:fixed;inset-block-start:0;inset-inline-start:-10000px;width:1200px;height:900px;visibility:hidden;border:0";
  document.body.append(frame);
  try {
    const page = frame.contentDocument!;
    page.documentElement.lang = document.documentElement.lang;
    page.documentElement.dir = document.documentElement.dir;
    const style = page.createElement("style");
    style.textContent = [...document.styleSheets].flatMap((sheet) => [...sheet.cssRules]).filter((rule) => !(rule instanceof CSSFontFaceRule)).map((rule) => rule.cssText).join("\n");
    page.head.append(style);
    const copy = drawing.cloneNode(true) as E;
    let inside: Element = copy;
    for (let up = drawing.parentElement; up && up !== document.body; up = up.parentElement) {
      const around = page.createElement(up.tagName === "DIALOG" ? "div" : up.tagName);
      for (const { name, value } of up.attributes) if (["class", "dir", "lang"].includes(name) || name.startsWith("data-")) around.setAttribute(name, value);
      for (const name of up.style) if (name.startsWith("--")) around.style.setProperty(name, up.style.getPropertyValue(name));
      around.append(inside);
      inside = around;
    }
    page.body.append(inside);
    return await read(copy);
  } finally {
    frame.remove();
  }
}

/** The same part in a copy of the drawing. */
function sameIn(copy: Element, drawing: Element, part: Element): Element {
  const way: number[] = [];
  for (let el = part; el !== drawing; el = el.parentElement!) way.unshift([...el.parentElement!.children].indexOf(el));
  return way.reduce((el, i) => el.children[i], copy);
}

export interface Frame {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** One drawing as an SVG file, on white. `part`: what is drawn, where the drawing on the screen can be moved and made larger. */
export async function svgFile(drawing: SVGSVGElement, title: string, frame: Frame = roomy(drawing), part: SVGGraphicsElement = drawing): Promise<string> {
  return onPaper(drawing, async (light) => serialized(await written(sameIn(light, drawing, part) as SVGGraphicsElement, part === drawing, title, frame)));
}

/** The same file for a program that sets a document: it has the letters, but does not know which way a text runs. */
export function forDocument(svg: string): string {
  const file = new DOMParser().parseFromString(svg, "image/svg+xml").documentElement;
  setForDocument(file);
  return serialized(file);
}

const serialized = (file: Element) => new XMLSerializer().serializeToString(file);
let drawn = 0;

/**
 * A drawing that stands on a light page of its own, as two files: one for a browser, with its letters inside, and one for a document.
 * `share`: how much wider the files are than the drawing, for the paper around it.
 */
export async function linesOf(drawing: SVGSVGElement): Promise<{ seen: string; set: string; share: [width: number, height: number] } | null> {
  const box = drawing.viewBox.baseVal;
  if (!box || box.width <= 0 || box.height <= 0) return null;
  const frame = roomy(drawing);
  const file = await written(drawing, true, "", frame);
  const seen = serialized(file);
  setForDocument(file);
  // Many drawings may stand in one page, where a name belongs to one of them only.
  const own = `d${++drawn}-`;
  const names = new Map([...file.querySelectorAll("[id]")].map((el) => [el.id, own + el.id]));
  for (const el of file.querySelectorAll("*")) {
    if (el.id) el.id = names.get(el.id)!;
    for (const { name, value } of [...el.attributes]) {
      const wanted = /^url\(["']?#(.+?)["']?\)$/.exec(value)?.[1];
      if (wanted && names.has(wanted)) el.setAttribute(name, `url(#${names.get(wanted)})`);
    }
  }
  return { seen, set: serialized(file), share: [frame.w / box.width, frame.h / box.height] };
}

/** Its words say which way they run with signs of their own. */
function setForDocument(file: Element) {
  file.querySelectorAll("style, title").forEach((el) => el.remove());
  for (const text of file.querySelectorAll("text[direction=rtl]")) {
    text.removeAttribute("direction");
    const side = text.getAttribute("text-anchor") ?? "start";
    text.setAttribute("text-anchor", side === "start" ? "end" : side === "end" ? "start" : side);
    // One line for each part that has a place of its own.
    const lines = [...text.children].filter((el) => el.hasAttribute("x"));
    for (const line of lines.length > 0 ? lines : [text]) {
      line.prepend("\u202b");
      line.append("\u202c");
    }
  }
  // A number on an arrow has white around its letters. A PDF paints letter by letter, so the white of one would cover the end of the one before.
  for (const text of file.querySelectorAll("text[paint-order^=stroke]")) {
    const white = text.cloneNode(true) as Element;
    text.before(white);
    for (const el of [text, ...text.querySelectorAll("*")]) ["stroke", "stroke-width", "stroke-linejoin", "paint-order"].forEach((name) => el.removeAttribute(name));
    for (const el of [white, ...white.querySelectorAll("*")]) if (el.hasAttribute("fill")) el.setAttribute("fill", white.getAttribute("stroke") ?? "#ffffff");
  }
}

/** A little paper around the drawing, so that no name touches the edge of the file. */
const AROUND = 8;
const roomy = ({ viewBox: { baseVal: b } }: SVGSVGElement): Frame => ({ x: b.x - AROUND, y: b.y - AROUND, w: b.width + 2 * AROUND, h: b.height + 2 * AROUND });

async function written(part: SVGGraphicsElement, whole: boolean, title: string, frame: Frame): Promise<Element> {
  const copy = part.cloneNode(true) as SVGGraphicsElement;
  const families = new Set<string>();
  const plain = plainColours();
  const dress = (from: Element, to: Element, around: Record<string, string>) => {
    const own: Record<string, string> = { ...around, opacity: "1", display: "" };
    const look = from.ownerDocument.defaultView!.getComputedStyle(from);
    const words = from.tagName === "text" || from.tagName === "tspan";
    for (const name of LOOKS) {
      const paint = COLOURS.has(name);
      const seen = paint ? look.getPropertyValue(`${name}-opacity`) || "1" : "";
      const value = look.getPropertyValue(name) + (paint ? ` ${seen}` : "");
      // What the app wrote itself may name a colour of its styles, which a file does not know.
      to.removeAttribute(name);
      if (paint) to.removeAttribute(`${name}-opacity`);
      if (!value || (!words && /^(font|text|direction)/.test(name)) || (name === "display" && value !== "none") || value === own[name]) continue;
      own[name] = value;
      if (!paint) {
        to.setAttribute(name, value);
        continue;
      }
      const [colour, alpha] = plain(look.getPropertyValue(name));
      to.setAttribute(name, colour);
      const all = Number((alpha * Number(seen)).toFixed(3));
      if (all < 1 || !around[name].endsWith(" 1")) to.setAttribute(`${name}-opacity`, String(all));
    }
    if (words) look.fontFamily.split(",").forEach((f) => families.add(f.replace(/["']/g, "").trim()));
    for (const name of ["class", "style", "tabindex", "role", "aria-label", "aria-pressed"]) to.removeAttribute(name);
    [...from.children].forEach((child, i) => dress(child, to.children[i], own));
  };
  // The frame of a whole drawing is made anew, so nothing comes from it.
  if (whole) [...part.children].forEach((child, i) => dress(child, copy.children[i], USUAL));
  else dress(part, copy, USUAL);
  copy.querySelectorAll("[display=none], [data-screen]").forEach((el) => el.remove());
  const file = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  file.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  file.setAttribute("viewBox", `${frame.x} ${frame.y} ${frame.w} ${frame.h}`);
  file.setAttribute("width", String(Math.round(frame.w)));
  file.setAttribute("height", String(Math.round(frame.h)));
  const name = document.createElementNS(file.namespaceURI, "title");
  name.textContent = title;
  const style = document.createElementNS(file.namespaceURI, "style");
  style.textContent = await lettersOf(families, copy.textContent ?? "");
  const paper = document.createElementNS(file.namespaceURI, "rect");
  for (const [k, v] of Object.entries({ x: frame.x, y: frame.y, width: frame.w, height: frame.h, fill: "#ffffff" })) paper.setAttribute(k, String(v));
  file.append(name, style, paper);
  if (whole) file.append(...copy.childNodes);
  else {
    copy.removeAttribute("transform");
    file.append(copy);
  }
  return file;
}

const TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc = (bytes: Uint8Array) => (bytes.reduce((c, b) => TABLE[(c ^ b) & 0xff] ^ (c >>> 8), 0xffffffff) ^ 0xffffffff) >>> 0;

/** A PNG says how many dots it has to a metre right after its first part. Programs for documents read the size on paper from it. */
export function withDpi(png: Uint8Array, dpi: number): Uint8Array {
  const part = new Uint8Array(21);
  const view = new DataView(part.buffer);
  view.setUint32(0, 9);
  part.set([0x70, 0x48, 0x59, 0x73], 4);
  const perMetre = Math.round(dpi / 0.0254);
  view.setUint32(8, perMetre);
  view.setUint32(12, perMetre);
  part[16] = 1;
  view.setUint32(17, crc(part.subarray(4, 17)));
  const after = 8 + 25;
  const out = new Uint8Array(png.length + part.length);
  out.set(png.subarray(0, after));
  out.set(part, after);
  out.set(png.subarray(after), after + part.length);
  return out;
}

/** An SVG file that is `cm` wide on paper. */
export const sizedSvg = (svg: string, cm: number) =>
  svg.replace(/ width="([\d.]+)" height="([\d.]+)"/, (_, w, h) => ` width="${cm}cm" height="${Number(((cm * Number(h)) / Number(w)).toFixed(3))}cm"`);

/** How large the smallest letters of a drawing are, as a share of its width. `units`: the width of the part that is saved. */
export function smallestLetters(drawing: SVGSVGElement, units = roomy(drawing).w): number | null {
  const sizes = [...drawing.querySelectorAll("text")].filter((t) => t.textContent && !t.closest("[data-screen]")).map((t) => parseFloat(getComputedStyle(t).fontSize));
  return sizes.length > 0 && units > 0 ? Math.min(...sizes) / units : null;
}

/** Writes a picture where the person says, and gives the place of the file, or its name in a browser. Null when they changed their mind. The program itself makes a PDF from an SVG. */
export async function keepPicture(ask: string, name: string, kind: "svg" | "png" | "pdf", picture: string | Uint8Array): Promise<string | null> {
  const first = `${cleanFileName(name.replace(/:\s/g, " - ")) || "drawing"}.${kind}`;
  const file = new Blob([picture as BlobPart], { type: kind === "svg" ? "image/svg+xml" : "image/png" });
  if (api.isTauri()) {
    const dest = await placeToSave(ask, first, kind);
    if (!dest) return null;
    await api.savePicture(dest, typeof picture === "string" ? picture : (await base64(file)).split(",")[1]);
    return dest;
  }
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = first;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  return first;
}

/** Words in lines that are no wider than `room`. */
function broken(pen: CanvasRenderingContext2D, text: string, room: number): string[] {
  const lines: string[] = [];
  for (const word of text.split(/\s+/)) {
    const longer = lines.length > 0 ? `${lines[lines.length - 1]} ${word}` : word;
    if (lines.length > 0 && pen.measureText(longer).width <= room) lines[lines.length - 1] = longer;
    else lines.push(word);
  }
  return lines;
}

/** An SVG file as a PNG that is `cm` wide on paper. `under`: what has to go along with it, written under the drawing. */
export async function pngFile(svg: string, cm: number, dpi: number, under: string[] = [], dir: "rtl" | "ltr" = "ltr"): Promise<Uint8Array> {
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = Math.round((cm / 2.54) * dpi);
  canvas.height = Math.round((canvas.width * image.naturalHeight) / image.naturalWidth);
  const pen = canvas.getContext("2d");
  if (!pen) throw new Error("no canvas");
  const tall = canvas.height;
  if (under.length > 0) {
    // Ten points, as the notes under a table.
    const size = (10 / 72) * dpi;
    const edge = size;
    const letters = () => {
      pen.font = `${size}px Arial, sans-serif`;
      pen.direction = dir;
      pen.textAlign = dir === "rtl" ? "right" : "left";
    };
    letters();
    const lines = under.flatMap((text) => broken(pen, text, canvas.width - 2 * edge));
    // A canvas forgets everything when its size changes.
    canvas.height = Math.round(tall + (lines.length + 1) * size * 1.5);
    pen.fillStyle = "#ffffff";
    pen.fillRect(0, 0, canvas.width, canvas.height);
    letters();
    pen.fillStyle = "#000000";
    lines.forEach((line, i) => pen.fillText(line, dir === "rtl" ? canvas.width - edge : edge, tall + (i + 1) * size * 1.5));
  }
  pen.drawImage(image, 0, 0, canvas.width, tall);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png"));
  if (!blob) throw new Error("no picture");
  return withDpi(new Uint8Array(await blob.arrayBuffer()), dpi);
}
