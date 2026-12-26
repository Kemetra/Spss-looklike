import React from "react";
import { useI18n } from "../i18n";
import { questionnaireText } from "../i18n/questionnaire";
import type { Unfit } from "./axesInText";
import type { useDataAnalysis } from "./useDataAnalysis";
import type { useOutputs } from "./useOutputs";
import type { MapSession } from "./useThesisMap";
import type { ChangeSession } from "./useMapChange";
import { ChangeView } from "./ChangeView";
import { MapBoard } from "./MapBoard";
import { MapResults } from "./MapResults";
import { MapStart } from "./MapStart";
import "../styles/chapter.css";
import "../styles/thesis-map.css";

/** One page from the research plan to the results chapter: the files, the map, the results with where they came from, and what a request changes in them. */
export const ThesisMapView: React.FC<{
  map: MapSession;
  change: ChangeSession;
  session: ReturnType<typeof useDataAnalysis>;
  outputs: ReturnType<typeof useOutputs>;
  rSetup?: React.ReactNode;
  onShowResult: (id: string) => void;
  onCode: (id: string) => void;
  onChapter: (hypothesis?: string) => void;
  onData: () => void;
  onCheck: () => void;
  onSettings: () => void;
  /** A question about the results, or a request for a change: the words say which. */
  onAsk: (text: string) => void;
  onQuestion: (question: string) => void;
  /** How many questions were answered already. */
  answers: number;
  onAnswers: () => void;
}> = ({ map, change, session, outputs, rSetup, onShowResult, onCode, onChapter, onData, onCheck, onSettings, onAsk, onQuestion, answers, onAnswers }) => {
  const { locale } = useI18n();
  const { chapter, items } = outputs;
  const tested = chapter?.hypotheses.some((h) => h.results.some((l) => items.some((i) => i.id === l.itemId))) ?? false;
  // A map of which nothing ran stays, because it says why.
  const drawn = map.map && (map.map.state !== "finished" || !tested) ? map.map : null;
  const noAnswer = (answers: Unfit) => session.prepare({ ...session.preparation, missing: [...session.preparation.missing, ...answers], words: questionnaireText[locale].words });
  return (
    <>
      {rSetup}
      {change.draft ? (
        <ChangeView key={change.draft.id} session={change} draft={change.draft} chapter={chapter} items={items} data={session.data} preparation={session.preparation} busy={session.busy !== null} onData={onData} onSettings={onSettings} onQuestion={onQuestion} />
      ) : drawn ? (
        <MapBoard key={drawn.id} session={map} map={drawn} items={items} busy={session.busy !== null} onCheck={onCheck} onNoAnswer={noAnswer} />
      ) : chapter && tested && !map.again ? (
        <MapResults chapter={chapter} items={items} data={session.data} open={outputs.shelf.open} map={map.map} change={change} busy={session.busy !== null} onShowResult={onShowResult} onCode={onCode} onChapter={onChapter} onData={onData} onAgain={map.restart} onAsk={onAsk} answers={answers} onAnswers={onAnswers} />
      ) : (
        <MapStart map={map} session={session} chapter={chapter} onBack={tested ? map.cancelRestart : null} onSettings={onSettings} onData={onData} onCheck={onCheck} />
      )}
    </>
  );
};
