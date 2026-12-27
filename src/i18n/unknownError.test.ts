import { describe, expect, it } from "vitest";
import errors from "../../src-tauri/crates/core/src/error.rs?raw";
import { translateBackendText } from "./backend";
import { explainCommentsError } from "./comments";
import { explainError } from "./dataAnalysis";
import { explainOutputError } from "./outputs";
import { explainThesisError } from "./thesis";
import { coreError, unknownError } from "./unknownError";

const ARABIC = /^[\u0600-\u06ff]/;
/** A sentence without its technical part, which is marked off with signs of its own. */
const withoutDetail = (text: string) => text.replace(/\u2066[^\u2069]*\u2069/g, "");

describe("an error that has no code of its own", () => {
  it("has a sentence for every kind that the core writes", () => {
    const kinds = [...errors.matchAll(/#\[error\("([^"]+)"\)\]/g)].map((m) => m[1]).filter((text) => !text.startsWith("data_error"));
    expect(kinds.length).toBeGreaterThan(10);
    for (const kind of kinds) {
      const raw = kind.replace(/\{[^}]*\}/g, "x");
      expect(coreError(raw, "ar"), raw).toMatch(ARABIC);
      expect(coreError(raw, "en"), raw).toContain("(For support: ");
    }
  });

  it.each([explainError, explainOutputError, explainThesisError, explainCommentsError, unknownError])("never leaves English words loose in an Arabic sentence", (explain) => {
    for (const raw of ["Database error: attempt to write a readonly database", "I/O error: Access is denied. (os error 5)", "something new"]) {
      const said = explain(new Error(raw), "ar");
      expect(said).toMatch(ARABIC);
      expect(said).toContain(`\u2066${raw}\u2069`);
      expect(withoutDetail(said)).not.toMatch(/[A-Za-z]/);
    }
  });

  it("says what to do about a file, whatever language Windows speaks", () => {
    expect(coreError("I/O error: الوصول مرفوض. (os error 5)", "ar")).toContain("اختر مجلدًا آخر");
    expect(coreError("I/O error: The process cannot access the file. (os error 32)", "en")).toContain("open in another program");
  });

  it("is said in words on the pages of a study too", () => {
    expect(translateBackendText("Error: Not found: Run 'r1'")).toMatch(ARABIC);
    expect(translateBackendText("Source files remain read-only.")).toBe("البرنامج لا يعدّل ملفات الدراسة.");
  });
});
