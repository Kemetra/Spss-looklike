import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_SAVED, getSaved, lookToKeep, setLook, takeLook } from "./look";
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
  beforeEach(() => setLook(DEFAULT_SAVED));

  it("comes back with its file, and leaves the other setups alone", () => {
    const first = getSaved().setups[0];
    const other = { ...first, name: "Other faculty" };
    setLook({ style: "apa", setups: [first, other], chosen: 1 });
    const kept = JSON.parse(JSON.stringify(lookToKeep()));
    setLook({ ...DEFAULT_SAVED, setups: [first] });
    takeLook(kept);
    expect(getSaved().style).toBe("apa");
    expect(getSaved().setups).toEqual([first, other]);
    expect(getSaved().chosen).toBe(1);
    takeLook(kept);
    expect(getSaved().setups).toHaveLength(2);
  });

  it("stays as it is with a file that says nothing about it", () => {
    setLook({ style: "apa" });
    takeLook(undefined);
    takeLook({});
    expect(getSaved().style).toBe("apa");
  });
});
