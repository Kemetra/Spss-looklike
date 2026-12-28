import React, { useEffect, useRef, useState } from "react";
import { Square } from "lucide-react";
import { useI18n } from "../i18n";
import { dataAnalysisText } from "../i18n/dataAnalysis";
import { scriptText } from "../i18n/scripts";
import "../styles/stop.css";

/** Most calculations end before anyone could read this, so it waits. */
const SHOW_AFTER = 1;

/** How often it asks how far the calculation has come. */
const ASK_EVERY = 500;

type Progress = [done: number, all: number] | null;

/**
 * Says that R is calculating and for how long, with a way to stop it. It is on the page only while something is calculated.
 * `progress` says how many samples are done, for the calculations that count them.
 * `atOnce`: nothing else is there to look at, so it does not wait.
 */
export const StopCalculation: React.FC<{ onStop: () => Promise<unknown>; progress?: () => Promise<Progress>; atOnce?: boolean }> = ({ onStop, progress, atOnce = false }) => {
  const { locale } = useI18n();
  const t = scriptText[locale];
  const [seconds, setSeconds] = useState(0);
  const [stopping, setStopping] = useState(false);
  const [steps, setSteps] = useState<Progress>(null);
  useEffect(() => {
    const start = Date.now();
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - start) / 1000)), 250);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!progress) return;
    let here = true;
    const timer = setInterval(() => void progress().then((now) => here && setSteps(now), () => {}), ASK_EVERY);
    return () => {
      here = false;
      clearInterval(timer);
    };
  }, [progress]);
  if (!atOnce && seconds < SHOW_AFTER) return null;
  return (
    <div className="stop-bar">
      <span role="status">{dataAnalysisText[locale].running}</span>
      {seconds > 0 && <span className="sheet-meta tabular">{t.seconds(seconds)}</span>}
      {steps && (
        <>
          <progress className="rs-bar stop-steps" value={steps[0]} max={steps[1]} aria-hidden="true" />
          <span className="sheet-meta tabular">{t.samples(steps[0].toLocaleString("en-US"), steps[1].toLocaleString("en-US"))}</span>
        </>
      )}
      <button
        type="button"
        className="btn btn-sm"
        disabled={stopping}
        onClick={() => {
          setStopping(true);
          onStop().catch(() => setStopping(false));
        }}
      >
        <Square size={14} aria-hidden="true" />
        {stopping ? t.stopping : t.stop}
      </button>
    </div>
  );
};

/** What came of the stop. The button that was pressed is gone, so the keyboard goes here. */
export const StoppedNote: React.FC<{ text?: string }> = ({ text }) => {
  const { locale } = useI18n();
  const note = useRef<HTMLParagraphElement | null>(null);
  useEffect(() => note.current?.focus({ preventScroll: true }), []);
  return (
    <p ref={note} tabIndex={-1} className="callout callout-info stop-note" role="status">
      {text ?? dataAnalysisText[locale].stopped}
    </p>
  );
};
