import React, { useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";
import { useI18n } from "../i18n";
import { isDark, saveTheme, subscribeTheme } from "../theme";

/** One press between the light look and the dark one, named for what it brings. */
export const ThemeSwitch: React.FC = () => {
  const { tx } = useI18n();
  const dark = useSyncExternalStore(subscribeTheme, isDark);
  const name = dark ? tx("Light look", "الشكل الفاتح") : tx("Dark look", "الشكل الداكن");
  const Icon = dark ? Sun : Moon;
  return (
    <button type="button" className="top-theme" aria-label={name} title={name} onClick={() => saveTheme(dark ? "light" : "dark")}>
      <Icon size={17} aria-hidden="true" />
    </button>
  );
};
