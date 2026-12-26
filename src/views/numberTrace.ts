import { buildReport } from "./analysisReport";
import type { AnalysisItem } from "./outputs";

/** Where a number of the chapter stands in a saved result. */
export interface NumberPlace {
  itemId: string;
  table: string;
  row: string;
  column: string;
}

const NUMBER = /(?<![\p{L}\p{N}_.])-?(?:\d+\.\d+|\.\d+|\d+)(?![\p{L}\p{N}_%]|\.\d)/gu;
/** Names of columns and groups stand in quotes, and their numbers are not results. */
const QUOTED = /«[^»]*»|“[^”]*”/g;

/** One figure alone is in many tables, so it says nothing about where it came from. */
const isTelling = (number: string) => number.includes(".") || number.replace("-", "").length > 1;

/** Every number of the tables behind these results, with the first place where it stands. */
export function numberPlaces(items: AnalysisItem[], locale: "ar" | "en"): Map<string, NumberPlace> {
  const places = new Map<string, NumberPlace>();
  for (const item of items) {
    for (const table of buildReport(item.result, locale).tables) {
      if (table.onePerRow) continue;
      for (const row of table.rows) {
        row.slice(1).forEach((cell, i) => {
          for (const number of cell.match(NUMBER) ?? []) {
            if (isTelling(number) && !places.has(number)) places.set(number, { itemId: item.id, table: table.title, row: row[0], column: table.headers[i + 1] ?? "" });
          }
        });
      }
    }
  }
  return places;
}

export interface Piece {
  text: string;
  place: NumberPlace | null;
}

/** A sentence in pieces: the numbers that have a place in a table, and the words between them. */
export function piecesOf(text: string, places: Map<string, NumberPlace>): Piece[] {
  const quoted = [...text.matchAll(QUOTED)].map((m) => [m.index, m.index + m[0].length]);
  const pieces: Piece[] = [];
  let from = 0;
  for (const m of text.matchAll(NUMBER)) {
    const place = places.get(m[0]);
    if (!place || quoted.some(([a, b]) => m.index >= a && m.index < b)) continue;
    if (m.index > from) pieces.push({ text: text.slice(from, m.index), place: null });
    pieces.push({ text: m[0], place });
    from = m.index + m[0].length;
  }
  if (from < text.length) pieces.push({ text: text.slice(from), place: null });
  return pieces;
}
