import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import * as client from "../api/client";
import { I18nProvider } from "../i18n";
import { thesesText } from "../i18n/theses";
import type { SpssSaved } from "../types/dataAnalysis";
import { useDataForSpss } from "./useDataForSpss";
import type { Notice } from "./useTheses";

const nothing: SpssSaved = { questions: [], answers: [], texts: [], missing: [], left: [], sets: [], weightedBy: null, weightLeft: null };
const save = vi.spyOn(client.api, "saveDataset");
beforeEach(() => {
  vi.spyOn(client, "pickSaveFileDialog").mockResolvedValue("/T/answers.sav");
  save.mockReset().mockResolvedValue(nothing);
});

async function saved(locale: "ar" | "en" = "en") {
  const notices: (Notice | null)[] = [];
  const session = { data: { token: "t", fileName: "answers.xlsx" }, setBusy: () => {} } as unknown as Parameters<typeof useDataForSpss>[0];
  const theses = { setNotice: (n: Notice | null) => notices.push(n) } as unknown as Parameters<typeof useDataForSpss>[1];
  const { result } = renderHook(() => useDataForSpss(session, theses), { wrapper: ({ children }: { children: ReactNode }) => <I18nProvider initialLocale={locale}>{children}</I18nProvider> });
  await act(() => result.current());
  const notice = notices.at(-1)!;
  return { notice, lines: notice.lines.map((line) => line(thesesText[locale], locale)) };
}

it("only says where the file is when SPSS took everything", async () => {
  const { notice, lines } = await saved();
  expect(save).toHaveBeenCalledWith("t", "/T/answers.sav");
  expect(notice.files).toEqual(["/T/answers.sav"]);
  expect(notice.warn).toBeUndefined();
  expect(lines).toHaveLength(1);
});

it("names what SPSS has no room for, and the weight that it will use, and stays until it is read", async () => {
  save.mockResolvedValue({ questions: ["long one"], answers: [], texts: ["essay"], missing: ["income", "age"], left: ["region"], sets: ["$media"], weightedBy: "w", weightLeft: null });
  for (const locale of ["en", "ar"] as const) {
    const { notice, lines } = await saved(locale);
    expect(notice.warn).toBe(true);
    expect(lines).toHaveLength(7);
    expect(lines[1]).toContain("long one");
    expect(lines[2]).toContain("essay");
    expect(lines[3]).toMatch(/income.*age/);
    expect(lines[4]).toContain("region");
    expect(lines[5]).toContain("$media");
    expect(lines[6]).toContain("SPSS");
  }
  save.mockResolvedValue({ ...nothing, weightLeft: "w" });
  const { notice, lines } = await saved();
  expect(notice.warn).toBe(true);
  expect(lines[1]).toMatch(/“.?w.?”. The new file does not/);
});
