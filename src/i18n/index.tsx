import React, { createContext, useContext, useEffect, useState } from "react";
import { en } from "./en";
import { ar } from "./ar";

export type Locale = "en" | "ar";

interface I18nContextValue {
  locale: Locale;
  dir: "ltr" | "rtl";
  setLocale: (l: Locale) => void;
  t: typeof en | typeof ar;
}

const I18nContext = createContext<I18nContextValue>({
  locale: "en",
  dir: "ltr",
  setLocale: () => {},
  t: en,
});

export const I18nProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [locale, setLocaleState] = useState<Locale>("en");
  const dir = locale === "ar" ? "rtl" : "ltr";

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = dir;
  }, [locale, dir]);

  return (
    <I18nContext.Provider
      value={{
        locale,
        dir,
        setLocale: setLocaleState,
        t: locale === "ar" ? ar : en,
      }}
    >
      {children}
    </I18nContext.Provider>
  );
};

export function useI18n() {
  return useContext(I18nContext);
}
