import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { PiecesInOrder } from "./Mixed";
import { Segments } from "./Segments";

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
