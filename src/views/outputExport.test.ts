import { describe, expect, it } from "vitest";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { DEFAULT_LOOK } from "../look";
import { cleanFileName, reportsOf, tablesBefore } from "./outputExport";
import type { OutputItem } from "./outputs";

const result: DataAnalysisResult = {
  analysis: "descriptives", method: "pearson", outcome: null, group: null, notes: [], completeRows: false, preparation: { codings: [], reversed: [], scores: [] }, missingCodes: [], rowsUsed: 9, rowsTotal: 9,
  fileName: "f.csv", sheet: null, fileSha256: "one", rVersion: "4.3.3", appVersion: "0.1.0", ranAt: "2026-01-01T00:00:00Z",
  tables: [{ id: "descriptives", subject: null, columns: [{ key: "n", names: [] }, { key: "mean", names: [] }], rows: [{ label: { key: "V1", names: ["a"] }, cells: [9, 1.123456789] }] }],
};
const analysis = (patch: object = {}): OutputItem => ({ id: "1", kind: "analysis", title: null, addedAt: "x", aiDraft: null, made: null, result, ...patch });

describe("a title as the name of a file", () => {
  it("is never a name that Windows keeps for a device, with an ending or without", () => {
    const devices = ["CON", "prn", "Aux", "NUL", "COM1", "com9", "LPT1", "lpt9", "COM¹", "CONIN$"];
    for (const name of devices) expect(cleanFileName(name), name).toBe(`${name}_`);
    expect(["CON.docx", "nul.2026", "CON.", " aux ", "con :", "LPT1 .x", "CON - 2"].map(cleanFileName)).toEqual(["CON_.docx", "nul_.2026", "CON_", "aux_", "con_", "LPT1_ .x", "CON - 2"]);
    expect(["Contrasts", "COM10", "Auxiliary", "LPT", "النتائج CON", "Con results"].map(cleanFileName)).toEqual(["Contrasts", "COM10", "Auxiliary", "LPT", "النتائج CON", "Con results"]);
  });
  it("ends without a point or a space, which Windows takes away, also where it was cut", () => {
    expect(["Results. ", "Results...", "What: a/b?", "...", "a\u0007b\tc"].map(cleanFileName)).toEqual(["Results", "Results", "What a b", "", "a b c"]);
    expect(cleanFileName(`${"a".repeat(79)}. and more`)).toBe("a".repeat(79));
    // A sign of two halves is kept whole or left out.
    expect(cleanFileName(`${"a".repeat(79)}😀😀`)).toBe(`${"a".repeat(79)}😀`);
  });
});

describe("the list as a document", () => {
  it("keeps the order, the person's titles and the notes", () => {
    const docs = reportsOf([analysis({ title: "My title" }), { id: "2", kind: "text", title: null, addedAt: "x", text: "Ask about this\nand that\n\n" }], "en", DEFAULT_LOOK);
    expect(docs.map((d) => d.title)).toEqual(["My title", "Ask about this"]);
    expect(docs[1]).toMatchObject({ paragraphs: ["Ask about this", "and that"], tables: [] });
  });

  it("gives Excel the full number beside the one on the screen", () => {
    const [table] = reportsOf([analysis()], "en", DEFAULT_LOOK)[0].tables;
    expect(table.rows).toEqual([["a", "9", "1.123"]]);
    expect(table.numbers).toEqual([[9, 1.123456789]]);
  });

  it("numbers the tables through the list, and one entry alone keeps its number", () => {
    const items = [analysis(), { id: "2", kind: "text", title: null, addedAt: "x", text: "n" } as OutputItem, analysis({ id: "3" })];
    const look = { ...DEFAULT_LOOK, style: "thesis" as const };
    const titles = reportsOf(items, "en", look).flatMap((d) => d.tables.map((t) => t.title));
    expect(titles).toEqual([expect.stringMatching(/^Table \(1\): /), expect.stringMatching(/^Table \(2\): /)]);
    expect(reportsOf([items[2]], "en", look, tablesBefore(items, "3", "en"))[0].tables[0].title).toBe(titles[1]);
  });

  it("keeps the warning above a draft written with AI", () => {
    const [doc] = reportsOf([analysis({ aiDraft: "A draft." })], "en", DEFAULT_LOOK);
    expect(doc.paragraphs.slice(-2)).toEqual(["Draft written with AI. Check it before you use it.", "A draft."]);
  });

  it("gives the code and the output of a script in the order R wrote them", () => {
    const script: OutputItem = {
      id: "3", kind: "script", title: null, addedAt: "x", code: "# Scores by group\nmean(x)",
      result: {
        status: "error", shortened: false, scriptSha256: "s", fileName: "f.csv", sheet: null, fileSha256: "one", rVersion: "4.3.3", libraries: [], ranAt: "2026-01-01T00:00:00Z",
        blocks: [
          { type: "text", text: "\u001b[1mالعمر\u001b[0m  0.61  0.06", leftOut: 0 },
          { type: "table", headers: ["", "id", "p", "name"], rows: [["1", "007", "1.5e-05", "x"], ["2", "12", "-.25", "NA"]], totalRows: 9, totalColumns: 3 },
          { type: "plot", file: "p.png", image: "QUJD" },
          { type: "error", line: 2, missingLibrary: null, text: "no x" },
        ],
      },
    };
    const [doc] = reportsOf([script], "en", DEFAULT_LOOK);
    expect(doc.title).toBe("R script: Scores by group");
    expect(doc.paragraphs[0]).toMatch(/did not check/);
    expect(doc.blocks?.map((b) => b.type)).toEqual(["text", "code", "text", "code", "table", "text", "image", "text", "code"]);
    expect(doc.blocks?.[1]).toEqual({ type: "code", text: "# Scores by group\nmean(x)" });
    // The marks keep the numbers after an Arabic name in their order; colours of the terminal are dropped.
    expect(doc.blocks?.[3]).toEqual({ type: "code", text: "\u200eالعمر\u200e  0.61  0.06" });
    // A code such as 007 is not a number.
    expect(doc.blocks?.[4]).toMatchObject({ numbers: [[null, 1.5e-5, null], [12, -0.25, null]] });
    expect(doc.blocks?.[7]).toEqual({ type: "text", text: "Error in line 2" });
  });
});
