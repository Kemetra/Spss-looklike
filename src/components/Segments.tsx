import React from "react";
import { useI18n } from "../i18n";
import { aiText } from "../i18n/ai";
import type { AiSegment } from "../types/ai";
import { PiecesInOrder } from "./Mixed";

/** Keeps a minus sign on the left of its number inside Arabic text. */
export const keepSigns = (text: string) => text.replace(/(?<![\p{N}\p{L}\u200e])[-−](?=[.٫]?\p{N})/gu, "\u200e$&");

export const plainText = (segments: AiSegment[]) => keepSigns(segments.map((s) => s.text).join(""));

/** What the assistant wrote. A number that was not in what it read is marked. */
export const Segments: React.FC<{ of: AiSegment[] }> = ({ of }) => (
  <PiecesInOrder of={of} whole={(s) => !!s.unverified}>
    {(s, text) => (s.unverified ? <mark>{keepSigns(text)}</mark> : keepSigns(text))}
  </PiecesInOrder>
);

export const UnverifiedNumbers: React.FC<{ numbers: string[] }> = ({ numbers }) => {
  const { locale } = useI18n();
  if (numbers.length === 0) return null;
  return (
    <p className="callout callout-warn" role="alert">
      {aiText[locale].check([...new Set(numbers)].join(locale === "ar" ? "، " : ", "))}
    </p>
  );
};
