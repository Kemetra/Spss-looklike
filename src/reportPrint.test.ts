import { describe, expect, it } from "vitest";

const files = import.meta.glob("../src-tauri/resources/web_report/report.css", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
const css = Object.values(files)[0];
const print = css.slice(css.indexOf("@media print"));

describe("a report page on paper", () => {
  it("takes the light evidence colour, also when it was read in the dark", () => {
    const light = /:root \{[^}]*--mark: (#[0-9a-f]{6});/.exec(css)![1];
    expect(print).toContain(`--mark: ${light};`);
  });
});
