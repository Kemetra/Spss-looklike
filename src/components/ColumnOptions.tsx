import React from "react";
import { useI18n } from "../i18n";
import { importText } from "../i18n/import";
import type { DataColumn } from "../types/dataAnalysis";
import { besideName, isMade } from "../views/analysisChoices";
import { NameOption } from "./Mixed";

/** The columns to choose from in a list. Axes stand before the columns of the file, under a title of their own, because most questions are about them. */
export const ColumnOptions: React.FC<{ columns: DataColumn[] }> = ({ columns }) => {
  const { locale } = useI18n();
  const t = importText[locale];
  const options = (list: DataColumn[]) =>
    list.map((c) => (
      <NameOption key={c.key} value={c.key}>{besideName(c) ? `${c.name} - ${besideName(c)}` : c.name}</NameOption>
    ));
  const own = columns.filter((c) => !isMade(c));
  const groups = [
    { label: t.made, list: columns.filter(isMade) },
    { label: t.own, list: own.filter((c) => !c.aboutReply) },
    { label: t.aboutReply, list: own.filter((c) => c.aboutReply) },
  ].filter(({ list }) => list.length > 0);
  if (groups.length < 2) return options(columns);
  return groups.map(({ label, list }) => (
    <optgroup key={label} label={label}>
      {options(list)}
    </optgroup>
  ));
};
