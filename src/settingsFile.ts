import { looksText } from "./i18n/looks";
import type { Locale } from "./i18n";
import { settingsText } from "./i18n/settings";
import { changeLook, getLook, getNewLook, keptLook, readLook, setNewLook, type KeptLook, type Look } from "./look";
import { TEXT_SIZES, saveTextSize, savedTextSize, type TextSize } from "./textSize";
import { THEMES, saveTheme, savedTheme, type Theme } from "./theme";

/** What a person chose for the whole app, and nothing about their work, their keys or this computer. */
export interface Settings {
  language: Locale;
  textSize: TextSize;
  theme: Theme;
  /** What a new thesis begins with. */
  look: Look;
}

export interface SettingsFile {
  format: "thesis-studio-settings";
  v: 1;
  language: Locale;
  textSize: TextSize;
  theme: Theme;
  look: KeptLook;
}

export const SETTINGS_EXTENSION = "tsset";

export const settingsNow = (language: Locale): Settings => ({ language, textSize: savedTextSize(), theme: savedTheme(), look: getNewLook() });
export const settingsFile = ({ look, ...rest }: Settings): SettingsFile => ({ format: "thesis-studio-settings", v: 1, ...rest, look: keptLook(look) });

/** The settings in a file. What it does not say, or says in a way that cannot be used, stays as it is now. */
export function readSettings(raw: unknown, now: Settings): Settings | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { format, language, textSize, theme, look } = raw as Record<string, unknown>;
  if (format !== "thesis-studio-settings") return null;
  return {
    language: language === "ar" || language === "en" ? language : now.language,
    textSize: TEXT_SIZES.find((s) => s === textSize) ?? now.textSize,
    theme: THEMES.find((s) => s === theme) ?? now.theme,
    look: typeof look === "object" && look !== null ? readLook(look) : now.look,
  };
}

export interface Change {
  what: "language" | "textSize" | "theme" | "style" | "font" | "tableText" | "digits" | "zero" | "stars" | "levels" | "samples" | "level";
  from: string;
  to: string;
}

/** What would be different, in words of the person's language. */
export function changesBetween(from: Settings, to: Settings, locale: Locale): Change[] {
  const t = looksText[locale];
  const say = ({ language, textSize, theme, look }: Settings): Record<Change["what"], string> => ({
    language: { ar: "العربية", en: "English" }[language],
    textSize: `${textSize}%`,
    theme: settingsText[locale].themes[theme],
    style: t.styles[look.style][0],
    font: look.font,
    tableText: `${look.textSize} / ${look.tableSize}`,
    digits: String(look.digits),
    zero: look.zero ? "0.032" : ".032",
    stars: look.stars ? t.withStars : t.noStars,
    levels: t.levelWords[look.levels],
    samples: look.manySamples ? "10,000" : "5,000",
    level: `${look.level}%`,
  });
  const [a, b] = [say(from), say(to)];
  return (Object.keys(a) as Change["what"][]).filter((k) => a[k] !== b[k]).map((what) => ({ what, from: a[what], to: b[what] }));
}

/** `inThesis`: the open thesis gets the look too, and keeps the number of its first table. */
export function applySettings({ language, textSize, theme, look }: Settings, setLanguage: (language: Locale) => void, inThesis: boolean) {
  setLanguage(language);
  saveTextSize(textSize);
  saveTheme(theme);
  setNewLook(look);
  if (inThesis) changeLook({ ...look, firstTable: getLook().firstTable });
}
