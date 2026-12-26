import { expect, it } from "vitest";
import { firstToOpen } from "./useFileDrop";

it("opens the answers and not the questionnaire that was dropped with them", () => {
  expect(firstToOpen(["C:\\a\\questions.PDF", "C:\\a\\answers.xlsx"])).toBe("C:\\a\\answers.xlsx");
  expect(firstToOpen(["/a/photo.png", "/a/questions.docx"])).toBe("/a/questions.docx");
  expect(firstToOpen(["/a/photo.png"])).toBeUndefined();
});
