import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { api } from "../api/client";
import { I18nProvider } from "../i18n";
import { rSetupText } from "../i18n/rSetup";
import type { RuntimeSnapshot } from "../types/domain";
import { SettingsView } from "./SettingsView";

it("goes back to the R that the app finds when the typed place has none", async () => {
  const answer = (rAvailable: boolean) => ({ rAvailable, packages: [], missingRequiredPackages: [], host: {} }) as unknown as RuntimeSnapshot;
  const set = vi.spyOn(api, "setRscriptPath").mockImplementation(async (place) => answer(place === null));
  const changed = vi.fn();
  render(<I18nProvider><SettingsView runtime={null} adapters={[]} activeWorkspace={null} thesis={null} claude={{ on: false, open: false, error: null, calls: [], turn: () => {} }} onRuntimeChange={changed} /></I18nProvider>);
  fireEvent.change(screen.getByRole("textbox", { name: /R/ }), { target: { value: "C:\\wrong" } });
  fireEvent.click(screen.getByRole("button", { name: /^(Find R|ابحث عن R)$/ }));
  await waitFor(() => expect(changed).toHaveBeenCalledWith(expect.objectContaining({ rAvailable: true })));
  expect(set).toHaveBeenLastCalledWith(null);
  expect([rSetupText.ar.notThere, rSetupText.en.notThere]).toContain(screen.getByRole("alert").textContent);
});
