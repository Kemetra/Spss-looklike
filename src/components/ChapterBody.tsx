import React from "react";
import type { AnalysisReport } from "../types/dataAnalysis";
import { LookFrame } from "./LookFrame";
import { ReportTable } from "./ReportBody";

/** The chapter as Word will show it. */
export const ChapterBody: React.FC<{ report: AnalysisReport }> = ({ report }) => (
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
      if (block.type !== "text") return null;
      const text = <bdi>{block.text}</bdi>;
      return (
        <p key={i} className={block.tone === "note" ? "sheet-meta" : undefined}>
          {block.tone === "strong" ? <strong>{text}</strong> : text}
        </p>
      );
    })}
  </LookFrame>
);
