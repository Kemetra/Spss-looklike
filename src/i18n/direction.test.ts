import { expect, it } from "vitest";
import { directionOn, isolated } from "./direction";

const code = import.meta.glob(["../**/*.{ts,tsx}", "!../**/*.test.*", "!./direction.ts"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;

it("takes the direction of a name from the page, and not from its first word", () => {
  expect(directionOn("rtl", "BIC لمجموعة واحدة")).toBe("rtl");
  // Statistics and names in English stay as they are: in an Arabic page t(38) would turn into (38)t.
  expect(directionOn("rtl", "t(38)")).toBe("ltr");
  // An English page can show a sentence with one Arabic word, which decides for itself.
  expect(directionOn("ltr", "Differences in الرضا")).toBe("auto");
  expect(isolated("QU1: المكان هادئ", "ar")).toBe("\u2067QU1: المكان هادئ\u2069");
  expect(isolated("a3", "ar")).toBe("\u2066a3\u2069");
});

it("leaves no name to the guess of the browser", () => {
  const guessed = Object.entries(code).flatMap(([file, text]) => (/<bdi>/.test(text) ? [file] : []));
  expect(guessed, "use <Mixed>, or a direction").toEqual([]);
});
