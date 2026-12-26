import React, { useMemo } from "react";
import { Pencil } from "lucide-react";
import type { AnalysisReport, ReportBlock } from "../types/dataAnalysis";
import { setText } from "../look";
import { useTerms } from "../views/thesisFiles";
import { AS_IS, reportWith } from "../views/thesisWords";
import { BarsFigure } from "./BarsFigure";
import { LookFrame } from "./LookFrame";
import { Mixed } from "./Mixed";
import { ReportTable } from "./ReportBody";
import { ReportFigures } from "./ReportFigures";

/** One block of the paper. While the person writes beside it, only the blocks that change are drawn again. */
const Block = React.memo<{ block: ReportBlock }>(({ block }) => {
  if (block.type === "heading") {
    const Heading = block.level === 2 ? "h3" : "h4";
    return <Heading className="ch-heading">{block.text}</Heading>;
  }
  if (block.type === "table") return <ReportTable table={block} />;
  if (block.type === "figure") return <ReportFigures figures={[block.figure]} name={block.name} />;
  if (block.type === "bars") return <BarsFigure bars={block} />;
  if (block.type === "source")
    return (
      <p className="pp-source" dir="ltr" lang="en">
        {block.text.split("*").map((part, n) => (n % 2 === 1 ? <em key={n}>{part}</em> : part))}
      </p>
    );
  if (block.type !== "text") return null;
  const text = <Mixed>{setText(block.text)}</Mixed>;
  return <p className={block.tone === "note" ? "sheet-meta" : undefined}>{block.tone === "strong" ? <strong>{text}</strong> : text}</p>;
}, (a, b) => a.block === b.block || JSON.stringify(a.block) === JSON.stringify(b.block));

/** A part of the paper that can be changed from there. */
export interface PaperPart {
  id: string;
  /** Its blocks: from its heading to the one before `to`. */
  from: number;
  to: number;
  /** What the button beside its heading says. */
  edit: string;
}

const Edit: React.FC<{ label: string; onPress: () => void }> = ({ label, onPress }) => (
  <button type="button" className="ch-edit" onClick={onPress} aria-label={label} title={label}>
    <Pencil size={15} aria-hidden="true" />
  </button>
);

/** A chapter or another paper of the thesis, as Word will show it. */
export const ChapterBody: React.FC<{
  report: AnalysisReport;
  /** Without the words that the supervisor prefers. */
  plain?: boolean;
  /** The parts that have a button beside their heading, in the order of the paper. */
  parts?: PaperPart[];
  /** The part that is open beside the paper. */
  current?: string | null;
  /** The button beside the title, and what it does. */
  title?: { edit: string; onEdit: () => void };
  onEdit?: (id: string) => void;
}> = ({ report: given, plain = false, parts = [], current = null, title, onEdit }) => {
  const own = useTerms(given.locale);
  const terms = plain ? AS_IS : own;
  const report = useMemo(() => reportWith(given, terms), [given, terms]);
  const blocks = report.blocks ?? [];
  const shown: React.ReactNode[] = [];
  for (let i = 0; i < blocks.length; ) {
    const part = parts.find((p) => p.from === i);
    const to = part ? part.to : i + 1;
    const inside = blocks.slice(i, to).map((block, n) => <Block key={i + n} block={block} />);
    shown.push(
      part ? (
        <section key={part.id} className="ch-part" data-part={part.id} data-current={part.id === current || undefined}>
          <div className="ch-top">
            {inside[0]}
            <Edit label={part.edit} onPress={() => onEdit?.(part.id)} />
          </div>
          {inside.slice(1)}
        </section>
      ) : (
        inside[0]
      ),
    );
    i = to;
  }
  const heading = <h2 className="ch-title">{report.title}</h2>;
  return (
    <LookFrame>
      {title ? (
        <div className="ch-top">
          {heading}
          <Edit label={title.edit} onPress={title.onEdit} />
        </div>
      ) : (
        heading
      )}
      {shown}
    </LookFrame>
  );
};
