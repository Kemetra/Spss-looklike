import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { InOrder, PiecesInOrder } from "./Mixed";
import { Segments } from "./Segments";
import report from "../../src-tauri/resources/web_report/report.css?raw";
import screen from "../styles/components.css?raw";

const BEHIND = '<span class="from-right"></span>';

it("keeps an interval of the assistant in its order, also where its numbers are marked one by one", () => {
  const segments = [
    { text: "فترة الثقة هي [", unverified: false },
    { text: "0.066", unverified: true },
    { text: ", 0.934] والعمر 18-25.", unverified: false },
  ];
  expect(renderToStaticMarkup(<Segments of={segments} />)).toBe(`فترة الثقة هي <span dir="ltr">[<mark>0.066</mark>, 0.934]</span>${BEHIND} والعمر <span dir="ltr">18-25</span>${BEHIND}.`);
});

it("does not cut a number that can be pressed", () => {
  const pieces = [{ text: "الفرق -" }, { text: "0.35", press: true }, { text: " بين “العمر 18-25” و" }, { text: "2-3 4-5", press: true }];
  const html = renderToStaticMarkup(
    <PiecesInOrder of={pieces} whole={(p) => !!p.press}>
      {(p, text, at) => (p.press ? <b id={`${at}`}>{text}</b> : text)}
    </PiecesInOrder>,
  );
  expect(html).toBe(`الفرق <span dir="ltr">-<b id="1">0.35</b></span>${BEHIND} بين “العمر <span dir="ltr">18-25</span>${BEHIND}” و<span dir="ltr"><b id="3">2-3 4-5</b></span>${BEHIND}`);
});

it("leaves a line without Arabic, and one without numbers, as it is", () => {
  expect(renderToStaticMarkup(<Segments of={[{ text: "CI [0.1, 0.2]", unverified: false }]} />)).toBe("CI [0.1, 0.2]");
  expect(renderToStaticMarkup(<Segments of={[{ text: "لا فرق", unverified: false }]} />)).toBe("لا فرق");
});

it("keeps the number of a table in one piece, and touches no other number with a hyphen", () => {
  const drawn = (text: string) => renderToStaticMarkup(<InOrder>{text}</InOrder>);
  expect(drawn("See Table 4-14 and (4-1).")).toBe('See Table <span class="table-number">4-14</span> and <span class="table-number">(4-1)</span>.');
  expect(drawn("جدول \u200e(4-14)\u200e: العمر")).toContain('<span class="table-number">(4-14)</span>');
  expect(drawn("Tables 4-1 to 4-3.")).toBe('Tables <span class="table-number">4-1</span> to <span class="table-number">4-3</span>.');
  // Without marks the brackets stand apart, and the number is still not cut.
  expect(drawn("جدول (4-14): العمر")).toContain('<span dir="ltr" class="table-number">4-14</span>');
  expect(drawn("العمر 18-25")).toContain('<span dir="ltr">18-25</span>');
  for (const other of ["Aged 18-25", "Aged 18-25 to 30-35", "2026-12-29", "Table 4-", "(1-2-3)", "Table 4-1-2"]) expect(drawn(other)).toBe(other);
  // On the screen and in the web report the name means something.
  for (const style of [screen, report]) expect(style).toMatch(/\.table-number \{\s*white-space: nowrap;\s*\}/);
});
