/** Drawings as files that stand on their own: lines that stay sharp at any size, and dots with a size on paper. */

/** What a drawing needs from the styles of the app, written on each of its parts. */
const LOOKS = ["fill", "fill-opacity", "stroke", "stroke-width", "stroke-dasharray", "stroke-linejoin", "stroke-linecap", "stroke-opacity", "paint-order", "font-family", "font-size", "font-weight", "font-style", "text-anchor", "direction", "display"] as const;
/** What a part has without being told. Writing it down again only makes the file longer. */
const USUAL: Record<string, string> = { "fill-opacity": "1", "stroke-width": "1px", stroke: "none", "stroke-dasharray": "none", "stroke-linejoin": "miter", "stroke-linecap": "butt", "stroke-opacity": "1", "paint-order": "normal", "font-style": "normal", "text-anchor": "start", direction: "ltr" };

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
      faces.push(rule.cssText.replace(url[0], `url("${data}")`));
    }
  }
  return faces.join("\n");
}

export interface Frame {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** One drawing as an SVG file, on white. `part`: what is drawn, where the drawing on the screen can be moved and made larger. */
export async function svgFile(drawing: SVGSVGElement, title: string, frame: Frame = drawing.viewBox.baseVal && { x: drawing.viewBox.baseVal.x, y: drawing.viewBox.baseVal.y, w: drawing.viewBox.baseVal.width, h: drawing.viewBox.baseVal.height }, part: SVGGraphicsElement = drawing): Promise<string> {
  const copy = part.cloneNode(true) as SVGGraphicsElement;
  const families = new Set<string>();
  const dress = (from: Element, to: Element) => {
    const look = getComputedStyle(from);
    const words = from.tagName === "text" || from.tagName === "tspan";
    for (const name of LOOKS) {
      const value = look.getPropertyValue(name);
      if (!value || value === USUAL[name] || (!words && /^(font|text|direction)/.test(name))) continue;
      if (name === "display" && value !== "none") continue;
      to.setAttribute(name, value);
    }
    if (words) look.fontFamily.split(",").forEach((f) => families.add(f.replace(/["']/g, "").trim()));
    for (const name of ["class", "style", "tabindex", "role", "aria-label", "aria-pressed"]) to.removeAttribute(name);
    [...from.children].forEach((child, i) => dress(child, to.children[i]));
  };
  dress(part, copy);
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
  if (part === drawing) file.append(...copy.childNodes);
  else {
    copy.removeAttribute("transform");
    file.append(copy);
  }
  return new XMLSerializer().serializeToString(file);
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

/** An SVG file as a PNG that is `cm` wide on paper. */
export async function pngFile(svg: string, cm: number, dpi: number): Promise<Uint8Array> {
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = Math.round((cm / 2.54) * dpi);
  canvas.height = Math.round((canvas.width * image.naturalHeight) / image.naturalWidth);
  const pen = canvas.getContext("2d");
  if (!pen) throw new Error("no canvas");
  pen.drawImage(image, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png"));
  if (!blob) throw new Error("no picture");
  return withDpi(new Uint8Array(await blob.arrayBuffer()), dpi);
}
