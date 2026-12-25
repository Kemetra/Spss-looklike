import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../api/client";
import { drawPicture } from "../drawPicture";
import type { AnalysisReport, ReportFigure } from "../types/dataAnalysis";
import { figureTitle, lookFor, saveReports } from "./saveReports";

vi.mock("../api/client", () => ({ api: { exportReports: vi.fn() } }));
vi.mock("../drawPicture", () => ({ drawPicture: vi.fn() }));

const look = (style: "app" | "apa" | "thesis") => ({ style }) as Parameters<typeof saveReports>[2];
const figure = { type: "forest", caption: "c", x: "Score", none: null, rows: [] } as unknown as ReportFigure;
const table = { title: "T", headers: ["", "95% CI, Lower", "95% CI, Upper"], rows: [], numbers: [] };
const report: AnalysisReport = {
  locale: "en",
  title: "R",
  paragraphs: ["They differ.", "This is not a cause."],
  tables: [table],
  figures: [figure],
  blocks: [{ type: "figure", figure, name: "Figure 4-1" }, { type: "table", own: true, ...table }, { type: "table", ...table }],
  footnotes: [],
};

describe("saved files", () => {
  beforeEach(() => {
    vi.mocked(api.exportReports).mockReset();
    vi.mocked(drawPicture).mockReset().mockResolvedValue({ data: "x", width: 7, height: 5 });
  });

  it("puts each drawing in as a picture with its title and how to read it, and shares headings", async () => {
    await saveReports("a.pdf", [report], look("apa"), 2);
    const [dest, [file]] = vi.mocked(api.exportReports).mock.calls[0] as unknown as [string, Record<string, unknown>[]];
    expect(dest).toBe("a.pdf");
    expect(file.figures).toBeUndefined();
    expect(file.answer).toBe(true);
    expect(file.pictures).toEqual([
      { data: "x", width: 7, height: 5, title: "Figure 3\nScore in each group", reading: [expect.stringMatching(/^How to read it: The circle/)] },
    ]);
    const heads = [{ text: "", parts: [] }, { text: "95% CI", parts: ["Lower", "Upper"] }];
    expect(file.tables).toEqual([{ ...table, heads }]);
    expect(file.blocks).toEqual([
      expect.objectContaining({ type: "picture", title: "Figure 4-1\nScore in each group", reading: [expect.stringMatching(/^The circle/)] }),
      { type: "table", own: true, ...table, heads },
      { type: "table", ...table },
    ]);
  });

  it("writes no file when a drawing fails", async () => {
    vi.mocked(drawPicture).mockRejectedValue(new Error("nothing to draw"));
    await expect(saveReports("a.docx", [report], look("app"))).rejects.toThrow();
    expect(api.exportReports).not.toHaveBeenCalled();
  });

  it("puts the detail in the page and the workbook, and keeps it out of what is printed", async () => {
    const more = { tables: [{ ...table, title: "Detail" }], figures: [figure], notes: ["How."] };
    for (const [dest, titles, drawings, notes] of [["a.html", ["T", "Detail"], 2, ["How.", "File"]], ["a.XLSX", ["T", "Detail"], 2, ["How.", "File"]], ["a.docx", ["T"], 1, ["File"]], ["a.pdf", ["T"], 1, ["File"]]] as const) {
      vi.mocked(api.exportReports).mockClear();
      await saveReports(dest, [{ ...report, footnotes: ["File"], blocks: [], more }], look("app"));
      const [file] = vi.mocked(api.exportReports).mock.calls[0][1] as unknown as { tables: { title: string }[]; pictures: unknown[]; footnotes: string[]; more?: unknown }[];
      expect(file.tables.map((t) => t.title)).toEqual(titles);
      expect(file.pictures).toHaveLength(drawings);
      expect(file.footnotes).toEqual(notes);
      expect(file.more).toBeUndefined();
    }
  });

  it("keeps the look of the page for the browser, whatever the look of the files", () => {
    expect(lookFor("html", look("apa")).style).toBe("app");
    expect(lookFor("docx", look("apa")).style).toBe("apa");
  });

  it("numbers a drawing only where tables are numbered", () => {
    expect(figureTitle("المتوسطات", 1, look("app"), "ar")).toBe("المتوسطات");
    expect(figureTitle("المتوسطات", 1, look("thesis"), "ar")).toBe("شكل (1): المتوسطات");
    expect(figureTitle("المتوسطات", 1, look("apa"), "ar")).toBe("شكل 1\nالمتوسطات");
  });
});
