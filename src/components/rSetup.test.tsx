import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { api, type GettingR } from "../api/client";
import { I18nProvider } from "../i18n";
import { rSetupText } from "../i18n/rSetup";
import type { RuntimeSnapshot } from "../types/domain";
import { RSetup } from "./RSetup";

const t = rSetupText.en;
const idle: GettingR = { running: false, step: null, problem: null };
const missing = { rAvailable: false, rProblem: "missing", packages: [], host: {} } as unknown as RuntimeSnapshot;
let now: GettingR;
const changed = vi.fn();
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const open = async (inApp = true) => {
  vi.spyOn(api, "isTauri").mockReturnValue(inApp);
  render(<I18nProvider><RSetup runtime={missing} onRuntimeChange={changed} /></I18nProvider>);
  await wait(0);
};

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  now = idle;
  vi.spyOn(api, "getRProgress").mockImplementation(async () => now);
  vi.spyOn(api, "startGetR").mockImplementation(async () => {
    now = { running: true, step: { step: "downloading", done: 30e6, total: 90e6 }, problem: null };
  });
  vi.spyOn(api, "stopGetR").mockImplementation(async () => {
    now = { ...idle, problem: "stopped" };
  });
  vi.spyOn(api, "setRscriptPath").mockResolvedValue({ ...missing, rAvailable: true });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  changed.mockClear();
});
const press = async (name: string) => {
  fireEvent.click(screen.getByRole("button", { name }));
  await wait(0);
};

it("gets R at the press of a button, tells how far it is, and looks for R afterwards", async () => {
  await open();
  expect(api.startGetR).not.toHaveBeenCalled();
  await press(t.get);
  expect(screen.getByText(t.megabytes(30, 90))).toBeTruthy();
  now = { running: true, step: { step: "installing" }, problem: null };
  await wait(600);
  expect(screen.getByText(t.installing)).toBeTruthy();
  expect(screen.queryByRole("button", { name: t.stop })).toBeNull();
  now = idle;
  await wait(600);
  expect(changed).toHaveBeenCalledWith(expect.objectContaining({ rAvailable: true }));
});

it("says why there is no R, and tries again with the same button", async () => {
  await open();
  await press(t.get);
  now = { ...idle, problem: "refused" };
  await wait(600);
  expect(screen.getByRole("alert").textContent).toBe(t.problem.refused);
  expect(changed).not.toHaveBeenCalled();
  await press(t.get);
  expect(screen.queryByRole("alert")).toBeNull();
  expect(api.startGetR).toHaveBeenCalledTimes(2);
});

it("goes on after a lost answer, and says when the start itself fails", async () => {
  await open();
  await press(t.get);
  vi.mocked(api.getRProgress).mockRejectedValueOnce("lost");
  await wait(600);
  now = { ...idle, problem: "offline" };
  await wait(600);
  expect(screen.getByRole("alert").textContent).toBe(t.problem.offline);
  vi.mocked(api.startGetR).mockRejectedValueOnce("no command");
  await press(t.get);
  expect(screen.getByRole("alert").textContent).toBe("no command");
});

it("stops without calling it a problem", async () => {
  await open();
  await press(t.get);
  await press(t.stop);
  await wait(600);
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.getByRole("button", { name: t.get })).toBeTruthy();
});

it("goes on showing a download that was started on another page", async () => {
  now = { running: true, step: { step: "downloading", done: 0, total: 0 }, problem: null };
  await open();
  expect(screen.getByRole("button", { name: t.stop })).toBeTruthy();
});

it("offers only the steps by hand where the app cannot install programs", async () => {
  await open(false);
  expect(screen.queryByRole("button", { name: t.get })).toBeNull();
  expect(screen.getByRole("button", { name: t.download })).toBeTruthy();
});
