import { describe, expect, it } from "vitest";
import errors from "../../src-tauri/crates/core/src/error.rs?raw";
import { translateBackendText } from "./backend";
import { explainCommentsError } from "./comments";
import { explainError } from "./dataAnalysis";
import { explainMeasuring } from "./measurements";
import { explainOutputError } from "./outputs";
import { explainResponsesError } from "./responses";
import { explainScriptError } from "./scripts";
import { explainThesisError } from "./thesis";
import { coreError, unknownError } from "./unknownError";
import { explainVersionError } from "./versions";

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

  it("says on every page that the disk is full, and not that the file may be open", () => {
    for (const explain of [explainError, explainOutputError, explainThesisError, explainCommentsError, explainResponsesError, explainMeasuring, explainVersionError, explainScriptError]) {
      expect(explain("data_error|disk_full|", "en")).toMatch(/^The disk is full, so this did not work\./);
      expect(explain("data_error|disk_full|", "ar")).toMatch(/^القرص ممتلئ، فلم تتم العملية\./);
    }
  });

  it("says what to do about a file, whatever language Windows speaks", () => {
    expect(coreError("I/O error: الوصول مرفوض. (os error 5)", "ar")).toContain("اختر مجلدًا آخر");
    expect(coreError("I/O error: Access is denied. (os error 5)", "en")).toContain("open in another program");
    expect(coreError("I/O error: The process cannot access the file. (os error 32)", "en")).toContain("open in another program");
  });

  it("is said in words on the pages of a study too", () => {
    expect(translateBackendText("Error: Not found: Run 'r1'")).toMatch(ARABIC);
    expect(translateBackendText("Source files remain read-only.")).toBe("البرنامج لا يعدّل ملفات الدراسة.");
  });
});
