import { useSyncExternalStore } from "react";

/** A thesis file that was saved or opened on this computer. */
export interface RecentThesis {
  path: string;
  at: string;
}

const STORAGE_KEY = "thesis-studio-recent";
const MOST = 8;

/** "الرضا" for "C:\رسائل\الرضا.tsout". */
export const thesisName = (path: string) => (path.split(/[\\/]/).pop() ?? path).replace(/\.tsout$/i, "");

export function readRecent(raw: unknown): RecentThesis[] {
  const seen = new Set<string>();
  return (Array.isArray(raw) ? raw : [])
    .filter((x): x is RecentThesis => typeof x === "object" && x !== null && typeof x.path === "string" && x.path !== "" && typeof x.at === "string" && !seen.has(x.path) && Boolean(seen.add(x.path)))
    .map(({ path, at }) => ({ path, at }))
    .slice(0, MOST);
}

let current: RecentThesis[] | null = null;
const listeners = new Set<() => void>();
const get = () => {
  if (!current) {
    try {
      current = readRecent(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]"));
    } catch {
      current = [];
    }
  }
  return current;
};

function set(next: RecentThesis[]) {
  current = readRecent(next);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
  } catch {
    // The list still holds until the app closes.
  }
  listeners.forEach((l) => l());
}

export const rememberThesis = (path: string, at = new Date().toISOString()) => set([{ path, at }, ...get()]);
/** Takes it out of the list. The file itself stays. */
export const forgetThesis = (path: string) => set(get().filter((t) => t.path !== path));

export const useRecentTheses = () =>
  useSyncExternalStore((l) => {
    listeners.add(l);
    return () => listeners.delete(l);
  }, get);
