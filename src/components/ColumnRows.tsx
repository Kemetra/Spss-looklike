import React, { useState } from "react";
import { AlertTriangle, Hash, Sigma, Tags } from "lucide-react";
import { useI18n } from "../i18n";
import type { DataColumn } from "../types/dataAnalysis";
import { DotColumn } from "./DotColumn";
import { Mixed } from "./Mixed";
import "../styles/question.css";

/** More rows than this are folded, so that what stands below them is not pushed away. */
const FIRST = 6;
const MOST_WORDS = 5;

/** Words are drawn only where they are few and nobody is alone with an answer: what one person wrote is not shown. */
const drawn = (c: DataColumn): boolean => {
  const answers = c.answers.filter((a) => a.count > 0);
  return answers.length > 0 && (c.kind === "numeric" && !c.labelled ? true : answers.length <= MOST_WORDS && answers.every((a) => a.count > 1));
};

/** What a column holds, and in words what needs a look in it. */
export const useColumnFacts = () => {
  const { tx } = useI18n();
  const number = (n: number) => `\u2066${n}\u2069`;
  const kindOf = (c: DataColumn) =>
    c.origin ? ([Sigma, tx("Made in the app", "مكوّن في البرنامج")] as const) : c.kind === "text" ? ([Tags, tx("Words", "كلمات")] as const) : ([Hash, tx("Numbers", "أرقام")] as const);
  const needs = (c: DataColumn): string[] => [
    ...(c.missing > 0 ? [tx(`${c.missing} empty`, `${c.missing} فارغة`)] : []),
    ...(c.suspectCodes.length > 0 ? [tx(`Does ${c.suspectCodes.map(number).join(", ")} mean no answer?`, `هل ${c.suspectCodes.map(number).join("، ")} تعني بلا إجابة؟`)] : []),
    ...(c.strayCells ? [tx(`Words among the numbers: ${c.strayCells}`, `كلمات بين الأرقام: ${c.strayCells}`)] : []),
    ...(c.doubtfulNumber ? [tx("A number that can be read in two ways", "رقم يمكن أن يُقرأ بطريقتين")] : []),
  ];
  const needsText = (c: DataColumn) => needs(c).map((a, i, all) => (i < all.length - 1 && !/[?؟]$/.test(a) ? `${a}.` : a)).join(" ");
  return { kindOf, needsText };
};

/** The columns of the file one under another: the name, the kind, how the answers are spread, and in words what needs a look. */
export const ColumnRows: React.FC<{ columns: DataColumn[]; /** The columns that are being looked at. */ chosen: string[]; onLook: (key: string) => void }> = ({ columns, chosen, onLook }) => {
  const { tx } = useI18n();
  const [all, setAll] = useState(false);
  const { kindOf, needsText } = useColumnFacts();
  return (
    <div className="qn-file">
      <ul className="rows qn-file-rows" aria-label={tx("The columns of the file", "أعمدة الملف")}>
        {(all ? columns : columns.slice(0, FIRST)).map((c) => {
          const [Kind, kind] = kindOf(c);
          const attention = needsText(c);
          return (
            <li key={c.key} data-chosen={chosen.includes(c.key) || undefined}>
              <button type="button" className="link qn-file-name" aria-pressed={chosen.includes(c.key)} onClick={() => onLook(c.key)}>
                <Mixed>{c.name}</Mixed>
              </button>
              <span className="qn-file-kind sheet-meta">
                <Kind size={14} aria-hidden="true" />
                {kind}
              </span>
              <span className="qn-file-spread">
                {drawn(c) ? <DotColumn column={c} strip /> : <span className="sheet-meta">{tx(`Different answers: ${c.distinct}`, `إجابات مختلفة: ${c.distinct}`)}</span>}
              </span>
              <span className="qn-file-needs">
                {attention && (
                  <>
                    <AlertTriangle size={14} aria-hidden="true" />
                    <span>{attention}</span>
                  </>
                )}
              </span>
            </li>
          );
        })}
      </ul>
      {columns.length > FIRST && (
        <button type="button" className="link" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? tx("Show fewer columns", "اعرض أعمدة أقل") : tx(`Show all ${columns.length} columns`, `اعرض كل الأعمدة (${columns.length})`)}
        </button>
      )}
    </div>
  );
};
