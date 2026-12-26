import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../api/client";
import { I18nProvider } from "../i18n";
import { SavedFiles } from "./SavedFiles";
import page from "./SavedFiles.tsx?raw";
import core from "../../src-tauri/crates/core/src/output_file.rs?raw";

const show = (files: string[], said?: string) => render(<I18nProvider initialLocale="ar"><SavedFiles files={files}>{said}</SavedFiles></I18nProvider>);
const names = () => screen.getAllByRole("button").map((b) => b.textContent);

beforeEach(() => {
  vi.spyOn(api, "isTauri").mockReturnValue(true);
});
afterEach(() => vi.restoreAllMocks());

describe("what is said after a file was saved", () => {
  it("names the file and offers to open it and to show where it is", async () => {
    const open = vi.spyOn(api, "openSaved").mockResolvedValue();
    const where = vi.spyOn(api, "showSaved").mockResolvedValue();
    show(["C:\\رسالتي\\النتائج.docx"]);
    expect(screen.getByRole("status").textContent).toBe("تم الحفظ: النتائج.docx");
    expect(names()).toEqual(["افتحه", "اعرضه في مجلده"]);
    await act(async () => void fireEvent.click(screen.getByText("افتحه")));
    await act(async () => void fireEvent.click(screen.getByText("اعرضه في مجلده")));
    expect(open).toHaveBeenCalledWith("C:\\رسالتي\\النتائج.docx");
    expect(where).toHaveBeenCalledWith("C:\\رسالتي\\النتائج.docx");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("opens each of two files by its name, and their folder once", () => {
    show(["/x/a.docx", "/x/a - English.docx"]);
    expect(names().map((n) => n!.replace(/[\u2066-\u2069\u200e\u200f]/g, ""))).toEqual(["افتح a.docx", "افتح a - English.docx", "اعرضهما في مجلدهما"]);
  });

  it("never offers to open a file that can run", () => {
    show(["/x/code.R"], "تم الحفظ");
    expect(names()).toEqual(["اعرضه في مجلده"]);
  });

  it("offers nothing in a browser, which keeps its own list of files", () => {
    vi.spyOn(api, "isTauri").mockReturnValue(false);
    show(["a.svg"]);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it.each([
    ["saved_gone", "لم يعد في مكانه"],
    ["saved_no_program", "لا يوجد على هذا الجهاز برنامج"],
    ["saved_failed", "لم يُفتح الملف من هنا"],
  ])("says why it did not open: %s", async (code, words) => {
    vi.spyOn(api, "openSaved").mockRejectedValue(`data_error|${code}|`);
    show(["/x/a.pdf"]);
    await act(async () => void fireEvent.click(screen.getByText("افتحه")));
    expect(screen.getByRole("alert").textContent).toContain(words);
  });

  it("offers the kinds that the desktop app agrees to", () => {
    const kinds = (text: string) => [.../const OPENS[^=]*= \[([^\]]*)\]/.exec(text)![1].matchAll(/"(\w+)"/g)].map((m) => m[1]);
    expect(kinds(page).length).toBeGreaterThan(10);
    expect(kinds(page)).toEqual(kinds(core));
  });
});
