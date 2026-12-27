import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { en } from "./en";
import { ar } from "./ar";
import { plainEnglish, translateBackendText } from "./backend";
import { explainError } from "./dataAnalysis";
import { errorWords } from "./unknownError";

export type Locale = "en" | "ar";

const STORAGE_KEY = "thesis-studio-locale";

/** The researcher's saved language; Arabic until they choose otherwise. */
export function savedLocale(): Locale {
  try {
    return localStorage.getItem(STORAGE_KEY) === "en" ? "en" : "ar";
  } catch {
    return "ar";
  }
}

interface I18nValue {
  locale: Locale;
  dir: "ltr" | "rtl";
  setLocale: (l: Locale) => void;
  t: typeof en | typeof ar;
  /** Inline copy that lives next to the element it labels. */
  tx: (english: string, arabic: string) => string;
  /** Text produced by the Rust core, which always writes English. */
  tb: (text: string) => string;
}

function buildValue(locale: Locale, setLocale: (l: Locale) => void): I18nValue {
  const isAr = locale === "ar";
  return {
    locale,
    dir: isAr ? "rtl" : "ltr",
    setLocale,
    t: isAr ? ar : en,
    tx: (english, arabic) => (isAr ? arabic : english),
    tb: (text) => {
      const words = errorWords(text);
      return words.startsWith("data_error|") ? explainError(words, locale) : isAr ? translateBackendText(words) : plainEnglish(words);
    },
  };
}

const I18nContext = createContext<I18nValue>(buildValue("en", () => {}));

export const I18nProvider: React.FC<{ children: React.ReactNode; initialLocale?: Locale }> = ({
  children,
  initialLocale = "en",
}) => {
  const [locale, setLocaleState] = useState<Locale>(initialLocale);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Private storage unavailable: the choice lasts for this session only.
    }
  }, []);

  const value = useMemo(() => buildValue(locale, setLocale), [locale, setLocale]);

  useEffect(() => {
    document.documentElement.lang = value.locale;
    document.documentElement.dir = value.dir;
  }, [value]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
};

/** A part of the page in another language, such as a file before it is saved. The app around it stays as it is. */
export const InLanguage: React.FC<{ locale: Locale; children: React.ReactNode }> = ({ locale, children }) => {
  const value = useMemo(() => buildValue(locale, () => {}), [locale]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
};

export function useI18n() {
  return useContext(I18nContext);
}
