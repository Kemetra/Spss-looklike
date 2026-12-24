import React from "react";
import type { AnalysisCatalogItem } from "../types/domain";
import { useI18n } from "../i18n";
import { STATE_LABELS, lockReason, type StudyStage } from "../study/outline";
import { StateIcon } from "./StateIcon";

export const StudyTrack: React.FC<{
  stages: StudyStage[];
  current: StudyStage | null;
  catalog: AnalysisCatalogItem[];
  onOpen: (stage: StudyStage) => void;
}> = ({ stages, current, catalog, onOpen }) => {
  const { locale, tx } = useI18n();

  const note = (stage: StudyStage): string => {
    if (stage.state === "locked") return lockReason(stage.items[0], catalog, locale);
    if (stage.state === "review") return tx("Numbers are ready and wait for your review", "الأرقام جاهزة وتنتظر مراجعتك");
    return STATE_LABELS[stage.state][locale];
  };

  const firstLocked = stages.find((s) => s.state === "locked" && s !== current);

  return (
    <ol className="track">
      {stages.map((stage) => {
        const isNow = stage === current;
        const cls = stage.state === "verified" ? "done" : isNow ? "now" : stage === firstLocked ? "next-locked" : "";
        return (
          <li key={stage.key} className={`track-stage ${cls}`} aria-current={isNow ? "step" : undefined}>
            <StateIcon state={stage.state} size={36} />
            {isNow && <span className="track-here">{tx("You are here", "أنت هنا")}</span>}
            <button type="button" className="track-name" onClick={() => onOpen(stage)}>
              {stage.name}
            </button>
            <p>{note(stage)}</p>
          </li>
        );
      })}
    </ol>
  );
};
