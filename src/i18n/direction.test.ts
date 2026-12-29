import { expect, it } from "vitest";
import { directionOn, isolated, signsInPlace } from "./direction";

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

it("keeps the question mark of an English question at its end in an Arabic line", () => {
  expect(signsInPlace("الفرق في «How old are you?» واضح")).toBe("الفرق في «How old are you?\u200e» واضح");
  // Next to English or to a number, a name keeps both of its quotation marks.
  expect(signsInPlace("الأكثر: «Facebook» (78.9%)، «فيسبوك» (5%)")).toBe("الأكثر: «Facebook»\u200f (78.9%)، «فيسبوك» (5%)");
  expect(signsInPlace("بين «A»، «B» وبين R «C».")).toBe("بين «A»\u200f، «B» وبين R \u200f«C».");
  expect(signsInPlace("How old are you?")).toBe("How old are you?\u200e");
  expect(signsInPlace("How old are you (in years)? حسب النوع")).toBe("How old are you (in years)?\u200e حسب النوع");
  // Inside an English name nothing changes its place, and the point at the end of the line belongs to the line.
  for (const text of ["Which do you use? (Select all that apply)", "العمر (Age).", "كم عمرك؟", "برنامج SPSS."]) expect(signsInPlace(text)).toBe(text);
  expect(signsInPlace(signsInPlace("العمر: How old?"))).toBe("العمر: How old?\u200e");
  expect(isolated("Age?", "ar")).toBe("\u2066Age?\u2069");
});

it("keeps the two ends of a range, a date and a difference in their order after Arabic letters", () => {
  expect(signsInPlace("متوسط «18-25» أعلى من «26-35»")).toBe("متوسط «\u200e18-25» أعلى من «\u200e26-35»");
  expect(signsInPlace("بتاريخ 2026-12-29، من 2–4 و3×2 و5 - 1")).toBe("بتاريخ \u200e2026-12-29، من \u200e2–4 و\u200e3×2 و\u200e5 - 1");
  for (const text of ["متوسط 3.5 من 5", "الأول - الثاني", "من -0.2 إلى 0.3", "بتاريخ \u200e2026-12-29\u200e", "نموذج Q1-Q5", "إصدار 4.3.3"]) expect(signsInPlace(text)).toBe(text);
});
