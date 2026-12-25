import { describe, expect, it } from "vitest";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { reportsOf } from "./outputExport";
import type { OutputItem } from "./outputs";

const result: DataAnalysisResult = {
  analysis: "descriptives", method: "pearson", outcome: null, group: null, notes: [], completeRows: false, preparation: { codings: [], reversed: [], scores: [] }, missingCodes: [], rowsUsed: 9, rowsTotal: 9,
  fileName: "f.csv", sheet: null, fileSha256: "one", rVersion: "4.3.3", appVersion: "0.1.0", ranAt: "2026-01-01T00:00:00Z",
  tables: [{ id: "descriptives", subject: null, columns: [{ key: "n", names: [] }, { key: "mean", names: [] }], rows: [{ label: { key: "V1", names: ["a"] }, cells: [9, 1.123456789] }] }],
};
const analysis = (patch: object = {}): OutputItem => ({ id: "1", kind: "analysis", title: null, addedAt: "x", aiDraft: null, result, ...patch });

describe("the list as a document", () => {
  it("keeps the order, the person's titles and the notes", () => {
    const docs = reportsOf([analysis({ title: "My title" }), { id: "2", kind: "text", title: null, addedAt: "x", text: "Ask about this\nand that\n\n" }], "en");
    expect(docs.map((d) => d.title)).toEqual(["My title", "Ask about this"]);
    expect(docs[1]).toMatchObject({ paragraphs: ["Ask about this", "and that"], tables: [] });
  });

  it("gives Excel the full number beside the one on the screen", () => {
    const [table] = reportsOf([analysis()], "en")[0].tables;
    expect(table.rows).toEqual([["a", "9", "1.123"]]);
    expect(table.numbers).toEqual([[9, 1.123456789]]);
  });

  it("keeps the warning above a draft written with AI", () => {
    const [doc] = reportsOf([analysis({ aiDraft: "A draft." })], "en");
    expect(doc.paragraphs.slice(-2)).toEqual(["Draft written with AI. Check it before you use it.", "A draft."]);
  });
});
