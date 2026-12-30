import { expect, it } from "vitest";
import directions from "./directions.json";
import ranges from "./ranges.json";
import { directionOn, isolated, numbersApart, numbersFollow, numbersInPlace, signsInPlace, withNumbers } from "./direction";

const code = import.meta.glob(["../**/*.{ts,tsx}", "!../**/*.test.*", "!./direction.ts"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;

it("takes the direction of a name from the page, and not from its first word", () => {
  expect(directionOn("rtl", "BIC لمجموعة واحدة")).toBe("rtl");
  // Statistics and names in English stay as they are: in an Arabic page t(38) would turn into (38)t.
  expect(directionOn("rtl", "t(38)")).toBe("ltr");
  expect(isolated("QU1: المكان هادئ", "ar")).toBe("\u2067QU1: المكان هادئ\u2069");
  expect(isolated("a3", "ar")).toBe("\u2066a3\u2069");
});

it("gives each text of the list its direction, as the page for a browser does", () => {
  for (const { page, text, way } of directions) expect([text, directionOn(page === "ar" ? "rtl" : "ltr", text)]).toEqual([text, way]);
  // An address and a file are no words of a sentence.
  for (const text of ["البريد name@site.org", "الملف answers.csv", "رابط site.org/page"]) expect([text, directionOn("ltr", text)]).toEqual([text, "auto"]);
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
  const kept = (text: string) => signsInPlace(text).replace(/\u2066/g, "{").replace(/\u2069/g, "}");
  expect(kept("متوسط «18-25» أعلى من «26-35»")).toBe("متوسط «{18-25}» أعلى من «{26-35}»");
  expect(kept("بتاريخ 2026-12-29، من 2–4 و3×2 و5 - 1")).toBe("بتاريخ {2026-12-29}، من {2–4} و{3×2} و{5 - 1}");
  expect(kept("من .05-.10 و95%-99% و -0.2 - -0.1 و18\u201125 و18—25")).toBe("من {.05-.10} و{95%-99%} و {-0.2 - -0.1} و{18\u201125} و{18—25}");
  expect(kept("الفترة [0.066, 0.934] هنا")).toBe("الفترة {[0.066, 0.934]} هنا");
  // Each range is a part of its own, so a list keeps the order of its parts.
  expect(kept("الأسئلة 1، 2-3، 5 فقط")).toBe("الأسئلة 1، {2-3}، 5 فقط");
  expect(kept("الفئات: 18-25 (30%)، 26-35 (70%)")).toBe("الفئات: {18-25} (30%)، {26-35} (70%)");
  // A dash that touches a word belongs to the word.
  expect(kept("التاريخ-2026-12-29")).toBe("التاريخ-{2026-12-29}");
  expect(kept("أ-2-3 و-0.2 - -0.1 وبـ-3 - 2")).toBe("أ-{2-3} و{-0.2 - -0.1} وبـ{-3 - 2}");
  // With another sign or a space, also before the first Arabic letter.
  expect(kept("2–4 سنوات، 5 - 6 سنوات، +966-555-1234")).toBe("{2–4} سنوات، {5 - 6} سنوات، {+966-555-1234}");
  // After English it stays beside its word.
  for (const text of ["المتوسط M = 3.2-4.1 هنا", "B = 0.5 - 0.2 العمر", "الفئة (Age 18-25) هنا", "الفرق 95% CI [0.066, 0.934]", "ملف data-2026-12-29 هنا", "Likert 1-5 هنا"]) expect(signsInPlace(text)).toBe(text);
  // Before the first Arabic letter a plain range is not turned round.
  for (const text of ["18-25، 26-35، 36-45 سنة", "2-3 (30%) سنة", "18-25", "متوسط 3.5 من 5", "الأول - الثاني", "من -0.2 إلى 0.3", "بتاريخ \u200e2026-12-29\u200e", "نموذج Q1-Q5", "إصدار 4.3.3"]) expect(signsInPlace(text)).toBe(text);
  for (const text of ["من −2 - 3 - 4 هنا", "العمر 18-25"]) expect(signsInPlace(signsInPlace(text))).toBe(signsInPlace(text));
});

it("keeps ranges, intervals and signs in their order on a page of either language, as the page for a browser does", () => {
  for (const [text, shown] of ranges) {
    const parts = numbersApart(text);
    expect(parts.map((p) => (p.turned ? `{${p.text}}${p.behind ? ">" : ""}` : p.text)).join("")).toBe(shown);
    // What a person copies is what stands in the file.
    expect(parts.map((p) => p.text).join("")).toBe(text);
    expect(numbersInPlace(numbersInPlace(text))).toBe(numbersInPlace(text));
  }
  expect(isolated("العمر 18-25", "en")).toBe("\u2068العمر \u206618-25\u2069\u200f\u2069");
});

it("keeps the numbers of a drawing in their order after an Arabic name", () => {
  expect(withNumbers("النوع", "1.20 → 2.30")).toBe("النوع: \u20661.20 → 2.30\u2069");
  expect(withNumbers("Ease", "0.31 [0.12, 0.50]")).toBe("Ease: \u20660.31 [0.12, 0.50]\u2069");
  expect(withNumbers("النوع", "‏3 من 5")).toBe("النوع: ‏3 من 5");
});

it("keeps a number beside the Arabic word that it belongs to when another number follows", () => {
  // "·" stands for the mark that begins and ends a stretch from the left, "<" for the one from the right.
  const read = (text: string) => numbersFollow(text.replace(/·/g, "\u200e")).replace(/\u200e/g, "·").replace(/\u200f/g, "<");
  expect(read("(فترة الثقة 95% ·[0.092, 0.548]·، ·p = .003·)")).toBe("(فترة الثقة 95% ·[0.092, 0.548]·<، ·p = .003·)");
  expect(read("(فترة الثقة 95% من ·54.1·% إلى ·70.2·%، ·p = .003·)")).toBe("(فترة الثقة 95% من ·54.1·% إلى ·70.2·%<، ·p = .003·)");
  expect(read("(المعامل ·0.475·، ·p < .001·)")).toBe("(المعامل ·0.475·<، ·p < .001·)");
  expect(read("أعلى من الرقم المعروف ·3· (·t(119) = 5.466·، ·p < .001·)")).toBe("أعلى من الرقم المعروف ·3·< (·t(119) = 5.466·، ·p < .001·)");
  expect(read("أكثر من ·0.05·: ·5%·")).toBe("أكثر من ·0.05·<: ·5%·");
  expect(read("القيم ·3·، ·4·، ·5·")).toBe("القيم ·3·<، ·4·<، ·5·");
  // What says itself what it is stays one stretch, as in the brackets of a test, and so does a value with its interval.
  for (const text of ["(·B = 0.476·، ·p < .001·)", "كلما زاد «ease» (·r = 0.5·، ·p = .01·)", "العلاقة ·0.12· ·[0.01, 0.23]·", "من ·0.2· إلى ·0.4·", "عددهم ·12·، ومنهم ·3·", "The difference is 3 (t = 2.1)"]) expect(read(text)).toBe(text);
  for (const text of ["القيم \u200e3\u200e، \u200e4\u200e، \u200e5\u200e"]) expect(numbersFollow(numbersFollow(text))).toBe(numbersFollow(text));
  // The name of a test in Greek letters leaves both quotation marks at the name before it.
  expect(signsInPlace("إجابات «ses» و«prog» (\u200eχ²(4) = 16.604\u200e)")).toBe("إجابات «ses» و«prog»\u200f (\u200eχ²(4) = 16.604\u200e)");
});
