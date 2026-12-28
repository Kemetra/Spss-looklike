import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as client from "../api/client";
import { I18nProvider } from "../i18n";
import { explainMove, moveText } from "../i18n/moveStudy";
import core from "../../src-tauri/crates/core/src/study_pack.rs?raw";
import type { FoundFile } from "../types/studyMove";
import { NO_CHOICES, NO_PREPARATION, type SavedSession } from "../views/analysisChoices";
import type { OutputFile } from "../views/outputs";
import { MoveStudy } from "./MoveStudy";

const { api } = client;
const t = moveText.en;
const work = (path: string, patch: Partial<SavedSession> = {}): SavedSession => ({
  v: 1, source: { type: "file", path }, fileName: path, sheet: null, encoding: "UTF-8", sha256: "one", columns: ["a"], rows: 40,
  choices: NO_CHOICES, preparation: NO_PREPARATION, showResult: true, autoUpdate: true, savedAt: "x", ...patch,
});
const study = (...paths: string[]) => ({
  format: "thesis-studio-output", v: 2, savedAt: "now", work: null, items: [], chapter: null,
  data: { open: "d0", all: paths.map((p, i) => ({ id: `d${i}`, name: null, from: null, madeAt: "x", work: work(p) })) },
}) as unknown as OutputFile;
const seen = (state: FoundFile["state"], sha256: string | null = "one"): FoundFile => ({ state, path: null, sha256, size: 1 });

const find = vi.spyOn(api, "findStudyFiles");
const save = vi.spyOn(api, "saveStudyPack");
const pick = vi.spyOn(client, "pickSaveFileDialog");
const onDone = vi.fn();
const onClose = vi.fn();
const state: Record<string, FoundFile> = {};
beforeEach(() => {
  for (const k of Object.keys(state)) delete state[k];
  find.mockReset().mockImplementation(async (files) => files.map((f) => state[f.path] ?? seen("here")));
  save.mockReset().mockResolvedValue(undefined);
  pick.mockReset().mockResolvedValue("/stick/study.tsmove");
  onDone.mockReset();
  onClose.mockReset();
});
afterEach(() => vi.useRealTimers());

const open = async (doc: OutputFile, thesis: string | null = "/a/Mine.tsout", locale: "ar" | "en" = "en") => {
  render(<I18nProvider initialLocale={locale}><MoveStudy study={doc} thesis={thesis} first="/a/Mine.tsmove" onClose={onClose} onDone={onDone} /></I18nProvider>);
  await act(async () => {});
};
const box = (name: string | RegExp) => screen.getByRole<HTMLInputElement>("checkbox", { name });
const make = () => screen.getByRole<HTMLButtonElement>("button", { name: t.make });
const press = (e: HTMLElement) => act(async () => void fireEvent.click(e));

describe("taking a study to another computer", () => {
  it("takes no data file along that was not chosen, and says what that means there", async () => {
    await open(study("/a/one.csv", "/a/two.csv"));
    expect([box(/one\.csv/).checked, box(/two\.csv/).checked, screen.queryByText(t.without) !== null, screen.queryByText(t.warning)]).toEqual([false, false, true, null]);
    await press(make());
    expect(save.mock.lastCall?.slice(0, 2)).toEqual(["/stick/study.tsmove", "Mine"]);
    expect(save.mock.lastCall?.[3].map((f) => f.sha256)).toEqual([null, null]);
    expect(onDone).toHaveBeenCalledWith({ dest: "/stick/study.tsmove", files: 0, left: ["one.csv", "two.csv"] });
  });

  it("asks the person to know what is in the file before people's answers go along", async () => {
    await open(study("/a/one.csv", "/a/two.csv"));
    await press(box(/two\.csv/));
    expect([make().disabled, screen.queryByText(t.warning) !== null]).toEqual([true, true]);
    await press(box(t.ack));
    await press(make());
    expect(save.mock.lastCall?.[3]).toEqual([
      { paths: ["/a/one.csv"], sha256: null, about: { data: ["d0"], readAs: ["one"], results: 0 } },
      { paths: ["/a/two.csv"], sha256: "one", about: { data: ["d1"], readAs: ["one"], results: 0 } },
    ]);
    expect(onDone).toHaveBeenCalledWith({ dest: "/stick/study.tsmove", files: 1, left: ["one.csv"] });
  });

  it("takes all that can go with one tick, names what cannot, and takes a changed file as it is now", async () => {
    state["/a/gone.csv"] = seen("gone", null);
    state["/a/new.csv"] = seen("changed", "two");
    await open(study("/a/one.csv", "/a/gone.csv", "/a/new.csv"));
    expect([box(/gone\.csv/).disabled, screen.queryByText(t.gone) !== null, screen.queryByText(t.changed) !== null]).toEqual([true, true, true]);
    await press(box(t.all));
    await press(box(t.ack));
    await press(make());
    expect(save.mock.lastCall?.[3].map((f) => f.sha256)).toEqual(["one", null, "two"]);
  });

  it("keeps what was ticked when the study comes again with a file in its new place", async () => {
    state["/old/two.csv"] = seen("gone", null);
    const shown = (doc: OutputFile) => <I18nProvider initialLocale="en"><MoveStudy study={doc} thesis="/a/Mine.tsout" first="/a/Mine.tsmove" onClose={onClose} onDone={onDone} /></I18nProvider>;
    const { rerender } = render(shown(study("/a/one.csv", "/old/two.csv")));
    await act(async () => {});
    await press(box(/one\.csv/));
    // In another order, as it is when a file has another place.
    await act(async () => rerender(shown(study("/a/two.csv", "/a/one.csv"))));
    expect([box(/two\.csv/).disabled, box(/two\.csv/).checked, box(/one\.csv/).checked]).toEqual([false, false, true]);
    await press(box(t.ack));
    await press(make());
    expect(save.mock.lastCall?.[3].map((f) => [f.paths[0], f.sha256])).toEqual([["/a/two.csv", null], ["/a/one.csv", "one"]]);
  });

  it("turns to another computer of the network only for a file that the person chose", async () => {
    const far = "\\\\server\\share\\far.csv";
    await open(study("/a/one.csv", far));
    expect(find.mock.calls.flatMap(([files]) => files.map((f) => f.path))).toEqual(["/a/one.csv"]);
    await press(box(/far\.csv/));
    await press(box(t.ack));
    pick.mockResolvedValueOnce(null);
    await press(make());
    expect([find.mock.calls.length, save.mock.calls.length]).toEqual([1, 0]);
    state[far] = seen("gone", null);
    await press(make());
    expect([screen.getByRole("alert").textContent, save.mock.calls.length]).toEqual([t.errors.study_file_gone, 0]);
    state[far] = seen("here", "far");
    await press(make());
    expect([save.mock.lastCall?.[3].map((f) => f.sha256), screen.queryByRole("alert")]).toEqual([[null, "far"], null]);
  });

  it("knows the server that the thesis itself was opened from", async () => {
    await open(study("\\\\server\\share\\a.csv", "\\\\other\\share\\b.csv"), "\\\\server\\share\\Mine.tsout");
    expect(find.mock.calls.flatMap(([files]) => files.map((f) => f.path))).toEqual(["\\\\server\\share\\a.csv"]);
  });

  it("does not name the place that a file left for a new one", async () => {
    const made = (path: string) => ({ id: path, kind: "analysis", title: null, addedAt: "x", aiDraft: null, made: { work: work(path), request: {}, followUp: null }, result: { analysis: "correlation", method: "pearson", outcome: null, group: null, notes: [], rowsUsed: 9, rowsTotal: 9, fileName: "f.csv", sheet: null, fileSha256: "one", rVersion: "4.3.3", appVersion: "0", ranAt: "x", tables: [], missingCodes: [], completeRows: false } });
    for (const p of ["/old/one.csv", "/old/lost.csv"]) state[p] = seen("gone", null);
    await open({ ...study("/new/one.csv"), items: [made("/new/one.csv"), made("/old/one.csv"), made("/old/lost.csv")] } as unknown as OutputFile);
    expect(screen.getAllByRole("checkbox").map((b) => b.closest("label")!.textContent?.match(/\w+\.csv/)?.[0])).toEqual(["one.csv", "lost.csv"]);
  });

  it("tells two files with one name apart by their folders", async () => {
    await open(study("/a/first wave/x.csv", "/a/second wave/X.csv", "/a/first wave/y.csv"));
    expect(screen.getAllByRole("checkbox").slice(1).map((b) => b.closest("label")!.textContent)).toEqual([
      "x.csv in the folder “first wave”, People: 40", "X.csv in the folder “second wave”, People: 40", "y.csv People: 40",
    ]);
  });

  it("stays open with the reason when the file could not be made, and is not closed while it is being written", async () => {
    let fail = (_: unknown) => {};
    save.mockImplementationOnce(() => new Promise((_, no) => (fail = no)));
    await open(study());
    expect(screen.queryByText(t.noFiles)).not.toBeNull();
    await press(make());
    const cancel = screen.getByRole<HTMLButtonElement>("button", { name: "Cancel" });
    expect([make().disabled, cancel.disabled, screen.getByRole("status").textContent]).toEqual([true, true, t.making]);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => fail("data_error|disk_full|"));
    expect([screen.getByRole("alert").textContent, make().disabled, onDone.mock.calls.length]).toEqual([explainMove("data_error|disk_full|", "en"), false, 0]);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
  });

  it("says that the output of scripts goes along, and passes over the file behind numbers from before", async () => {
    const analysis = { analysis: "correlation", method: "pearson", outcome: null, group: null, notes: [], rowsUsed: 9, rowsTotal: 9, fileName: "f.csv", sheet: null, fileSha256: "one", rVersion: "4.3.3", appVersion: "0", ranAt: "x", tables: [], missingCodes: [], completeRows: false };
    const made = (path: string) => ({ work: work(path), request: {}, followUp: null });
    state["/a/before.csv"] = seen("gone", null);
    const doc = study("/a/one.csv");
    await open(doc);
    expect(screen.queryByText(t.printed)).toBeNull();
    cleanup();
    const items = [{ id: "1", kind: "analysis", title: null, addedAt: "x", aiDraft: null, result: analysis, made: made("/a/one.csv"), earlier: [{ result: analysis, made: made("/a/before.csv") }, { result: analysis, made: made("/a/kept.csv") }] }, { id: "2", kind: "script" }];
    await open({ ...doc, items } as unknown as OutputFile);
    expect([screen.queryByText(t.printed) !== null, screen.queryByText(/before\.csv/), box(/kept\.csv/).closest("label")!.textContent]).toEqual([true, null, `kept.csv People: 40, ${t.before}`]);
    await press(make());
    // The list in the file knows it all the same, so that no folder is named.
    expect(save.mock.lastCall?.[3].map((f) => f.paths[0])).toEqual(["/a/one.csv", "/a/before.csv", "/a/kept.csv"]);
    expect(onDone.mock.lastCall?.[0].left).toEqual(["one.csv", "kept.csv"]);
  });

  it("keeps the keyboard inside, also where the first file cannot be chosen", async () => {
    state["/a/lost.csv"] = seen("gone", null);
    await open(study("/a/lost.csv", "/a/one.csv"));
    const tab = (shiftKey = false) => fireEvent.keyDown(document, { key: "Tab", shiftKey });
    make().focus();
    tab();
    expect(document.activeElement).toBe(box(/one\.csv/));
    tab(true);
    expect(document.activeElement).toBe(make());
    (document.activeElement as HTMLElement).blur();
    tab();
    expect(document.activeElement).toBe(box(/one\.csv/));
  });

  it("is named after its file while the thesis has none", async () => {
    pick.mockResolvedValue("C:\\Users\\x\\رسالتي.TSMOVE");
    await open(study(), null);
    await press(make());
    expect(save.mock.lastCall?.[1]).toBe("رسالتي");
  });
});

it("has words in both languages for every reason of the engine", () => {
  const codes = [...new Set([...core.matchAll(/"(study_[a-z_]+)"/g)].map((m) => m[1]))];
  expect(codes.length).toBeGreaterThan(7);
  for (const l of ["ar", "en"] as const) for (const code of codes) expect(explainMove(`data_error|${code}|`, l), code).toBe(moveText[l].errors[code]);
  expect(Object.keys(moveText.ar.errors)).toEqual(Object.keys(moveText.en.errors));
});
