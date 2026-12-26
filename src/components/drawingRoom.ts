import { createContext, useContext } from "react";

/** The width that a drawing of rows has on paper and in every saved file. */
export const FULL = 720;

/**
 * How wide a drawing can be where it stands, in its own units, while its words stay as large as the words around it.
 * Null: nothing is known about the place, and a drawing is as on paper. "paper": a page that is shown as it will be saved.
 */
export const DrawingRoom = createContext<number | "paper" | null>(null);

/**
 * The width that a drawing takes. In a narrow place it is drawn narrower, and is not made smaller as a whole,
 * because its numbers would be too small to read. `least`: what its names, its numbers and a scale between them need.
 * `most`: its width on paper.
 */
export function useWidth(least: number, most = FULL): number {
  const room = useContext(DrawingRoom);
  return typeof room !== "number" ? most : Math.round(Math.min(most, Math.max(least, room)));
}

/** The units that a place of `px` has at one size of the text. In steps, so that dragging a border does not draw everything again each time. */
export const unitsIn = (px: number, scale: number) => Math.floor(px / scale / 20) * 20;
