import React from "react";
import { useI18n } from "../i18n";
import type { ScriptResult } from "../types/scripts";
import { methodLines, type MethodLine } from "../views/methodLines";
import type { UsedScreen } from "../views/ownMethod";

/** Lines about a method that the app does not know, with what speaks against it in its own colour. */
export const MethodLines: React.FC<{ lines: MethodLine[] }> = ({ lines }) => {
  const worst = lines.some((l) => l.tone === "bad") ? " callout-err" : lines.some((l) => l.tone === "warn") ? " callout-warn" : "";
  return (
    <div className={`callout${worst} cs-method`}>
      {lines.map((l, i) => (
        <p key={i} className={l.tone && "cs-doubt"}>
          {l.text}
        </p>
      ))}
    </div>
  );
};

/** The method that a person added, beside the result that it gave. */
export const MethodNote: React.FC<{ used: UsedScreen | null; result: Pick<ScriptResult, "rVersion" | "libraries"> }> = ({ used, result }) => {
  const { locale } = useI18n();
  return used && <MethodLines lines={methodLines(used, result, locale)} />;
};
