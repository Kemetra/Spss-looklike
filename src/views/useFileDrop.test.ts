import { expect, it } from "vitest";
import { droppedAs, firstToOpen } from "./useFileDrop";

it("opens the answers and not the questionnaire that was dropped with them", () => {
  expect(firstToOpen(["C:\\a\\questions.PDF", "C:\\a\\answers.xlsx"])).toBe("C:\\a\\answers.xlsx");
  expect(firstToOpen(["/a/photo.png", "/a/questions.docx"])).toBe("/a/questions.docx");
  expect(firstToOpen(["/a/photo.png"])).toBeUndefined();
});

it("knows a thesis, a whole study, an output of SPSS and data by their names", () => {
  expect(["C:\\x\\a.tsout", "/x/رسالتي.TSMOVE", "/x/a.spv", "/x/a.sav", "/x/a.png", "/x/tsmove"].map(droppedAs)).toEqual(["thesis", "study", "spss", "data", null, null]);
});
