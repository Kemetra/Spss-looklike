import { afterEach, describe, expect, it, vi } from "vitest";
import { LIGHT_INK_ABOVE, TWO_SIDED_INK, shadePercent, twoSided } from "./shades";
import { applyTheme, saveTheme, savedTheme, startTheme } from "./theme";

const styles = import.meta.glob("./styles/*.css", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
const code = import.meta.glob(["./**/*.tsx", "!./**/*.test.tsx", "!./components/charts/*"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;
const TOKENS = styles["./styles/tokens.css"];

/** The names of a block and their values, read from the block that `selector` opens. */
function block(selector: string): Record<string, string> {
  const from = TOKENS.indexOf(`${selector} {`);
  expect(from, selector).toBeGreaterThan(-1);
  return Object.fromEntries([...TOKENS.slice(from, TOKENS.indexOf("\n}", from)).matchAll(/^\s+(--[\w-]+): (.+);$/gm)].map((m) => [m[1], m[2]]));
}
/** Paper, and what is saved. */
const light = block(".look-thesis");
/** The light screen changes some of these names. */
const ownOfScreen = block(':root[data-app-screen]:not([data-theme="dark"])');
const screenLight = { ...light, ...ownOfScreen };
const dark = block(':root[data-theme="dark"]');

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
};

const PAGES = ["--surface-canvas", "--surface-paper", "--surface-subtle", "--surface-raised", "--surface-field", "--pane"];
/** What is read, on everything that it stands on. */
const READ: [string, string[]][] = [
  ["--text-primary", [...PAGES, "--surface-hover", "--button", "--button-hover", "--track-chosen"]],
  ["--text-secondary", [...PAGES, "--surface-hover", "--track"]],
  ["--text-muted", [...PAGES]],
  ["--accent", ["--surface-canvas", "--surface-paper", "--surface-raised"]],
  ["--frame", ["--surface-canvas", "--surface-paper", "--accent-soft"]],
  ["--mark", ["--surface-canvas", "--surface-paper", "--surface-subtle"]],
  ["--placeholder", ["--surface-field"]],
  ["--text-on-accent", ["--accent", "--accent-hover", "--accent-press"]],
  ["--state-check", ["--accent", "--state-ok-fg"]],
  ["--shell-ink", ["--shell", "--shell-hover"]],
  ["--shell-soft", ["--shell", "--shell-field"]],
  ...["ok", "warn", "err", "info", "muted"].map((s): [string, string[]] => [`--state-${s}-fg`, [`--state-${s}-bg`, "--surface-paper"]]),
];
/** The outline of the study, which stands on no paper. */
const OUTLINE: [string, string[]][] = (["--shell-ink", "--shell-soft", "--frame", "--text-secondary"] as const).map((n) => [n, ["--outline", "--surface-hover", "--accent-soft"]]);
/** What is seen: lines of drawings, the frame of a field, the ring of the keyboard. */
const SEEN: [string, string[]][] = [
  ...["--line-1", "--step-2", "--minus", "--border-strong", "--border-focus"].map((n): [string, string[]] => [n, ["--surface-paper", "--surface-canvas"]]),
];

describe("the two themes", () => {
  it("name the same colours, so that none stays light on a dark page", () => {
    expect(Object.keys(dark).sort()).toEqual(Object.keys(light).sort());
  });

  it("give the light screen no name that the dark one lacks", () => {
    expect(Object.keys(ownOfScreen).filter((n) => !(n in dark))).toEqual([]);
  });

  it("draw with an ink that does not follow the buttons, and that stays the ink of the paper", () => {
    for (const [ink, paper] of [["--draw", "--accent"], ["--draw-frame", "--frame"], ["--draw-soft", "--accent-soft"], ["--draw-tint", "--accent-tint"], ["--draw-ink", "--text-on-accent"]] as const) {
      expect(light[ink]).toBe(`var(${paper})`);
      expect(ownOfScreen[ink]).toBe(light[paper]);
    }
  });

  it.each([["paper", light], ["light", screenLight], ["dark", dark]] as const)("can be read: %s", (_, theme) => {
    const weak = (pairs: [string, string[]][], least: number) =>
      pairs.flatMap(([ink, papers]) => papers.map((paper) => [ink, paper, Number(contrast(theme[ink], theme[paper]).toFixed(2))] as const)).filter(([, , c]) => !(c >= least));
    expect(weak(theme === light ? READ : [...READ, ...OUTLINE], 4.5)).toEqual([]);
    expect(weak(SEEN, 3)).toEqual([]);
  });

  it("write a number in a shaded square so that it can be read, in every look and at every shade", () => {
    const darkest = [...styles["./styles/looks.css"].matchAll(/--shade-high: (#\w{6});/g)].map((m) => m[1]);
    expect(darkest).toHaveLength(2);
    const mix = (percent: number, high: string) =>
      `#${[1, 3, 5].map((i) => Math.round((percent * parseInt(high.slice(i, i + 2), 16) + (100 - percent) * parseInt(light["--shade-low"].slice(i, i + 2), 16)) / 100).toString(16).padStart(2, "0")).join("")}`;
    for (const high of [light["--shade-high"], dark["--shade-high"], ...darkest]) {
      const worst = Math.min(...Array.from({ length: 101 }, (_, i) => i / 100).map((share) => contrast(mix(shadePercent(share), high), light[share > LIGHT_INK_ABOVE ? "--shade-high-ink" : "--shade-low-ink"])));
      expect(worst, high).toBeGreaterThanOrEqual(4.5);
    }
    for (const name of ["--shade-low", "--shade-low-ink", "--shade-high-ink"]) expect(dark[name]).toBe(light[name]);
  });

  it("write a number on a two-sided shade and on a part of a bar so that it can be read, in every look", () => {
    // The two printed looks change some of the names, and take the others from the light theme.
    const own = [...styles["./styles/looks.css"].matchAll(/\{[^}]*--shade-minus: [^}]*\}/g)].map(([rule]) => Object.fromEntries([...rule.matchAll(/(--[\w-]+): (#\w{6});/g)].map((m) => [m[1], m[2]])));
    expect(own).toHaveLength(2);
    const mix = (percent: number, end: string, none: string) =>
      `#${[1, 3, 5].map((i) => Math.round((percent * parseInt(end.slice(i, i + 2), 16) + (100 - percent) * parseInt(none.slice(i, i + 2), 16)) / 100).toString(16).padStart(2, "0")).join("")}`;
    for (const look of [light, screenLight, dark, ...own.map((o) => ({ ...light, ...o }))]) {
      const worst = Math.min(
        ...Array.from({ length: 201 }, (_, i) => i / 100 - 1).map((share) => {
          const percent = Number(/(\d+)%/.exec(twoSided(share))![1]);
          const ink = share > TWO_SIDED_INK.plus || -share > TWO_SIDED_INK.minus ? "--shade-high-ink" : "--shade-low-ink";
          return contrast(mix(percent, look[share < 0 ? "--shade-minus" : "--shade-high"], look["--shade-none"]), look[ink]);
        }),
      );
      expect(worst, look["--shade-minus"]).toBeGreaterThanOrEqual(4.5);
      for (const n of [1, 2, 3, 4]) expect(contrast(look[`--fill-${n}`], look["--shade-low-ink"]), look[`--fill-${n}`]).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("are the only place with colours, beside the printed looks", () => {
    const typed = Object.entries({ ...styles, ...code })
      .filter(([file]) => !/tokens\.css|looks\.css/.test(file))
      .flatMap(([file, text]) => [...text.matchAll(/#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b(?!\w)|rgba?\([\d ]|(?<=['": ])(?:white|black)(?=['";])/g)].map((m) => `${file}: ${text.slice(Math.max(0, m.index - 30), m.index + 12).trim()}`))
      // A mask has no colour, and a saved picture is always on white.
      .filter((where) => !/mask-image|drawPicture/.test(where));
    expect(typed).toEqual([]);
  });
});

describe("the choice of a theme", () => {
  afterEach(() => {
    saveTheme("light");
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it("is light until the person says otherwise, and is kept", () => {
    expect(savedTheme()).toBe("light");
    applyTheme("light");
    expect(document.documentElement.dataset.theme).toBeUndefined();
    saveTheme("dark");
    expect([savedTheme(), localStorage.getItem("thesis-studio-theme"), document.documentElement.dataset.theme]).toEqual(["dark", "dark", "dark"]);
  });

  it("follows Windows while it runs, only when that was chosen", () => {
    let said: () => void = () => {};
    const windows = { matches: true, addEventListener: (_: string, f: () => void) => (said = f) };
    vi.stubGlobal("matchMedia", () => windows);
    saveTheme("system");
    startTheme();
    expect(document.documentElement.dataset.theme).toBe("dark");
    windows.matches = false;
    said();
    expect(document.documentElement.dataset.theme).toBeUndefined();
    saveTheme("light");
    windows.matches = true;
    said();
    expect(document.documentElement.dataset.theme).toBeUndefined();
  });
});
