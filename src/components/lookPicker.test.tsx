import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it } from "vitest";
import { I18nProvider } from "../i18n";
import { LOOK_STYLES, changeLook } from "../look";
import { LookSettings } from "./LookPicker";

beforeEach(() => changeLook({ style: "app" }));

it("marks the chosen look, and only that one, with a tick", () => {
  const { container } = render(<I18nProvider><LookSettings /></I18nProvider>);
  const ticked = () => [...container.querySelectorAll(".look-choice")].map((c) => c.querySelector(".look-tick") !== null);
  expect(ticked()).toEqual(LOOK_STYLES.map((s) => s === "app"));
  fireEvent.click(screen.getAllByRole("radio")[LOOK_STYLES.indexOf("apa")]);
  expect(ticked()).toEqual(LOOK_STYLES.map((s) => s === "apa"));
});

it("shows every look on white", () => {
  const { container } = render(<I18nProvider><LookSettings /></I18nProvider>);
  expect(container.querySelectorAll(".look-choice .look-sample.on-paper")).toHaveLength(LOOK_STYLES.length);
});
