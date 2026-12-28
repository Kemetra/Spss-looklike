import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { I18nProvider } from "../i18n";
import { damagedText } from "../i18n/damaged";
import { PageGuard } from "./PageGuard";

let broken = true;
const Page = () => {
  if (broken) throw new TypeError("themes is not iterable");
  return <p>the page</p>;
};
beforeEach(() => {
  broken = true;
  // React writes every such error to the console too.
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

it.each(["en", "ar"] as const)("says what happened in the place of a page that cannot be drawn, and goes on (%s)", (locale) => {
  const t = damagedText[locale];
  const onHome = vi.fn(() => { broken = false; });
  render(<I18nProvider initialLocale={locale}><p>beside it</p><PageGuard onHome={onHome}><Page /></PageGuard></I18nProvider>);
  const box = screen.getByRole("alert");
  expect([box.textContent?.includes(t.title), box.textContent?.includes(t.text), box.textContent?.includes("themes is not iterable")]).toEqual([true, true, true]);
  expect(screen.getByText("beside it")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: t.retry }));
  expect(screen.getByRole("alert")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: t.home }));
  expect(onHome).toHaveBeenCalledOnce();
  expect(screen.getByText("the page")).toBeTruthy();
});

it("offers to start again when the whole app is behind it", () => {
  render(<I18nProvider initialLocale="en"><PageGuard><Page /></PageGuard></I18nProvider>);
  expect(screen.getByRole("alert").textContent).toContain(damagedText.en.whole);
  expect(screen.getByRole("button", { name: damagedText.en.reopen })).toBeTruthy();
  expect(screen.queryByRole("button", { name: damagedText.en.home })).toBeNull();
});
