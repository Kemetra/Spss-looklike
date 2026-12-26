import type { Bars, DataAnalysisResult, ReportFigure } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import { figureWords } from "./figureWords";
import { findingsOf, testName } from "./findings";
import type { AnalysisItem } from "./outputs";
import { onSlides, overTime, sameWork, type Papers } from "./papers";
import { explain } from "./plainReport";
import { inThesisVoice } from "./thesisVoice";

/** One slide, as `export_pptx.rs` writes it. */
export interface Slide {
  title: string;
  /** The first slide: large, with the lines under it. */
  cover: boolean;
  lines: string[];
  bars: Bars | null;
  table: { headers: string[]; rows: string[][] } | null;
  /** The drawing of the result, as it stands in the report. It becomes a picture when the slides are saved. */
  drawing: { type: "figure"; figure: ReportFigure; alt: string } | null;
  /** A small line at the bottom, for the numbers behind the slide. */
  note: string;
}
export interface Deck {
  locale: "ar" | "en";
  slides: Slide[];
}

const MOST_ROWS = 5;
const MOST_LINES = 4;

/** What the people in the room should see of a result: the model where there is one, or else the first drawing of its report. */
function drawingOf(result: DataAnalysisResult, locale: "ar" | "en"): Slide["drawing"] {
  const figures = (buildReport(result, locale).figures ?? []).filter((f) => !f.again);
  const model = figures.find((f) => f.type === "paths" || f.type === "map" || (f.type === "structure" && !f.items));
  const figure = model ?? figures[0];
  return figure ? { type: "figure", figure, alt: inThesisVoice(figureWords(figure, locale).title, locale) } : null;
}

/** Five to twelve slides from the chosen results. What the results mean for the field stays for the person to write. */
export function buildDeck(chosen: AnalysisItem[], papers: Papers, locale: "ar" | "en"): Deck {
  const ar = locale === "ar";
  const L = (en: string, arabic: string) => (ar ? arabic : en);
  const comma = L(", ", "، ");
  const quote = (s: string) => (ar ? `«${s}»` : `“${s}”`);
  const slide = (title: string, more: Partial<Slide>): Slide => ({ title, cover: false, lines: [], bars: null, table: null, drawing: null, note: "", ...more });
  const shown = onSlides(chosen, papers);

  const works = sameWork(chosen);
  const people = [...new Set(works.filter((w) => !w.items.every(overTime)).map((w) => w.people))];
  const scores = [...new Set(works.flatMap((w) => w.preparation.scores.filter((s) => !s.total).map((s) => quote(s.name))))];
  const tests = [...new Set(shown.flatMap((i) => testName(i.result, locale) ?? []))];

  const results = shown.flatMap(({ result }) => {
    const { ask, bars, say, silent } = explain(result, locale);
    const findings = findingsOf(result, locale);
    const main = findings.filter((f) => f.main);
    const test = testName(result, locale);
    // One number stands in the note; several need a table.
    const rows = !bars && findings.length > 1 ? findings.slice(0, MOST_ROWS).map((f) => [f.label, f.stat, f.clear ? L("Yes", "نعم") : L("No", "لا")]) : null;
    const numbers = result.rowsUsed > 0 ? L(`n = ${result.rowsUsed}`, `\u200en = ${result.rowsUsed}\u200e`) : null;
    // Bars can be changed in PowerPoint, so a result that has them needs no picture.
    const drawing = bars ? null : drawingOf(result, locale);
    // What a dashed arrow or a hollow circle means stands on the slide too.
    const reading = drawing && drawing.figure.type !== "map" ? [figureWords(drawing.figure, locale).reading.join(" ")].filter(Boolean) : [];
    const whole = slide(rows && drawing ? `${ask} ${L("(the numbers)", "(الأرقام)")}` : ask, {
      lines: rows ? [] : [...(silent && drawing ? [] : say.slice(0, MOST_LINES)), ...reading],
      bars,
      drawing: rows ? null : drawing,
      table: rows && { headers: [L("Question", "السؤال"), L("Numbers", "الأرقام"), L("Clear?", "واضح؟")], rows },
      note: [rows && findings.length > MOST_ROWS ? L(`${findings.length - MOST_ROWS} more in the thesis`, `والباقي في الرسالة: ${findings.length - MOST_ROWS}`) : null, test, main.length === 1 ? main[0].stat : null, numbers].filter(Boolean).join(comma),
    });
    // From the back of a room, a table of numbers needs a slide of its own.
    return rows && drawing ? [slide(ask, { drawing, lines: reading, note: [test, numbers].filter(Boolean).join(comma) }), whole] : [whole];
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
