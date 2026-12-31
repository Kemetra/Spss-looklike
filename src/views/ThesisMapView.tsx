import React from "react";
import { useI18n } from "../i18n";
import { mapExample } from "../i18n/mapExample";
import { questionnaireText } from "../i18n/questionnaire";
import type { Unfit } from "./axesInText";
import type { CommentCard } from "./comments";
import type { useDataAnalysis } from "./useDataAnalysis";
import type { useOutputs } from "./useOutputs";
import type { MapSession } from "./useThesisMap";
import type { ChangeSession } from "./useMapChange";
import { ChangeView } from "./ChangeView";
import { MapBoard } from "./MapBoard";
import { MapResults } from "./MapResults";
import { MapStart } from "./MapStart";
import type { TrayAt } from "./questionTray";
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
  /** The changes that a comment of the supervisor asks for. */
  onAnswer: (card: CommentCard) => void;
  /** The page of comments, at one of them. */
  onComments: (id: string) => void;
  /** How many questions were answered already. */
  answers: number;
  onAnswers: () => void;
  /** Nothing of a thesis is here yet, so an example mixes with nothing. */
  empty: boolean;
  /** Leaves the example for a new thesis. */
  onOwn: () => void;
  /** What the person has open under "What does this answer rest on?". */
  tray?: TrayAt;
  onTray?: (tray: TrayAt) => void;
}> = ({ map, change, session, outputs, tray, onTray, empty, onOwn, rSetup, onShowResult, onCode, onChapter, onData, onCheck, onSettings, onAsk, onQuestion, onAnswer, onComments, answers, onAnswers }) => {
  const { locale } = useI18n();
  const { chapter, items } = outputs;
  const tested = chapter?.hypotheses.some((h) => h.results.some((l) => items.some((i) => i.id === l.itemId))) ?? false;
  // A map of which nothing ran stays, because it says why.
  const drawn = map.map && (map.map.state !== "finished" || !tested) ? map.map : null;
  const noAnswer = (answers: Unfit) => session.prepareWith((now) => ({ missing: [...now.missing, ...answers], words: questionnaireText[locale].words }));
  return (
    <>
      {rSetup}
      {session.source?.type === "sample" && (
        <p className="callout callout-warn row-wrap tm-example">
          <span>{mapExample[locale].note}</span>
          <button type="button" className="btn btn-sm" onClick={onOwn}>
            {mapExample[locale].own}
          </button>
        </p>
      )}
      {change.draft ? (
        <ChangeView key={change.draft.id} session={change} draft={change.draft} chapter={chapter} items={items} comments={outputs.comments} data={session.data} preparation={session.preparation} busy={session.busy !== null} onData={onData} onSettings={onSettings} onQuestion={onQuestion} onAnswer={onAnswer} onComments={onComments} />
      ) : drawn ? (
        <MapBoard key={drawn.id} session={map} map={drawn} items={items} busy={session.busy !== null} onCheck={onCheck} onNoAnswer={noAnswer} />
      ) : chapter && tested && !map.again ? (
        <MapResults chapter={chapter} items={items} data={session.data} open={outputs.shelf.open} map={map.map} change={change} busy={session.busy !== null} onShowResult={onShowResult} onCode={onCode} onChapter={onChapter} onData={onData} onAgain={map.restart} onAsk={onAsk} answers={answers} onAnswers={onAnswers} tray={tray} onTray={onTray} />
      ) : (
        <MapStart map={map} session={session} chapter={chapter} onBack={tested ? map.cancelRestart : null} onExample={empty && !map.plan ? () => void map.takeExample(locale) : null} onSettings={onSettings} onData={onData} onCheck={onCheck} />
      )}
    </>
  );
};
