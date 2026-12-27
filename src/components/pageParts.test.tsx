import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../i18n";
import type { DataColumn } from "../types/dataAnalysis";
import { DotColumn } from "./DotColumn";
import { EmptyState } from "./EmptyState";
import { PageHeader } from "./PageHeader";

const shown = (part: React.ReactNode) => render(<I18nProvider initialLocale="ar">{part}</I18nProvider>).container;

describe("the parts that every page shares", () => {
  it("has the way back above the title", () => {
    const open = vi.fn();
    const head = shown(<PageHeader title="فصل النتائج" back={{ label: "الرسالة", onClick: open }} />).querySelector(".page-header")!;
    fireEvent.click(screen.getByRole("button", { name: "الرسالة" }));
    expect(open).toHaveBeenCalledOnce();
    expect(head.querySelector(".page-back")!.nextElementSibling!.tagName).toBe("H1");
  });

  it("gives an empty page the head of every other page", () => {
    const page = shown(<EmptyState title="لا نتائج بعد" description="شغّل تحليلًا أولًا." action={<button type="button">التحليل</button>} />);
    expect(page.querySelector(".page-header h1")!.textContent).toBe("لا نتائج بعد");
    expect(page.querySelector(".page-header button")).toBeNull();
  });

  it("draws a column without its name where the name stands beside it", () => {
    const column = { key: "V1", name: "العمر", kind: "number", labelled: false, missing: 0, valid: 3, low: 1, high: 2, answers: [{ value: 1, text: "1", count: 2 }, { value: 2, text: "2", count: 1 }] } as unknown as DataColumn;
    const strip = shown(<DotColumn column={column} strip />);
    expect(strip.querySelectorAll("circle")).toHaveLength(3);
    expect(strip.textContent).not.toContain("العمر");
  });
});
