import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_LOOK, changeLook, getLook, getNewLook, keepForNew, keptLook, onLookChosen, setNewLook, takeLook } from "./look";
import { readRecent, samePlace, thesisName } from "./recentTheses";
import { droppedAs } from "./views/useFileDrop";

describe("the last theses", () => {
  it("are the newest of each file, thirty at the most", () => {
    const raw = [{ path: "a.tsout", at: "2" }, { path: "a.tsout", at: "1" }, null, { path: 3 }, ...Array.from({ length: 40 }, (_, i) => ({ path: `${i}.tsout`, at: "0" }))];
    const list = readRecent(raw);
    expect(list).toHaveLength(30);
    expect(list[0]).toEqual({ path: "a.tsout", at: "2" });
    expect(list.filter((t) => t.path === "a.tsout")).toHaveLength(1);
    expect(readRecent("x")).toEqual([]);
  });

  it("know a place on Windows however it is written, and two names on other systems", () => {
    expect(samePlace("C:\\T\\Thesis.tsout", "c:/t/thesis.tsout")).toBe(true);
    expect(samePlace("\\\\uni\\T.tsout", "//UNI/t.tsout")).toBe(true);
    expect(samePlace("/home/A.tsout", "/home/a.tsout")).toBe(false);
    expect(samePlace(null, "a")).toBe(false);
    expect(readRecent([{ path: "C:\\A.tsout", at: "2" }, { path: "c:\\a.tsout", at: "1" }])).toHaveLength(1);
  });

  it("are called by the name of their file", () => {
    expect(thesisName("C:\\رسائل\\الرضا الوظيفي.tsout")).toBe("الرضا الوظيفي");
    expect(thesisName("/home/a/v1.2.tsout")).toBe("v1.2");
  });
});

describe("a dropped file", () => {
  it("is known by its name", () => {
    expect(droppedAs("C:\\a\\Data.XLSX")).toBe("data");
    expect(droppedAs("/a/b.sav")).toBe("data");
    expect(droppedAs("/a/b.tsout")).toBe("thesis");
    expect(droppedAs("/a/b.spv")).toBe("spss");
    // The page of the data says why it cannot use a PDF.
    for (const path of ["/a/form.zip", "/a/b.pdf", "/a/b.numbers"]) expect(droppedAs(path), path).toBe("data");
    for (const path of ["/a/b.mp3", "/a.csv/b", "noname"]) expect(droppedAs(path), path).toBeNull();
  });
});

describe("the look of a thesis", () => {
  beforeEach(() => {
    setNewLook(DEFAULT_LOOK);
    takeLook(null);
  });

  it("goes with its file, and another thesis keeps its own", () => {
    changeLook({ style: "apa", digits: 2, firstTable: 4 });
    const kept = JSON.parse(JSON.stringify(keptLook(getLook())));
    // A new thesis begins as the person wants new ones to be, whatever stood open before it.
    takeLook(null);
    expect(getLook()).toEqual(DEFAULT_LOOK);
    takeLook(kept);
    expect(getLook()).toEqual({ ...DEFAULT_LOOK, style: "apa", digits: 2, firstTable: 4 });
    expect(getNewLook()).toEqual(DEFAULT_LOOK);
  });

  it("is a copy for new theses, without the number of the first table", () => {
    changeLook({ style: "spss", firstTable: 9 });
    keepForNew();
    changeLook({ style: "apa" });
    expect(getNewLook()).toEqual({ ...DEFAULT_LOOK, style: "spss" });
    // A file of an older version says nothing about its look.
    takeLook({});
    expect(getLook().style).toBe("spss");
  });

  it("tells about a choice of the person, and not about a thesis that opens", () => {
    const tell = vi.fn();
    const stop = onLookChosen(tell);
    takeLook({ style: "apa" });
    expect(tell).not.toHaveBeenCalled();
    changeLook({ stars: true });
    expect(tell).toHaveBeenCalledOnce();
    stop();
  });
});
