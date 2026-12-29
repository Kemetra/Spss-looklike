import React from "react";
import { directionOf, numbersInPlace } from "../i18n/direction";

let pen: CanvasRenderingContext2D | null | undefined;
let letters = "sans-serif";
/** The width of a text in the letters of the app. Where nothing can measure it, a little wider than most letters are. */
export function widthOf(text: string, size: number, weight = 400): number {
  if (pen === undefined) {
    pen = typeof document === "undefined" || navigator.userAgent.includes("jsdom") ? null : document.createElement("canvas").getContext("2d");
    if (pen) letters = getComputedStyle(document.documentElement).getPropertyValue("--font-read").trim() || letters;
  }
  if (!pen) return text.length * size * 0.55;
  pen.font = `${weight} ${size}px ${letters}`;
  return pen.measureText(text).width;
}

/** The longest start of a text that still has room, with a sign that something is missing. */
function cut(text: string, fits: (t: string) => boolean): string {
  let end = text.length;
  while (end > 1 && !fits(`${text.slice(0, end).trimEnd()}…`)) end--;
  return `${text.slice(0, end).trimEnd()}…`;
}

/** A text in lines that fit in `room`. What does not fit in the last of them is cut. */
export function inLines(text: string, room: number, most: number, size: number, weight = 400): string[] {
  // Another look has other letters, and some of them are a little wider.
  const fits = (t: string) => widthOf(t, size, weight) * 1.04 <= room;
  const lines: string[] = [];
  let rest = text.trim();
  while (rest && lines.length < most) {
    if (fits(rest)) return [...lines, rest];
    if (lines.length === most - 1) return [...lines, cut(rest, fits)];
    const words = rest.split(" ");
    let taken = 0;
    while (taken < words.length && fits(words.slice(0, taken + 1).join(" "))) taken++;
    // One word that is wider than the room is broken where the room ends.
    let line = words.slice(0, taken).join(" ");
    if (taken === 0) {
      let end = words[0].length;
      while (end > 1 && !fits(words[0].slice(0, end))) end--;
      line = words[0].slice(0, end);
    }
    lines.push(line);
    rest = rest.slice(line.length).trim();
  }
  return lines.length > 0 ? lines : [""];
}

/** The size and the room of a name in its shape. A file has nothing to point at, so letters become smaller before a name is cut. Smaller ones need less air beside them. */
export function sizeOfName(name: string, room: number, weight = 400): { size: number; room: number } {
  const sizes = [14, 13, 12, 11].map((size) => ({ size, room: room + Math.max(0, 4 * (13 - size)) }));
  return sizes.find((s) => !inLines(name, s.room, 2, s.size, weight).some((line) => line.endsWith("…"))) ?? sizes[1];
}

/**
 * Words inside a drawing, in lines of their own. A drawing that is saved as a file has no page around it to break its lines,
 * so nothing in a drawing is written with HTML. Pointing at words that were cut shows all of them.
 */
export const Words: React.FC<{
  text: string;
  /** The side, or the middle, of the words. */
  x: number;
  /** The middle of all lines, or the top of the first one. */
  y: number;
  room: number;
  most?: number;
  size?: number;
  weight?: number;
  side?: "left" | "middle" | "right";
  from?: "middle" | "top";
  className?: string;
}> = ({ text, x, y, room, most = 2, size = 13, weight = 400, side = "middle", from = "middle", className }) => {
  const lines = inLines(text, room, most, size, weight);
  const direction = directionOf(text);
  const step = size * 1.32;
  const first = (from === "top" ? y : y - (lines.length * step) / 2) + step / 2 + size * 0.35;
  return (
    <text className={className} direction={direction} textAnchor={side === "middle" ? "middle" : (side === "left") === (direction === "ltr") ? "start" : "end"} style={{ fontSize: size, fontWeight: weight }}>
      {lines.map((line, i) => (
        <tspan key={i} x={x} y={first + i * step}>
          {numbersInPlace(line, direction)}
        </tspan>
      ))}
      <title>{numbersInPlace(text)}</title>
    </text>
  );
};
