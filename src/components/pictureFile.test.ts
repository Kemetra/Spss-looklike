import { describe, expect, it } from "vitest";
import page from "../../index.html?raw";
import { smallestLetters } from "./pictureFile";

describe("the smallest letters of a drawing", () => {
  it("are found on the page of the app, without what is only for the screen", () => {
    // The page as index.html opens it: a mark there once hid every word of every drawing.
    const marks = /<html([^>]*)>/.exec(page)![1];
    const app = new DOMParser().parseFromString(`<html${marks}><body><svg><text style="font-size: 12px">a</text><text style="font-size: 9px">b</text><text data-screen style="font-size: 2px">c</text></svg></body></html>`, "text/html");
    document.documentElement.replaceChildren(...app.documentElement.children);
    for (const { name, value } of app.documentElement.attributes) document.documentElement.setAttribute(name, value);
    expect(smallestLetters(document.querySelector("svg")!, 100)).toBe(0.09);
  });
});
