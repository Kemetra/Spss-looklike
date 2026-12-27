import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { I18nProvider } from "../i18n";
import { StartPanel } from "./StartPanel";

afterEach(cleanup);

const onOpenData = vi.fn();
const show = (props: { onClose?: () => void; onRegisterPath?: () => Promise<void> } = {}) =>
  render(
    <I18nProvider>
      <StartPanel demoFixtures={[{ label: "Demo: X", path: "/x" } as never]} onRegisterPath={async () => {}} onOpenData={onOpenData} {...props} />
    </I18nProvider>,
  );
const toData = () => screen.queryByRole("button", { name: /My data|بياناتي/ });

it("sends a person with a file of answers to My data", () => {
  show();
  fireEvent.click(toData()!);
  expect(onOpenData).toHaveBeenCalledOnce();
  cleanup();
  // Somebody who has a study open knows what the page is for.
  show({ onClose: () => {} });
  expect(toData()).toBeNull();
});

it("says what to do with a folder that is not ready", async () => {
  show({ onRegisterPath: () => Promise.reject("no manifest.json") });
  fireEvent.click(screen.getByRole("button", { name: "Demo: X" }));
  expect((await screen.findByRole("alert")).textContent).toMatch(/last button|آخر زر/);
});

it("has one strong button", () => {
  const { container } = show();
  expect(container.querySelectorAll(".btn-primary")).toHaveLength(1);
});
