import { buildReport } from "./analysisReport";
import type { AnalysisItem } from "./outputs";

/** Where a number of the chapter stands in a saved result. */
export interface NumberPlace {
  itemId: string;
  table: string;
  row: string;
  column: string;
  /** Which table and which row of all of them, to see which numbers stand together. */
  at: [table: number, row: number];
}

const NUMBER = /(?<![\p{L}\p{N}_.])-?(?:\d+\.\d+|\.\d+|\d+)(?![\p{L}\p{N}_%]|\.\d)/gu;
/** Names of columns and groups stand in quotes, and their numbers are not results. */
const QUOTED = /«[^»]*»|“[^”]*”/g;

/** One figure alone is in many tables, so it says nothing about where it came from. */
const isTelling = (number: string) => number.includes(".") || number.replace("-", "").length > 1;

/** Every number of the tables behind these results, with all the places where it stands. */
export function numberPlaces(items: AnalysisItem[], locale: "ar" | "en"): Map<string, NumberPlace[]> {
  const places = new Map<string, NumberPlace[]>();
  let tables = 0;
  for (const item of items) {
    for (const table of buildReport(item.result, locale).tables) {
      if (table.onePerRow) continue;
      tables += 1;
      table.rows.forEach((row, r) =>
        row.slice(1).forEach((cell, i) => {
          for (const number of cell.match(NUMBER) ?? []) {
            if (isTelling(number)) places.set(number, [...(places.get(number) ?? []), { itemId: item.id, table: table.title, row: row[0], column: table.headers[i + 1] ?? "", at: [tables, r] }]);
          }
        }),
      );
    }
  }
  return places;
}

export interface Piece {
  text: string;
  place: NumberPlace | null;
}

/** A sentence in pieces: the numbers that have a place in a table, and the words between them. */
export function piecesOf(text: string, places: Map<string, NumberPlace[]>): Piece[] {
  const quoted = [...text.matchAll(QUOTED)].map((m) => [m.index, m.index + m[0].length]);
  const found = [...text.matchAll(NUMBER)].filter((m) => places.has(m[0]) && !quoted.some(([a, b]) => m.index >= a && m.index < b));
  // One number can stand in several tables by chance. A sentence is about the row that holds the most of its numbers.
  const together = [...new Set(found.map((m) => m[0]))].map((number) => places.get(number)!);
  const shared = (place: NumberPlace) => {
    const inRow = together.filter((all) => all.some((p) => p.at[0] === place.at[0] && p.at[1] === place.at[1])).length;
    const inTable = together.filter((all) => all.some((p) => p.at[0] === place.at[0])).length;
    return inRow * 1000 + inTable;
  };
  const pieces: Piece[] = [];
  let from = 0;
  for (const m of found) {
    const place = places.get(m[0])!.reduce((best, p) => (shared(p) > shared(best) ? p : best));
    if (m.index > from) pieces.push({ text: text.slice(from, m.index), place: null });
    pieces.push({ text: m[0], place });
    from = m.index + m[0].length;
  }
  if (from < text.length) pieces.push({ text: text.slice(from), place: null });
  return pieces;
}
