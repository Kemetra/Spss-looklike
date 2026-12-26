import React from "react";
import { useI18n } from "../i18n";
import { importText } from "../i18n/import";
import type { DataColumn } from "../types/dataAnalysis";
import { besideName, isMade } from "../views/analysisChoices";

/** The columns to choose from in a list. Axes stand before the columns of the file, under a title of their own, because most questions are about them. */
export const ColumnOptions: React.FC<{ columns: DataColumn[] }> = ({ columns }) => {
  const { locale } = useI18n();
  const t = importText[locale];
  const options = (list: DataColumn[]) =>
    list.map((c) => (
      <option key={c.key} value={c.key}>
        {c.name}
        {besideName(c) ? ` - ${besideName(c)}` : ""}
      </option>
    ));
  const [made, own] = [columns.filter(isMade), columns.filter((c) => !isMade(c))];
  if (made.length === 0 || own.length === 0) return options(columns);
  return (
    <>
      <optgroup label={t.made}>{options(made)}</optgroup>
      <optgroup label={t.own}>{options(own)}</optgroup>
    </>
  );
};
