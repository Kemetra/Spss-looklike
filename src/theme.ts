import { getCurrentWindow } from "@tauri-apps/api/window";
import { api } from "./api/client";

const KEY = "thesis-studio-theme";

/** "system": as Windows is set, now and when that changes. */
export const THEMES = ["light", "dark", "system"] as const;
export type Theme = (typeof THEMES)[number];

let chosen: Theme | null = null;

export function savedTheme(): Theme {
  if (chosen) return chosen;
  try {
    return THEMES.find((t) => t === localStorage.getItem(KEY)) ?? "light";
  } catch {
    return "light";
  }
}

const systemDark = () => (typeof window.matchMedia === "function" ? window.matchMedia("(prefers-color-scheme: dark)") : null);

/** Colours the screen. What is saved stays as on white paper: it is drawn on a page of its own. */
const listeners = new Set<() => void>();
export function subscribeTheme(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** What the screen shows now, whatever was chosen to get there. */
export const isDark = () => document.documentElement.dataset.theme === "dark";

export function applyTheme(theme: Theme) {
  const dark = theme === "dark" || (theme === "system" && Boolean(systemDark()?.matches));
  if (dark) document.documentElement.dataset.theme = "dark";
  else delete document.documentElement.dataset.theme;
  listeners.forEach((f) => f());
  // The bar with the name of the window belongs to Windows. Without it, only that bar keeps its colour.
  if (api.isTauri()) void Promise.resolve().then(() => getCurrentWindow().setTheme(theme === "system" ? null : theme)).catch(() => {});
}

export function saveTheme(theme: Theme) {
  chosen = theme;
  applyTheme(theme);
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    // Private storage unavailable: the choice lasts for this session only.
  }
}

/** Before the first picture of the app, so that a dark screen never begins with a white flash. */
export function startTheme() {
  applyTheme(savedTheme());
  systemDark()?.addEventListener("change", () => {
    if (savedTheme() === "system") applyTheme("system");
  });
}
