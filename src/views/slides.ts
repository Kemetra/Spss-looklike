import type { Bars } from "../types/dataAnalysis";
import { findingsOf, testName } from "./findings";
import type { AnalysisItem } from "./outputs";
import { onSlides, overTime, sameWork, type Papers } from "./papers";
import { explain } from "./plainReport";

/** One slide, as `export_pptx.rs` writes it. */
export interface Slide {
  title: string;
  /** The first slide: large, with the lines under it. */
  cover: boolean;
  lines: string[];
  bars: Bars | null;
  table: { headers: string[]; rows: string[][] } | null;
  /** A small line at the bottom, for the numbers behind the slide. */
  note: string;
}
export interface Deck {
  locale: "ar" | "en";
  slides: Slide[];
}

const MOST_ROWS = 5;
const MOST_LINES = 4;

/** Five to eight slides from the chosen results. What the results mean for the field stays for the person to write. */
export function buildDeck(chosen: AnalysisItem[], papers: Papers, locale: "ar" | "en"): Deck {
  const ar = locale === "ar";
  const L = (en: string, arabic: string) => (ar ? arabic : en);
  const comma = L(", ", "، ");
  const quote = (s: string) => (ar ? `«${s}»` : `“${s}”`);
  const slide = (title: string, more: Partial<Slide>): Slide => ({ title, cover: false, lines: [], bars: null, table: null, note: "", ...more });
  const shown = onSlides(chosen, papers);

  const works = sameWork(chosen);
  const people = [...new Set(works.filter((w) => !w.items.every(overTime)).map((w) => w.people))];
  const scores = [...new Set(works.flatMap((w) => w.preparation.scores.filter((s) => !s.total).map((s) => quote(s.name))))];
  const tests = [...new Set(shown.flatMap((i) => testName(i.result, locale) ?? []))];

  const results = shown.map(({ result }) => {
    const { ask, bars, say } = explain(result, locale);
    const findings = findingsOf(result, locale);
    const main = findings.filter((f) => f.main);
    const test = testName(result, locale);
    // One number stands in the note; several need a table.
    const rows = !bars && findings.length > 1 ? findings.slice(0, MOST_ROWS).map((f) => [f.label, f.stat, f.clear ? L("Yes", "نعم") : L("No", "لا")]) : null;
    return slide(ask, {
      lines: rows ? [] : say.slice(0, MOST_LINES),
      bars,
      table: rows && { headers: [L("Question", "السؤال"), L("Numbers", "الأرقام"), L("Clear?", "واضح؟")], rows },
      note: [rows && findings.length > MOST_ROWS ? L(`${findings.length - MOST_ROWS} more in the thesis`, `والباقي في الرسالة: ${findings.length - MOST_ROWS}`) : null, test, main.length === 1 ? main[0].stat : null, result.rowsUsed > 0 ? L(`n = ${result.rowsUsed}`, `\u200en = ${result.rowsUsed}\u200e`) : null].filter(Boolean).join(comma),
    });
  });

  return {
    locale,
    slides: [
      slide(papers.study.trim() || L("[Title of the study]", "[عنوان الدراسة]"), { cover: true, lines: [papers.author.trim() || L("[Name]", "[الاسم]"), papers.place.trim() || L("[University and faculty]", "[الجامعة والكلية]")] }),
      slide(L("The study", "الدراسة"), {
        lines: [
          L("[The question of the study in one sentence]", "[سؤال الدراسة في جملة واحدة]"),
          ...(people.length > 0 ? [L(`People: ${people.join(" / ")}`, `عدد الأشخاص: ${people.join(" / ")}`)] : []),
          ...(scores.length > 0 && scores.length <= 8 ? [L(`Measured: ${scores.join(comma)}`, `ما جرى قياسه: ${scores.join(comma)}`)] : []),
          ...(tests.length > 0 ? [L(`Methods: ${tests.join("; ")}`, `الأساليب: ${tests.join("؛ ")}`)] : []),
        ],
      }),
      ...results,
      slide(L("What the results say", "ماذا تقول النتائج"), {
        lines: [
          ...shown.map(({ result }) => {
            const { ask, clear } = explain(result, locale);
            const answer = clear === null ? "" : clear ? L("a clear answer", "نتيجة واضحة") : L("no clear answer", "لا توجد نتيجة واضحة");
            return answer ? `${ask} ${L("-", "-")} ${answer}` : ask;
          }),
          L("[What this means for the field, and its limits]", "[ما يعنيه ذلك للمجال، وحدود الدراسة]"),
        ],
      }),
      slide(L("Thank you", "شكرًا لكم"), { cover: true, lines: [L("Questions are welcome", "أرحب بأسئلتكم")] }),
    ],
  };
}
