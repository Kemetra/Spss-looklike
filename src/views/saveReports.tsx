import { api } from "../api/client";
import { isAnswer, sharedHeadings } from "../components/ReportBody";
import { ReportFigures } from "../components/ReportFigures";
import { LookFrame } from "../components/LookFrame";
import { drawPicture, type DrawnPicture } from "../drawPicture";
import { isNumbered, listInOrder, type Look, type LookStyle } from "../look";
import type { AnalysisReport, Place, ReportBlock, ReportFigure } from "../types/dataAnalysis";
import type { Deck } from "./slides";
import { figureWords, howToRead } from "./figureWords";
import { drawnOnPaper, onPaper } from "./paper";
import { inThesisVoice } from "./thesisVoice";
import { WithTerms } from "./thesisFiles";
import { AS_IS, reportWith, withTerms, type Say } from "./thesisWords";

/** The files that hold results, in the order of their buttons. */
export const FILE_KINDS = { docx: "Word", xlsx: "Excel", pdf: "PDF", html: "HTML" } as const;
export type FileKind = keyof typeof FILE_KINDS;

interface FilePicture {
  data: string;
  width: number;
  height: number;
  title: string;
  reading: string[];
  place?: Place;
}

/** The headings as the screen shows them, where two of them share one. */
const withHeads = <T extends { headers: string[] }>(table: T) => ({ ...table, heads: sharedHeadings(table.headers) });

/** The title of a drawing, with its number where tables are numbered too. */
export function figureTitle(name: string, n: number, look: Look, locale: "ar" | "en"): string {
  if (!isNumbered(look)) return name;
  const word = locale === "ar" ? "شكل" : "Figure";
  return look.style === "apa" ? `${word} ${n}\n${name}` : `${word} (${n}): ${name}`;
}

/** The page for a browser has a look of its own, and no numbered tables: its menu finds them. */
export const lookFor = (ext: FileKind, look: Look): Look => (ext === "html" ? { ...look, style: "app" } : look);

/** A page in a browser and a workbook have room for everything; what is printed keeps to what a thesis shows. */
export const hasRoom = (dest: string) => /\.(html|xlsx)$/i.test(dest);
function withMore({ more, printout, ...report }: AnalysisReport, dest: string): AnalysisReport {
  if (!more || !hasRoom(dest)) return report;
  return {
    ...report,
    tables: [...report.tables, ...more.tables, ...(printout?.tables ?? [])],
    figures: [...(report.figures ?? []), ...more.figures, ...(printout?.figures ?? [])],
    footnotes: [...more.notes, ...(printout?.notes ?? []), ...report.footnotes],
  };
}
/** The whole model with its items, and a model on a slide, need more than the width of a page. */
const WIDE = 960;
const isWide = (f: ReportFigure) => (f.type === "structure" && !!(f.items || f.wide)) || (f.type === "measurement" && !!f.onPage);

const drawFigure = (figure: ReportFigure, locale: "ar" | "en", style: LookStyle, terms: Say, sharp?: number): Promise<DrawnPicture> =>
  drawPicture(
    <WithTerms locale={locale} terms={terms}>
      <LookFrame as={style}>
        <div className="file-picture">
          <ReportFigures figures={[figure]} tools={false} />
        </div>
      </LookFrame>
    </WithTerms>,
    locale,
    isWide(figure) ? WIDE : undefined,
    sharp,
  );

/** Results as the file `dest` gets them, each drawing as a picture. */
async function filled(dest: string, reports: AnalysisReport[], look: Look, before: number, terms: Say) {
  let n = before;
  const page = /\.html$/i.test(dest);
  const paper = !hasRoom(dest);
  // In a chapter, a drawing has a name of its own, and the words under it do not speak to the reader.
  const picture = async (figure: ReportFigure, locale: "ar" | "en", name?: string): Promise<FilePicture> => {
    // A page for a browser may have dozens of drawings, and is sent by mail.
    const drawn = await drawFigure(paper ? drawnOnPaper(figure) : figure, locale, look.style, terms, page ? 2 : undefined);
    const words = figureWords(figure, locale);
    // Under a drawing, "column" is a bar. Its title alone takes the words of a thesis.
    const { title, reading } = withTerms({ ...words, title: inThesisVoice(words.title, locale) }, terms);
    return {
      ...drawn,
      title: name ? `${name}${look.style === "apa" ? "\n" : ": "}${title}` : figureTitle(title, ++n, look, locale),
      reading: reading.length > 0 ? [[...(name ? [] : [howToRead(locale)]), ...reading].join(" ")] : [],
      ...(figure.place ? { place: withTerms(figure.place, terms) } : {}),
    };
  };
  const files = [];
  for (const { figures = [], blocks = [], tables, ...report } of reports.map((r) => reportWith(withMore(r, dest), terms))) {
    const pictures: FilePicture[] = [];
    for (const figure of figures) pictures.push(await picture(figure, report.locale));
    const drawn: (Exclude<ReportBlock, { type: "figure" }> | ({ type: "picture" } & FilePicture))[] = [];
    for (const block of blocks) {
      if (block.type === "figure") drawn.push({ type: "picture", ...(await picture(block.figure, report.locale, block.name)) });
      // R's own tables, and those of an SPSS file, keep the headings they came with.
      else drawn.push(block.type === "table" && block.own ? withHeads(paper ? onPaper(block, report.locale) : block) : block);
    }
    // What a person or a script wrote has no tables of its own, and no answer that the app found.
    const answer = tables.length > 0 && isAnswer(report.paragraphs);
    const inOrder = (lines: string[]) => lines.map((l) => listInOrder(l, report.locale));
    // A browser shows the numbers as they are written, and reads no others.
    const written = tables.map(({ of: _, numbers, ...t }) => (page ? t : { ...t, numbers }));
    files.push({ ...report, paragraphs: inOrder(report.paragraphs), footnotes: inOrder(report.footnotes), answer, tables: written.map((t) => withHeads(paper ? onPaper(t, report.locale) : t)), blocks: drawn, pictures });
  }
  return files;
}

/** Writes results to one Word, Excel or PDF file, or a page for a browser. Each drawing goes in as a picture. `before`: the drawings that stand before the first. `terms`: the supervisor's words. */
export async function saveReports(dest: string, reports: AnalysisReport[], look: Look, before = 0, terms: Say = AS_IS): Promise<void> {
  await api.exportReports(dest, await filled(dest, reports, look, before, terms), look);
}

/** How many pages results fill as a PDF. Writes nothing. */
export const countPages = async (reports: AnalysisReport[], look: Look, terms: Say = AS_IS): Promise<number> => api.countPages(await filled("count.pdf", reports, look, 0, terms), look);

/** Writes the slides of a defence to a PowerPoint file, with their drawings as pictures. */
export async function saveDeck(dest: string, deck: Deck, terms: Say = AS_IS): Promise<void> {
  const slides = [];
  for (const { drawing, ...slide } of withTerms(deck, terms).slides) {
    slides.push({ ...slide, picture: drawing && { ...(await drawFigure(drawing.figure, deck.locale, "app", terms)), title: withTerms({ alt: drawing.alt }, terms).alt } });
  }
  await api.exportSlides(dest, { locale: deck.locale, slides });
}
