import { api } from "../api/client";
import { isAnswer, sharedHeadings } from "../components/ReportBody";
import { ReportFigures } from "../components/ReportFigures";
import { LookFrame } from "../components/LookFrame";
import { drawPicture } from "../drawPicture";
import { isNumbered, type Look } from "../look";
import type { AnalysisReport, ReportBlock, ReportFigure } from "../types/dataAnalysis";
import { figureWords, howToRead } from "./figureWords";
import { WithTerms } from "./thesisFiles";
import { AS_IS, reportWith, withTerms, type Say } from "./thesisWords";

/** The files that hold results, in the order of their buttons. */
export const FILE_KINDS = { docx: "Word", xlsx: "Excel", pdf: "PDF" } as const;
export type FileKind = keyof typeof FILE_KINDS;

interface FilePicture {
  data: string;
  width: number;
  height: number;
  title: string;
  reading: string[];
}

/** The headings as the screen shows them, where two of them share one. */
const withHeads = <T extends { headers: string[] }>(table: T) => ({ ...table, heads: sharedHeadings(table.headers) });

/** The title of a drawing, with its number where tables are numbered too. */
export function figureTitle(name: string, n: number, look: Look, locale: "ar" | "en"): string {
  if (!isNumbered(look)) return name;
  const word = locale === "ar" ? "شكل" : "Figure";
  return look.style === "apa" ? `${word} ${n}\n${name}` : `${word} (${n}): ${name}`;
}

/** Writes results to one Word, Excel or PDF file. Each drawing goes in as a picture. `before`: the drawings that stand before the first. `terms`: the supervisor's words. */
export async function saveReports(dest: string, reports: AnalysisReport[], look: Look, before = 0, terms: Say = AS_IS): Promise<void> {
  let n = before;
  // In a chapter, a drawing has a name of its own, and the words under it do not speak to the reader.
  const picture = async (figure: ReportFigure, locale: "ar" | "en", name?: string): Promise<FilePicture> => {
    const drawn = await drawPicture(
      <WithTerms locale={locale} terms={terms}>
        <LookFrame as={look.style}>
          <div className="file-picture">
            <ReportFigures figures={[figure]} />
          </div>
        </LookFrame>
      </WithTerms>,
      locale,
    );
    const { title, reading } = withTerms(figureWords(figure, locale), terms);
    return {
      ...drawn,
      title: name ? `${name}${look.style === "apa" ? "\n" : ": "}${title}` : figureTitle(title, ++n, look, locale),
      reading: reading.length > 0 ? [[...(name ? [] : [howToRead(locale)]), ...reading].join(" ")] : [],
    };
  };
  const files = [];
  for (const { figures = [], blocks = [], tables, ...report } of reports.map((r) => reportWith(r, terms))) {
    const pictures: FilePicture[] = [];
    for (const figure of figures) pictures.push(await picture(figure, report.locale));
    const drawn: (Exclude<ReportBlock, { type: "figure" }> | ({ type: "picture" } & FilePicture))[] = [];
    for (const block of blocks) {
      if (block.type === "figure") drawn.push({ type: "picture", ...(await picture(block.figure, report.locale, block.name)) });
      // R's own tables, and those of an SPSS file, keep the headings they came with.
      else drawn.push(block.type === "table" && block.own ? withHeads(block) : block);
    }
    // What a person or a script wrote has no tables of its own, and no answer that the app found.
    const answer = tables.length > 0 && isAnswer(report.paragraphs);
    files.push({ ...report, answer, tables: tables.map(withHeads), blocks: drawn, pictures });
  }
  await api.exportReports(dest, files, look);
}
