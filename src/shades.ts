/** Light to dark for low to high. `share` runs from 0, the lowest value, to 1, the highest. */
export const shadePercent = (share: number) => Math.round(8 + 88 * share);

export const shade = (share: number) => `color-mix(in srgb, var(--shade-high) ${shadePercent(share)}%, var(--shade-low))`;

/** Above this share a number is written in light ink. Every look picks its darkest shade so that this one limit suits it. */
export const LIGHT_INK_ABOVE = 0.65;

export const shadeInk = (share: number) => (share > LIGHT_INK_ABOVE ? "var(--shade-high-ink)" : "var(--shade-low-ink)");

/** A share of the largest number, from -1 to 1, where zero has no colour. */
export const twoSided = (share: number) => `color-mix(in srgb, var(${share < 0 ? "--shade-minus" : "--shade-high"}) ${Math.round(88 * Math.min(1, Math.abs(share)))}%, var(--shade-none))`;

/** Above these shares a number is written in light ink. The colour below zero is lighter, so that black stays readable on it for longer. */
export const TWO_SIDED_INK = { plus: 0.74, minus: 0.87 };
export const twoSidedInk = (share: number) => (share > TWO_SIDED_INK.plus || -share > TWO_SIDED_INK.minus ? "var(--shade-high-ink)" : "var(--shade-low-ink)");
