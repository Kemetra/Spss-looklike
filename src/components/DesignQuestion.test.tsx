import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { I18nProvider } from "../i18n";
import type { AnalysisKind, DatasetSummary, Design, DesignRecord } from "../types/dataAnalysis";
import { NO_PREPARATION } from "../views/analysisChoices";
import type { SheetSays } from "../views/sheetDesign";
import { DesignFit, DesignQuestion } from "./DesignQuestion";

const column = (key: string, name: string, distinct: number) => ({ key, name, kind: "text", valid: 120, missing: 0, distinct, answers: [], suspectCodes: [] });
const file = (design?: Omit<DesignRecord, "units" | "shared">, shared = 120, patch = {}) =>
  ({ rows: 120, fileName: "f.csv", columns: [column("V1", "Branch", 60), column("V2", "Role", 2), column("V3", "Number", 120), column("V4", "Lesson", 2)], joined: null, ...(design ? { design: { ...design, units: 60, shared } } : { designSign: { unit: "V1", role: "V2" } }), ...patch }) as unknown as DatasetSummary;
const show = (data: DatasetSummary, design?: Design, onJoin?: () => void) => {
  const save = vi.fn(async (_: Design | undefined): Promise<unknown> => null);
  render(
    <I18nProvider initialLocale="en">
      <DesignQuestion data={data} preparation={{ ...NO_PREPARATION, design }} busy={false} onSave={save} onJoin={onJoin} />
    </I18nProvider>,
  );
  return save;
};
const press = (name: RegExp | string) => fireEvent.click(screen.getByRole("button", { name }));

it("offers what the file shows, and saves only what the person says", async () => {
  const save = show(file());
  expect(screen.getByText(/Several rows have the same “Branch”\. Do they go together/)).toBeTruthy();
  // The sign is no answer: nothing is chosen, and nothing can be saved.
  screen.getAllByRole("radio").forEach((r) => expect((r as HTMLInputElement).checked).toBe(false));
  expect((screen.getByRole("button", { name: "Save the answer" }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole("radio", { name: /Some rows are pairs/ }));
  const list = screen.getByRole("combobox") as HTMLSelectElement;
  expect(list.value).toBe("V1");
  // A column with another value in every row names no pair.
  expect([...list.options].map((o) => o.text)).toEqual(["Choose...", "Branch", "Role", "Lesson", "No column says it"]);
  expect(save).not.toHaveBeenCalled();
  press("Save the answer");
  await waitFor(() => expect(save).toHaveBeenCalledWith({ rows: "pairs", unit: "V1" }));
});

it("takes that every row is another person, and that no column names the places", async () => {
  const save = show(file());
  fireEvent.click(screen.getByRole("radio", { name: /come from places/ }));
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "none" } });
  expect(screen.getByText(/the app cannot see which rows go together/)).toBeTruthy();
  press("Save the answer");
  await waitFor(() => expect(save).toHaveBeenLastCalledWith({ rows: "places", unit: null }));
});

it("shows a saved answer, changes it, and takes it back", async () => {
  const onJoin = vi.fn();
  const save = show(file({ rows: "pairs", unit: "Branch" }), { rows: "pairs", unit: "V1" }, onJoin);
  expect(screen.getByText(/The answers were collected in pairs, by “Branch” \(60 in all\)/)).toBeTruthy();
  expect(screen.getByText("120 of 120 rows share theirs with another row. Different ones: 60.")).toBeTruthy();
  expect(screen.queryByRole("radio")).toBeNull();
  press("Put them in one row (step 3)");
  expect(onJoin).toHaveBeenCalled();
  press("Change the answer");
  fireEvent.click(screen.getByRole("radio", { name: /Every row is another person/ }));
  press("Leave it as it was");
  expect(save).not.toHaveBeenCalled();
  press("Change the answer");
  expect((screen.getByRole("radio", { name: /Some rows are pairs/ }) as HTMLInputElement).checked).toBe(true);
  press("Take the answer back");
  await waitFor(() => expect(save).toHaveBeenCalledWith(undefined));
});

const CHANCE = "Did chance decide who came into which group?";
const saveButton = () => screen.getByRole("button", { name: "Save the answer" }) as HTMLButtonElement;

it("asks of chance and the groups once the rows are known, and saves without an answer to it", async () => {
  const save = show(file());
  expect(screen.queryByRole("radiogroup", { name: CHANCE })).toBeNull();
  fireEvent.click(screen.getByRole("radio", { name: /Every row is another person/ }));
  const asked = within(screen.getByRole("radiogroup", { name: CHANCE }));
  asked.getAllByRole("radio").forEach((r) => expect((r as HTMLInputElement).checked).toBe(false));
  press("Save the answer");
  await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
  expect(save.mock.calls[0][0]).toStrictEqual({ rows: "apart", unit: null });
});

it("wants the column of the groups after a yes, and offers one more", async () => {
  const save = show(file());
  fireEvent.click(screen.getByRole("radio", { name: /Every row is another person/ }));
  fireEvent.click(screen.getByRole("radio", { name: /^Yes, as when lots are drawn/ }));
  expect(saveButton().disabled).toBe(true);
  const first = screen.getByRole("combobox", { name: "The column that names the group" }) as HTMLSelectElement;
  // Sixty different answers are no groups that somebody formed.
  expect([...first.options].map((o) => o.text)).toEqual(["Choose...", "Role", "Lesson", "No column says it"]);
  fireEvent.change(first, { target: { value: "V2" } });
  const second = screen.getByRole("combobox", { name: /^Another column/ }) as HTMLSelectElement;
  expect([...second.options].map((o) => o.text)).toEqual(["No other", "Lesson"]);
  fireEvent.change(second, { target: { value: "V4" } });
  press("Save the answer");
  await waitFor(() => expect(save).toHaveBeenLastCalledWith({ rows: "apart", unit: null, chance: { decided: true, groups: ["V2", "V4"] } }));
  // One that is taken out leaves the other.
  fireEvent.change(screen.getByRole("combobox", { name: "The column that names the group" }), { target: { value: "" } });
  expect((screen.getByRole("combobox", { name: "The column that names the group" }) as HTMLSelectElement).value).toBe("V4");
});

it("takes that no column holds the groups, and that chance did not decide", async () => {
  const save = show(file());
  fireEvent.click(screen.getByRole("radio", { name: /Every row is another person/ }));
  fireEvent.click(screen.getByRole("radio", { name: /^Yes, as when lots are drawn/ }));
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "none" } });
  expect(screen.getByText(/the app cannot tell these groups from others/)).toBeTruthy();
  press("Save the answer");
  await waitFor(() => expect(save).toHaveBeenLastCalledWith({ rows: "apart", unit: null, chance: { decided: true, groups: null } }));
  // A column that was chosen before does not go along with a no.
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "V2" } });
  fireEvent.click(screen.getByRole("radio", { name: /^No, or the study has no such groups/ }));
  expect(screen.queryByRole("combobox")).toBeNull();
  press("Save the answer");
  await waitFor(() => expect(save).toHaveBeenLastCalledWith({ rows: "apart", unit: null, chance: { decided: false, groups: null } }));
});

it("shows what was said of chance, and keeps it when only the rows change", async () => {
  const apart = { rows: "apart" as const, unit: null };
  const save = show(file(apart), { ...apart, chance: { decided: true, groups: ["V2"] } });
  expect(screen.getByText("Chance decided who came into which group of “Role” (random assignment).")).toBeTruthy();
  press("Change the answer");
  fireEvent.click(screen.getByRole("radio", { name: /come from places/ }));
  fireEvent.change(screen.getByRole("combobox", { name: /The column that names the place/ }), { target: { value: "V1" } });
  press("Save the answer");
  await waitFor(() => expect(save).toHaveBeenLastCalledWith({ rows: "places", unit: "V1", chance: { decided: true, groups: ["V2"] } }));
});

it("says that nobody has said it yet, and knows the column where two people stand in one row", () => {
  const apart = { rows: "apart" as const, unit: null };
  show(file(apart), apart);
  expect(screen.getByText("Not said yet: whether chance decided who came into which group.")).toBeTruthy();
  cleanup();
  const pairs = { rows: "pairs" as const, unit: "V1" };
  const joined = { unit: "Branch", fileColumns: ["Branch", "Role", "Number", "Lesson"] };
  show(file({ ...pairs, unit: "Branch" }, 0, { joined, columns: [column("V1", "Branch", 60), column("V4a", "Lesson (a)", 2)] }), { ...pairs, chance: { decided: true, groups: ["V4"] } });
  expect(screen.getByText("Chance decided who came into which group of “Lesson” (random assignment).")).toBeTruthy();
});

it("can be answered while two people stand in one row, by the columns of the file", async () => {
  const pairs = { rows: "pairs" as const, unit: "V1" };
  const joined = { unit: "Branch", fileColumns: ["Branch", "Role", "Number", "Lesson"] };
  const columns = [column("V1", "Branch", 60), column("V4a", "Lesson (a)", 2), column("V4b", "Lesson (b)", 2)];
  const before = [column("V1", "Branch", 60), column("V2", "Role", 2), column("V3", "Number", 120), column("V4", "Lesson", 2)];
  const save = show(file({ ...pairs, unit: "Branch" }, 0, { joined: { ...joined, before }, columns }), pairs);
  press("Say whether chance decided the groups");
  // How the rows go together is settled until they are taken apart.
  expect(screen.queryByRole("radio", { name: /Every row is another person/ })).toBeNull();
  expect(screen.queryByRole("button", { name: "Take the answer back" })).toBeNull();
  expect((screen.getByRole("button", { name: "Save the answer" }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole("radio", { name: /^Yes, as when lots are drawn/ }));
  const list = screen.getByRole("combobox") as HTMLSelectElement;
  expect([...list.options].map((o) => o.textContent)).toEqual(["Choose...", "Role", "Lesson", "No column says it"]);
  fireEvent.change(list, { target: { value: "V4" } });
  press("Save the answer");
  await waitFor(() => expect(save).toHaveBeenLastCalledWith({ ...pairs, chance: { decided: true, groups: ["V4"] } }));
});

it("says when nobody shares the column that was named", () => {
  show(file({ rows: "pairs", unit: "Number" }, 0), { rows: "pairs", unit: "V3" }, () => undefined);
  expect(screen.getByText(/No two rows have the same “Number”/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Put them in one row/ })).toBeNull();
});

it("warns before a run that does not suit the rows, and leads to what does", () => {
  const onNested = vi.fn();
  const fit = (kind: AnalysisKind, data: DatasetSummary, design?: Design) => (
    <I18nProvider initialLocale="en">
      <DesignFit data={data} preparation={{ ...NO_PREPARATION, design }} asked={{ kind }} onJoin={() => undefined} onNested={onNested} />
    </I18nProvider>
  );
  const inPairs: Design = { rows: "pairs", unit: "V1" };
  const { rerender } = render(fit("compare_groups", file({ rows: "pairs", unit: "Branch" }), inPairs));
  expect(screen.getByRole("status").textContent).toMatch(/will not count for or against a hypothesis.*Then use “Same people measured more than once”/);
  expect(screen.getByRole("button", { name: "Put them in one row (step 3)" })).toBeTruthy();
  press("Use “People inside places”");
  expect(onNested).toHaveBeenCalledWith("V1");
  // Nobody said anything, every row is another person, or the analysis only counts.
  for (const quiet of [fit("compare_groups", file()), fit("compare_groups", file({ rows: "apart", unit: null }, 0), { rows: "apart", unit: null }), fit("descriptives", file({ rows: "pairs", unit: "Branch" }), inPairs)]) {
    rerender(quiet);
    expect(screen.queryByRole("status")).toBeNull();
  }
  rerender(fit("regression", file({ rows: "places", unit: "Branch" }), { rows: "places", unit: "V1" }));
  expect(screen.getByRole("status").textContent).toMatch(/does not allow for people of one place being alike/);
});

const told = (patch: Partial<SheetSays> = {}): SheetSays => ({ offers: [{ rows: "pairs", unit: "V1", name: "Branch" }], role: { key: "V2", name: "Role", people: ["manager", "deputy"] }, conflicts: [], ...patch });
const withSheet = (says: SheetSays, design?: Design) => {
  const save = vi.fn(async (_: Design | undefined): Promise<unknown> => null);
  render(
    <I18nProvider initialLocale="en">
      <DesignQuestion data={design ? file({ rows: design.rows, unit: "Branch" }) : file()} preparation={{ ...NO_PREPARATION, design }} busy={false} onSave={save} says={says} />
    </I18nProvider>,
  );
  return save;
};

it("offers what the sheet for the answers said, and takes it only when it is pressed", async () => {
  const save = withSheet(told());
  expect(screen.getByText(/People answer in pairs, by “Branch”\. “Role” tells who of the two answered: first “manager”, then “deputy”\./)).toBeTruthy();
  screen.getAllByRole("radio").forEach((r) => expect((r as HTMLInputElement).checked).toBe(false));
  expect(save).not.toHaveBeenCalled();
  press("Yes, some rows are pairs");
  await waitFor(() => expect(save).toHaveBeenCalledWith({ rows: "pairs", unit: "V1" }));
});

it("takes along what was already said of chance", async () => {
  const save = withSheet(told());
  fireEvent.click(screen.getByRole("radio", { name: /^Some rows are pairs/ }));
  fireEvent.click(within(screen.getByRole("radiogroup", { name: /chance/i })).getAllByRole("radio")[1]);
  press("Yes, some rows are pairs");
  await waitFor(() => expect(save).toHaveBeenCalledWith({ rows: "pairs", unit: "V1", chance: { decided: false, groups: null } }));
});

it("shows what does not fit the sheet, before and after the answer", () => {
  withSheet(told({ offers: [], role: null, conflicts: [{ code: "alone", name: "Number" }] }));
  expect(screen.getByText(/no two rows of this file have the same one/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: /^Yes/ })).toBeNull();
  cleanup();
  withSheet(told(), { rows: "places", unit: "V1" });
  expect(screen.getByText(/says something else: People answer in pairs, by “Branch”\./)).toBeTruthy();
  cleanup();
  withSheet(told(), { rows: "pairs", unit: "V1" });
  expect(screen.queryByText(/says something else/)).toBeNull();
});
