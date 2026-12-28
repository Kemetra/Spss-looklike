import React, { useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, Lock, Send, Waypoints } from "lucide-react";
import { loadAiSettings } from "../ai";
import { AiSend, receiverOf } from "../components/AiSend";
import { Mixed } from "../components/Mixed";
import { NotHereList } from "../components/NotHere";
import { useI18n } from "../i18n";
import { commentsText } from "../i18n/comments";
import { dataAnalysisText } from "../i18n/dataAnalysis";
import { mapChangeText } from "../i18n/mapChange";
import { thesisMapText } from "../i18n/thesisMap";
import type { AiTask } from "../types/ai";
import type { DatasetSummary, Preparation } from "../types/dataAnalysis";
import { NEW_CHAPTER } from "./chapter";
import { MOST_COMMENTS, after, readingOf, toRead, withReadings } from "./commentReading";
import type { CommentCard, Desk } from "./comments";
import { commentsTask, studyForAi } from "./mapChange";
import { absentFrom } from "./notHere";
import type { ChangeSession } from "./useMapChange";
import type { useOutputs } from "./useOutputs";
import "../styles/thesis-map.css";

/** What the comments of the page still ask for, and those that were not read yet for the open data. */
export function useAsking(desk: Desk, change: ChangeSession, data: DatasetSummary | null) {
  const [ai] = useState(loadAiSettings);
  const { file } = change;
  const asking = after(desk, null, (c) => (change.asks(c) ?? 0) > 0);
  const waiting = useMemo(() => toRead(desk, file), [desk, file]);
  return { ai, asking, waiting, canRead: ai.on && data !== null && waiting.length > 0 };
}
type Asking = ReturnType<typeof useAsking>;

/** The way into the comments that ask for a change, and to reading those that wait. Without the assistant, one line. */
export const NextComments: React.FC<{
  asked: Asking;
  /** What is sent is open beside it, with its own filled button. */
  quiet: boolean;
  onRead: () => void;
  onAnswer: (card: CommentCard) => void;
  onData: () => void;
  onSettings: () => void;
}> = ({ asked: { ai, asking, waiting, canRead }, quiet, onRead, onAnswer, onData, onSettings }) => {
  const { locale, dir } = useI18n();
  const t = commentsText[locale].asked;
  const Next = dir === "rtl" ? ArrowLeft : ArrowRight;
  return (
    <>
      {asking.length > 0 && (
        <div className="stack dk-next">
          <strong role="status">{t.asking(asking.length)}</strong>
          <div>
            <button type="button" className={quiet ? "btn btn-sm" : "btn btn-sm btn-primary"} onClick={() => onAnswer(asking[0])}>
              {t.first(asking.length)}
              <Next size={15} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
      {canRead ? (
        <div>
          <button type="button" className={quiet || asking.length > 0 ? "btn btn-sm" : "btn btn-sm btn-primary"} onClick={onRead}>
            <Waypoints size={15} aria-hidden="true" />
            {t.read(waiting.length)}
          </button>
        </div>
      ) : (
        waiting.length > 0 && (
          <p className="sheet-meta">
            {ai.on ? t.noData : t.off}{" "}
            <button type="button" className="link" onClick={ai.on ? onData : onSettings}>
              {ai.on ? mapChangeText[locale].openData : thesisMapText[locale].start.turnOn}
            </button>
          </p>
        )
      )}
    </>
  );
};

/** What goes to the assistant so that it reads the comments, and Send. */
export const SendComments: React.FC<{
  asked: Asking;
  outputs: ReturnType<typeof useOutputs>;
  data: DatasetSummary;
  preparation: Preparation;
  file: string;
  onDone: () => void;
}> = ({ asked: { ai, waiting }, outputs, data, preparation, file, onDone }) => {
  const { locale } = useI18n();
  const t = commentsText[locale].asked;
  const w = mapChangeText[locale].words;
  const { kinds } = dataAnalysisText[locale];
  const { items, setComments } = outputs;
  const chapter = outputs.chapter ?? NEW_CHAPTER;
  const now = useMemo(() => waiting.slice(0, MOST_COMMENTS), [waiting]);
  const task = useMemo<AiTask>(() => commentsTask(now, studyForAi(chapter, items, data, preparation, kinds, locale)), [now, chapter, items, data, preparation, kinds, locale]);
  return (
    <section className="stack pick-open" aria-label={t.read(waiting.length)}>
      <h2 className="pick-title">{t.read(waiting.length)}</h2>
      <p className="sheet-meta">{t.readHint}</p>
      <div className="tm-two tm-send">
        <div>
          <h3>
            <Send size={18} aria-hidden="true" /> {w.sent(receiverOf(ai, locale))}
          </h3>
          <ul>
            <li>{t.sent(now.length)}</li>
            {chapter.hypotheses.length > 0 && <li>{w.sentStudy(chapter.hypotheses.length)}</li>}
            <li>{w.sentColumns(data.columns.length)}</li>
          </ul>
        </div>
        <div>
          <h3>
            <Lock size={18} aria-hidden="true" /> {w.stays}
          </h3>
          <ul>
            <li>{t.staysNames}</li>
            <li>{w.staysAnswers}</li>
            <li>{w.staysNumbers}</li>
          </ul>
        </div>
      </div>
      {waiting.length > now.length && <p>{t.rest(waiting.length - now.length)}</p>}
      <AiSend
        settings={ai}
        task={task}
        onReply={(reply, by) => {
          if (reply.type !== "comments") return;
          setComments((all, list) => withReadings(all, now.map((c) => c.id), reply.comments, file, list.chapter ?? NEW_CHAPTER, by));
          onDone();
        }}
        onCancel={onDone}
        own={{ exact: w.readAll, send: t.send, icon: Waypoints }}
      />
    </section>
  );
};

/** What one open comment asks for, as far as it was read, and the way to its changes. */
export const CommentAsks: React.FC<{ card: CommentCard; change: ChangeSession; onAnswer: (card: CommentCard) => void }> = ({ card, change, onAnswer }) => {
  const { locale } = useI18n();
  const t = commentsText[locale];
  const n = change.asks(card);
  const read = readingOf(card, change.file)?.changes;
  const nothing = n === 0;
  const misfits = change.misfits(card);
  return (
    <div className="stack">
      {read && (
        <div>
          {n !== null && n > 0 && <p>{t.asked.asks(n)}</p>}
          {misfits > 0 && <p>{t.asked.misfit(misfits)}</p>}
          {nothing && misfits === 0 && read.cannot.length === 0 && <p>{t.asked.asksNothing}</p>}
          {read.note && (
            <p className="sheet-meta">
              {mapChangeText[locale].note} <Mixed>{read.note}</Mixed>
            </p>
          )}
          {read.cannot.length > 0 && (
            <>
              <p className="sheet-meta">{t.asked.cannot}</p>
              <ul className="dk-list">
                {read.cannot.map((c) => (
                  <li key={c}>
                    <Mixed>{c}</Mixed>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
      <NotHereList list={absentFrom(card.text, locale)} />
      <div className="row-wrap">
        <button type="button" className={nothing ? "link" : "btn btn-sm"} onClick={() => onAnswer(card)}>
          {!nothing && <Waypoints size={15} aria-hidden="true" />}
          {nothing ? t.asked.byHand : t.ask}
        </button>
        {!nothing && <span className="sheet-meta">{t.askHint}</span>}
      </div>
    </div>
  );
};
