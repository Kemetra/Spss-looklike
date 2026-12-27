import React, { useEffect, useRef, useState } from "react";
import { Download, FolderOpen, RefreshCw } from "lucide-react";
import { api, pickDirectoryDialog, R_DOWNLOAD, type GettingR } from "../api/client";
import { useI18n } from "../i18n";
import { rSetupText } from "../i18n/rSetup";
import type { RuntimeSnapshot } from "../types/domain";
import "../styles/planning.css";
import "../styles/r-setup.css";

const PROGRESS_EVERY = 500;
const megabytes = (bytes: number) => Math.round(bytes / 1e6);

/** The button that gets R. The app goes on with it while the person looks at other pages, so each page asks how far it is. */
const GetR: React.FC<{ onReady: () => Promise<void> }> = ({ onReady }) => {
  const { locale } = useI18n();
  const t = rSetupText[locale];
  const [now, setNow] = useState<GettingR | null>(null);
  const [round, setRound] = useState(0);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const seeReady = useRef(onReady);
  seeReady.current = onReady;

  useEffect(() => {
    let live = true;
    let timer = 0;
    let wasRunning = false;
    const look = () =>
      api.getRProgress().then(
        (next) => {
          if (!live) return;
          setNow(next);
          if (next.running) timer = window.setTimeout(look, PROGRESS_EVERY);
          else if (wasRunning && !next.problem) {
            setReady(true);
            void seeReady.current().finally(() => live && setReady(false));
          }
          wasRunning = next.running;
        },
        // One lost answer must not leave the page standing at "Downloading".
        () => {
          if (live && wasRunning) timer = window.setTimeout(look, PROGRESS_EVERY);
        },
      );
    look();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [round]);

  const start = async () => {
    setReady(false);
    setFailed(null);
    try {
      await api.startGetR();
      setRound((n) => n + 1);
    } catch (e) {
      setFailed(String(e));
    }
  };

  const step = now?.running ? now.step : null;
  const size = step?.step === "downloading" && step.total > 0 ? step : null;
  const problem = now?.problem && now.problem !== "stopped" ? t.problem[now.problem] : null;
  if (now?.running)
    return (
      <div className="r-auto stack">
        <span role="status">{step?.step === "installing" ? t.installing : t.downloading}</span>
        <progress className="rs-bar" aria-label={t.downloading} {...(size ? { value: size.done, max: size.total } : {})} />
        {step?.step !== "installing" && (
          <div className="row-wrap">
            <button type="button" className="btn" onClick={() => api.stopGetR()}>
              {t.stop}
            </button>
            {size && <span className="muted">{t.megabytes(megabytes(size.done), megabytes(size.total))}</span>}
          </div>
        )}
      </div>
    );
  return (
    <div className="r-auto stack">
      <span>{t.getWhy}</span>
      {(failed ?? problem) && <p role="alert">{failed ?? problem}</p>}
      {ready && <p role="status">{t.finished}</p>}
      <div>
        <button type="button" className="btn btn-primary" onClick={start}>
          <Download size={16} aria-hidden="true" />
          {t.get}
        </button>
      </div>
    </div>
  );
};

/** What to do when R cannot be used, one step after another. The page goes away by itself when R is found. */
export const RSetup: React.FC<{ runtime: RuntimeSnapshot; onRuntimeChange: (rt: RuntimeSnapshot) => void }> = ({ runtime, onRuntimeChange }) => {
  const { locale } = useI18n();
  const t = rSetupText[locale];
  const problem = runtime.rProblem ?? "missing";
  const [message, setMessage] = useState<string | null>(null);
  const [byHand, setByHand] = useState(false);
  const [looking, setLooking] = useState(false);

  const look = async (place: string | null, otherwise: string) => {
    setLooking(true);
    setMessage(null);
    try {
      let found = await api.setRscriptPath(place);
      // A wrong folder must not hide an R that the app can find itself.
      if (place !== null && !found.rAvailable) found = await api.setRscriptPath(null);
      if (!found.rAvailable) setMessage(otherwise);
      onRuntimeChange(found);
    } catch (e) {
      setMessage(String(e));
    } finally {
      setLooking(false);
    }
  };

  const chooseFolder = async () => {
    const folder = await pickDirectoryDialog(t.chooseFolder);
    if (folder) await look(folder, t.notThere);
  };

  return (
    <section className="r-setup stack" aria-label={t[problem]}>
      <h2 className="sheet-title">{t[problem]}</h2>
      <p>{t.why[problem]}</p>
      {api.isTauri() && (
        <>
          <GetR onReady={() => look(null, t.notYet)} />
          <h3>{t.byYourself}</h3>
        </>
      )}
      <ol className="r-steps">
        {t.steps.map(([title, detail], i) => (
          <li key={title}>
            <strong>{title}</strong>
            <span>{detail}</span>
            {i === 0 && (
              <div className="r-get stack">
                <div>
                  <button
                    type="button"
                    className={api.isTauri() ? "btn" : "btn btn-primary"}
                    onClick={() => {
                      setByHand(true);
                      // The address stays on the page, so a browser that does not open is no dead end.
                      api.openRDownload().catch(() => {});
                    }}
                  >
                    <Download size={16} aria-hidden="true" />
                    {t.download}
                  </button>
                </div>
                {byHand && (
                  <span>
                    {t.byHand} <bdi dir="ltr" className="r-address">{R_DOWNLOAD}</bdi>
                  </span>
                )}
              </div>
            )}
          </li>
        ))}
      </ol>
      <div className="row-wrap">
        <button type="button" className="btn" onClick={() => look(null, t.notYet)} disabled={looking}>
          <RefreshCw size={15} aria-hidden="true" />
          {looking ? t.looking : t.again}
        </button>
        {api.isTauri() && (
          <button type="button" className="btn" onClick={chooseFolder} disabled={looking}>
            <FolderOpen size={15} aria-hidden="true" />
            {t.elsewhere}
          </button>
        )}
      </div>
      {message && <p role="status">{message}</p>}
    </section>
  );
};
