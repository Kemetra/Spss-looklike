import React, { useMemo } from "react";
import type { AnalysisReport } from "../types/dataAnalysis";
import { useTerms } from "../views/thesisFiles";
import { AS_IS, reportWith } from "../views/thesisWords";
import { BarsFigure } from "./BarsFigure";
import { LookFrame } from "./LookFrame";
import { Mixed } from "./Mixed";
import { ReportTable } from "./ReportBody";
import { ReportFigures } from "./ReportFigures";

/** A chapter or another paper of the thesis, as Word will show it. */
export const ChapterBody: React.FC<{ report: AnalysisReport; /** Without the words that the supervisor prefers. */ plain?: boolean }> = ({ report: given, plain = false }) => {
  const own = useTerms(given.locale);
  const terms = plain ? AS_IS : own;
  const report = useMemo(() => reportWith(given, terms), [given, terms]);
  return (
    <LookFrame>
      <h2 className="ch-title">{report.title}</h2>
      {report.blocks?.map((block, i) => {
        if (block.type === "heading") {
          const Heading = block.level === 2 ? "h3" : "h4";
          return (
            <Heading key={i} className="ch-heading">
              {block.text}
            </Heading>
          );
        }
        if (block.type === "table") return <ReportTable key={i} table={block} />;
        if (block.type === "figure") return <ReportFigures key={i} figures={[block.figure]} name={block.name} />;
        if (block.type === "bars") return <BarsFigure key={i} bars={block} />;
        if (block.type === "source")
          return (
            <p key={i} className="pp-source" dir="ltr" lang="en">
              {block.text.split("*").map((part, n) => (n % 2 === 1 ? <em key={n}>{part}</em> : part))}
            </p>
          );
        if (block.type !== "text") return null;
        const text = <Mixed>{block.text}</Mixed>;
        return (
          <p key={i} className={block.tone === "note" ? "sheet-meta" : undefined}>
            {block.tone === "strong" ? <strong>{text}</strong> : text}
          </p>
        );
      })}
    </LookFrame>
  );
};
