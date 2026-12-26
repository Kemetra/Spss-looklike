/** Light to dark for low to high. `share` runs from 0, the lowest value, to 1, the highest. */
export const shadePercent = (share: number) => Math.round(8 + 88 * share);

export const shade = (share: number) => `color-mix(in srgb, var(--shade-high) ${shadePercent(share)}%, var(--shade-low))`;

/** Above this share a number is written in light ink. Every look picks its darkest shade so that this one limit suits it. */
export const LIGHT_INK_ABOVE = 0.65;

export const shadeInk = (share: number) => (share > LIGHT_INK_ABOVE ? "var(--shade-high-ink)" : "var(--shade-low-ink)");
