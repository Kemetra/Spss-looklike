import { act, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { api } from "../api/client";
import { I18nProvider } from "../i18n";
import type { DataCheck, DatasetSummary } from "../types/dataAnalysis";
import { NO_PREPARATION } from "./analysisChoices";
import { DataCheckPanel } from "./DataCheckPanel";

const nothing = { odd: [], incomplete: [], incompleteTotal: 0, repeated: [], repeatedTotal: 0, twice: [], below: [], hidden: [], several: [], sameAnswer: [], sameAnswerTotal: 0, spellings: [], smallGroups: [], likeItems: 9 } as unknown as DataCheck;
const file = (token: string) => ({ token, sha256: token, fileName: "f.csv", sheet: null, sheets: [], encoding: null, rows: 9, preview: [], columns: [] }) as unknown as DatasetSummary;

it("does not say that a file is in order while it could not be looked through, nor keep the error of the version before", async () => {
  localStorage.setItem("thesis-studio-locale", "en");
  const check = vi.spyOn(api, "checkDataset").mockResolvedValue(nothing);
  const page = (token: string) => (
    <I18nProvider>
      <DataCheckPanel session={{ data: file(token), preparation: NO_PREPARATION, busy: null, prepareWith: async () => null } as unknown as Parameters<typeof DataCheckPanel>[0]["session"]} onCount={() => {}} />
    </I18nProvider>
  );
  const { rerender } = render(page("one"));
  await act(async () => {});
  const clean = () => screen.queryByText("We found nothing unusual.");
  expect(clean()).not.toBeNull();
  check.mockRejectedValue("data_error|file_changed|");
  rerender(page("two"));
  await act(async () => {});
  expect(clean()).toBeNull();
  check.mockResolvedValue(nothing);
  rerender(page("three"));
  await act(async () => {});
  expect(clean()).not.toBeNull();
  expect(screen.queryByText(/Open the file again/)).toBeNull();
});
