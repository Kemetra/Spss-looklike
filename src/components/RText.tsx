import React from "react";

/** One Arabic word or phrase. Two spaces separate columns in R's output, so they end a phrase. */
export const ARABIC_RUN = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]+(?:[ ._-][\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]+)*/g;

/**
 * Text that R printed. Each Arabic name is isolated: without that, the numbers after a name in the
 * same line would be shown in reverse order, and a table of coefficients would read wrongly.
 */
export const RText: React.FC<{ text: string }> = ({ text }) => {
  const parts: React.ReactNode[] = [];
  let at = 0;
  for (const run of text.matchAll(ARABIC_RUN)) {
    parts.push(text.slice(at, run.index), <bdi key={run.index}>{run[0]}</bdi>);
    at = run.index + run[0].length;
  }
  return (
    <>
      {parts}
      {text.slice(at)}
    </>
  );
};
