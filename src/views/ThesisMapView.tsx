import React from "react";
import type { useDataAnalysis } from "./useDataAnalysis";
import type { useOutputs } from "./useOutputs";
import type { MapSession } from "./useThesisMap";
import { MapBoard } from "./MapBoard";
import { MapResults } from "./MapResults";
import { MapStart } from "./MapStart";
import "../styles/chapter.css";
import "../styles/thesis-map.css";

/** One page from the research plan to the results chapter: the files, the map, and the results with where they came from. */
export const ThesisMapView: React.FC<{
  map: MapSession;
  session: ReturnType<typeof useDataAnalysis>;
  outputs: ReturnType<typeof useOutputs>;
  rSetup?: React.ReactNode;
  onShowResult: (id: string) => void;
  onCode: (id: string) => void;
  onChapter: () => void;
  onData: () => void;
  onSettings: () => void;
}> = ({ map, session, outputs, rSetup, onShowResult, onCode, onChapter, onData, onSettings }) => {
  const { chapter, items } = outputs;
  const tested = chapter?.hypotheses.some((h) => h.results.some((l) => items.some((i) => i.id === l.itemId))) ?? false;
  // A map of which nothing ran stays, because it says why.
  const drawn = map.map && (map.map.state !== "finished" || !tested) ? map.map : null;
  return (
    <>
      {rSetup}
      {drawn ? (
        <MapBoard key={drawn.id} session={map} map={drawn} items={items} busy={session.busy !== null} />
      ) : chapter && tested && !map.again ? (
        <MapResults chapter={chapter} items={items} data={session.data} map={map.map} onShowResult={onShowResult} onCode={onCode} onChapter={onChapter} onAgain={map.restart} />
      ) : (
        <MapStart map={map} session={session} chapter={chapter} onBack={tested ? map.cancelRestart : null} onSettings={onSettings} onData={onData} />
      )}
    </>
  );
};
