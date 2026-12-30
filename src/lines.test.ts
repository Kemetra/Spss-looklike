import { describe, expect, it } from "vitest";

const styles = import.meta.glob("./styles/*.css", { query: "?raw", import: "default", eager: true }) as Record<string, string>;

/** A hairline in one of the quiet colours, which is how one area was divided from another. */
const LINE = /border(-[a-z]+)*:\s*1px\s+(solid|dashed)\s+var\(--(border-subtle|pane-line|shell-line)\)/;

/** Where a line belongs: tables, drawn charts, things typed in, and lists that hang over the page. */
const ALLOWED = [
  /\b(table|thead|tbody|tr|th|td)\b|-table\b|\.table-/,
  /\.(input|select|textarea|find|da-check)\b/,
  /\.(menu|dialog|act-list|find-list)\b/,
  // A box that opens over the page, and the drawing that an R script made.
  /\.rq-pop\b|\.rs-plot img\b/,
];

/** The edges of the frame, the paper that holds what belongs together, and the rows of the start page. Whole selectors, so that no other area gets one by itself. */
const EDGES = [".topbar", ".sidebar", ".nav-pages", ".gate-item, .ms-part, .look-choice, .disclosure", ".blocks > .sheet, .blocks > .disclosure", ".home :is(.index, .recent) > li + li", ".th-page .sheet, .cw-part[data-open], .pp-file"];

const dividing = () =>
  Object.entries(styles).flatMap(([file, css]) =>
    [...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter(([, , body]) => LINE.test(body))
      .map(([, selector]) => ({ file, selector: selector.trim().replace(/\s+/g, " ") })),
  );

describe("the pages", () => {
  it("have a thin line around the frame and the paper, and none that divides two areas of a page", () => {
    expect(dividing().filter(({ selector }) => !EDGES.includes(selector) && !ALLOWED.some((a) => a.test(selector)))).toEqual([]);
  });
});
