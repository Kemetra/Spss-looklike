import React from "react";
import { useI18n } from "../i18n";
import { planRecordText, sayDraft } from "../i18n/planRecord";
import type { DraftWriter } from "../views/outputs";

/** Who wrote a draft of an interpretation, and when. */
export const DraftBy: React.FC<{ by: DraftWriter | undefined }> = ({ by }) => {
  const { locale } = useI18n();
  return <p className="sheet-meta">{by ? sayDraft(by, locale) : planRecordText[locale].draft.unknown}</p>;
};
