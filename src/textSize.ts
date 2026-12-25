const KEY = "thesis-studio-text-size";

/** Sizes of all text, in percent. */
export const TEXT_SIZES = [100, 115, 130, 150] as const;
export type TextSize = (typeof TEXT_SIZES)[number];

export function savedTextSize(): TextSize {
  try {
    return TEXT_SIZES.find((s) => String(s) === localStorage.getItem(KEY)) ?? 100;
  } catch {
    return 100;
  }
}

/** Makes the whole app follow one size. */
export function applyTextSize(size: TextSize) {
  const root = document.documentElement;
  root.style.setProperty("--text-scale", String(size / 100));
  root.toggleAttribute("data-large-text", size >= 130);
}

export function saveTextSize(size: TextSize) {
  applyTextSize(size);
  try {
    localStorage.setItem(KEY, String(size));
  } catch {
    // Private storage unavailable: the choice lasts for this session only.
  }
}
