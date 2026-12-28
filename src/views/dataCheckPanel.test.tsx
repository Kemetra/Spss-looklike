import { act, fireEvent, render, screen } from "@testing-library/react";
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

it("says that rows may belong together, until somebody says how the answers were collected", async () => {
  localStorage.setItem("thesis-studio-locale", "en");
  vi.spyOn(api, "checkDataset").mockResolvedValue(nothing);
  const data = { ...file("pairs"), columns: [{ key: "V1", name: "Branch", kind: "text", answers: [], strayText: [], missing: 0 }], designSign: { unit: "V1" } } as unknown as DatasetSummary;
  const onDesign = vi.fn();
  const page = (preparation: object) => (
    <I18nProvider>
      <DataCheckPanel session={{ data, preparation, busy: null, lostSteps: [], prepareWith: async () => null } as unknown as Parameters<typeof DataCheckPanel>[0]["session"]} onCount={() => {}} onDesign={onDesign} />
    </I18nProvider>
  );
  const { rerender } = render(page(NO_PREPARATION));
  await screen.findByText("Rows that may belong together");
  expect(screen.getByText(/Several rows have the same “Branch”/)).toBeTruthy();
  expect(screen.queryByText("We found nothing unusual.")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Say how the answers were collected" }));
  expect(onDesign).toHaveBeenCalledOnce();
  rerender(page({ ...NO_PREPARATION, design: { rows: "apart", unit: null } }));
  expect(await screen.findByText("We found nothing unusual.")).toBeTruthy();
  expect(screen.queryByText("Rows that may belong together")).toBeNull();
});
