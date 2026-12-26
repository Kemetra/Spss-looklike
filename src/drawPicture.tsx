import React from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { linesOf } from "./components/pictureFile";
import { InLanguage, type Locale } from "./i18n";

/** A drawing of the app as a PNG in base64, with its size on the screen. `svg`: the same drawing as lines and words. */
export interface DrawnPicture {
  data: string;
  svg?: string;
  width: number;
  height: number;
}

/** Dots for each dot of the screen: sharp on paper. */
const PAPER = 3;
const ROOM = 720;

const base64 = (blob: Blob) =>
  new Promise<string>((done, failed) => {
    const reader = new FileReader();
    reader.onload = () => done(String(reader.result));
    reader.onerror = () => failed(reader.error);
    reader.readAsDataURL(blob);
  });

let styles: Promise<string> | null = null;

/** Every style of the app as text, with its letters inside, because a picture may not load a file. */
async function readStyles(): Promise<string> {
  const parts: string[] = [];
  for (const sheet of document.styleSheets) {
    for (const rule of sheet.cssRules) {
      const url = rule instanceof CSSFontFaceRule ? /url\(["']?([^"')]+)["']?\)/.exec(rule.cssText) : null;
      if (!url || url[1].startsWith("data:")) {
        parts.push(rule.cssText);
        continue;
      }
      const font = await fetch(new URL(url[1], sheet.href ?? document.baseURI));
      parts.push(rule.cssText.replace(url[0], `url("${await base64(await font.blob())}")`));
    }
  }
  return parts.join("\n");
}

const plain = (room: number) => `html, body { margin: 0; padding: 0; width: ${room}px; height: auto; min-height: 0; overflow: visible; background: #ffffff; }
.file-picture figcaption, .file-picture .da-figure-title { display: none; }
.file-picture figure { margin: 0; border: 0; padding: 0; background: none; }`;

/** An SVG on white, as a PNG in base64. */
async function dots(svg: string, width: number, height: number, sharp: number): Promise<string> {
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await image.decode();
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [width * sharp, height * sharp];
  const paper = canvas.getContext("2d")!;
  paper.fillStyle = "#ffffff";
  paper.fillRect(0, 0, canvas.width, canvas.height);
  paper.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/png").split(",")[1];
}

/** A drawing measures its words before it is made. Without the letters of the app, which come later, the first file of a day would differ from the next one. */
const lettersReady = () => Promise.all([...document.fonts].map((f) => f.load().catch(() => null)));

/** Draws one element of the app as it stands on the screen at the normal size of letters. `room`: the widest it may be. `sharp`: dots for each dot of the screen. */
export async function drawPicture(element: React.ReactElement, locale: Locale, room = ROOM, sharp = PAPER): Promise<DrawnPicture> {
  styles ??= readStyles().catch((e) => {
    styles = null;
    throw e;
  });
  const css = `${await styles}\n${plain(room)}`;
  await lettersReady();
  // A page of its own: the size of the letters that the person chose for the screen does not reach it.
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  frame.style.cssText = `position:fixed;inset-block-start:0;inset-inline-start:-10000px;width:${room}px;height:900px;visibility:hidden;border:0`;
  document.body.append(frame);
  try {
    const page = frame.contentDocument!;
    page.documentElement.lang = locale;
    page.documentElement.dir = locale === "ar" ? "rtl" : "ltr";
    const style = page.createElement("style");
    style.textContent = css;
    page.head.append(style);
    const root = createRoot(page.body);
    try {
      flushSync(() => root.render(<InLanguage locale={locale}>{element}</InLanguage>));
      await Promise.all([...page.fonts].map((f) => f.load().catch(() => null)));
      // No wider than the drawing itself: the words around it stand over its middle.
      const drawings = [...page.querySelectorAll("svg")].map((s) => s.getBoundingClientRect().width);
      const width = Math.ceil(Math.max(0, ...drawings)) || room;
      page.body.style.width = `${width}px`;
      const all = page.createRange();
      all.selectNodeContents(page.body);
      const height = Math.ceil(all.getBoundingClientRect().bottom);
      if (height < 1) throw new Error("nothing to draw");
      const alone = page.querySelectorAll("svg");
      const lines = alone.length === 1 && page.querySelector(".file-picture") ? await linesOf(alone[0]) : null;
      if (lines) {
        const at = alone[0].getBoundingClientRect();
        const [wide, tall] = [Math.round(at.width * lines.share[0]), Math.round(at.height * lines.share[1])];
        return { data: await dots(lines.seen, wide, tall, sharp), svg: lines.set, width: wide, height: tall };
      }

      const inside = new XMLSerializer().serializeToString(page.body);
      const whole = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><style>${css.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</style><foreignObject width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml" lang="${locale}" dir="${page.documentElement.dir}">${inside}</div></foreignObject></svg>`;
      return { data: await dots(whole, width, height, sharp), width, height };
    } finally {
      root.unmount();
    }
  } finally {
    frame.remove();
  }
}
