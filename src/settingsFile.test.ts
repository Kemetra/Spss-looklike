import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_LOOK, changeLook, getLook, getNewLook, keepForNew, setNewLook, takeLook } from "./look";
import { applySettings, changesBetween, readSettings, settingsFile, settingsNow, type Settings } from "./settingsFile";
import { savedTextSize } from "./textSize";
import { savedTheme } from "./theme";

const mine: Settings = { language: "en", textSize: 130, theme: "dark", look: { ...DEFAULT_LOOK, style: "thesis", font: "Sakkal Majalla", digits: 2, zero: true, stars: true } };
const start: Settings = { language: "ar", textSize: 100, theme: "light", look: DEFAULT_LOOK };

afterEach(() => {
  localStorage.clear();
  applySettings(start, () => {}, true);
  takeLook(null);
});

describe("the settings file", () => {
  it("brings everything back on another computer", () => {
    expect(readSettings(JSON.parse(JSON.stringify(settingsFile(mine))), start)).toEqual(mine);
  });

  it("holds the choices alone, without a key, a place on the disk or a word of the work", () => {
    localStorage.setItem("thesis-studio-recent", JSON.stringify([{ path: "C:/me/thesis.tsout" }]));
    expect(Object.keys(settingsFile(settingsNow("ar"))).sort()).toEqual(["format", "language", "look", "textSize", "theme", "v"]);
    expect(JSON.stringify(settingsFile(settingsNow("ar")))).not.toContain("tsout");
  });

  it("is refused when it is something else, and keeps the present choice for what cannot be used", () => {
    for (const other of [null, 3, "x", [], {}, { format: "thesis-studio-outputs" }]) expect(readSettings(other, start)).toBeNull();
    expect(readSettings({ format: "thesis-studio-settings", language: "fr", textSize: 900, theme: "pink" }, mine)).toEqual(mine);
  });

  it("says what would change, and nothing else", () => {
    expect(changesBetween(start, start, "ar")).toEqual([]);
    expect(changesBetween(start, { ...start, textSize: 115, theme: "system", look: { ...DEFAULT_LOOK, zero: true, levels: "none", manySamples: true, level: 99 } }, "ar")).toEqual([
      { what: "textSize", from: "100%", to: "115%" },
      { what: "theme", from: "فاتحة", to: "مثل ويندوز" },
      { what: "zero", from: ".032", to: "0.032" },
      { what: "levels", from: "حسب المقياس", to: "بلا كلمات" },
      { what: "samples", from: "5,000", to: "10,000" },
      { what: "level", from: "95%", to: "99%" },
    ]);
    // The number of the first table belongs to one thesis.
    expect(changesBetween(start, { ...start, look: { ...DEFAULT_LOOK, firstTable: 9 } }, "en")).toEqual([]);
  });

  it("changes the open thesis only when asked, and never the number of its first table", () => {
    changeLook({ firstTable: 7 });
    const language = vi.fn();
    applySettings(mine, language, false);
    expect(language).toHaveBeenCalledWith("en");
    expect([savedTextSize(), savedTheme(), document.documentElement.dataset.theme, getNewLook(), getLook()]).toEqual([130, "dark", "dark", mine.look, { ...DEFAULT_LOOK, firstTable: 7 }]);
    applySettings(mine, language, true);
    expect(getLook()).toEqual({ ...mine.look, firstTable: 7 });
  });
});

describe("the look of new theses", () => {
  it("is a copy: changing one thesis changes neither new ones nor another", () => {
    changeLook({ stars: true, firstTable: 4 });
    keepForNew();
    changeLook({ stars: false, digits: 2 });
    takeLook(null);
    expect(getLook()).toEqual({ ...DEFAULT_LOOK, stars: true });
    setNewLook(DEFAULT_LOOK);
    expect(getLook().stars).toBe(true);
  });
});
