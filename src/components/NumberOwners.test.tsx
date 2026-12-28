import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { I18nProvider } from "../i18n";
import type { OwnersFound } from "../views/numbersInAiText";
import { NumberOwners } from "./NumberOwners";

const show = (found: Partial<OwnersFound>, { locale = "en", ...props }: { marked?: string[]; retold?: boolean; locale?: "ar" | "en" } = {}) => {
  const page = render(
    <I18nProvider initialLocale={locale}>
      <NumberOwners found={{ wrong: [], open: [], ...found }} {...props} />
    </I18nProvider>,
  );
  return page.container.textContent!.replace(/[\u2066\u2069]/g, "");
};
const open = (...said: string[]) => ({ open: said.map((s) => ({ said: s, owner: [] })) });

describe("whose the numbers of an AI text are", () => {
  it("says nothing when every number is known", () => {
    expect(show({})).toBe("");
  });

  it("names the owner that the results have for a number that could not be checked", () => {
    expect(show({ open: [{ said: "0.476", owner: ["Trust"] }, { said: "p = .003", owner: [] }] })).toBe("The app could not check for sure whose numbers these are: 0.476 (in your results it is for “Trust”), p = .003. Compare them with the tables.");
    expect(show({ open: [{ said: "0.476", owner: ["الثقة"] }] }, { locale: "ar" })).toBe("لم يستطع البرنامج أن يتأكد لمن تعود هذه الأرقام: 0.476 (في نتائجك خاص بـ«الثقة»). قارنها بالجداول.");
  });

  it("does not repeat a number that is marked already, and hides no other", () => {
    // The mark holds the number alone, in the digits of the text.
    expect(show(open("35.2%", "0.476", "B = 0.77", "t(116) = 5.93"), { marked: ["35.2", "6", "٠٫٧٧"] })).toBe("The app could not check for sure whose numbers these are: 0.476, t(116) = 5.93. Compare them with the tables.");
    expect(show(open("35.2%"), { marked: ["35.2"] })).toBe("");
  });

  it("calls a number wrong only where the text itself says it", () => {
    const wrong = [{ said: "B = 0.476, p < .001", reason: "It is for “Trust”." }];
    show({ wrong });
    expect(screen.getByRole("alert")).toHaveTextContent("This does not fit your results. Correct it before you use the text:It is for “Trust”.");
    expect(show({ wrong }, { retold: true })).toBe("The app could not check for sure whose numbers these are: B = 0.476, p < .001. Compare them with the tables.");
    // One of the two is marked already, and the other is still to be told.
    expect(show({ wrong }, { retold: true, marked: [".001"] })).toContain("B = 0.476");
  });
});
