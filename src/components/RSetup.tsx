import React, { useState } from "react";
import { Download, FolderOpen, RefreshCw } from "lucide-react";
import { api, pickDirectoryDialog, R_DOWNLOAD } from "../api/client";
import { useI18n } from "../i18n";
import { rSetupText } from "../i18n/rSetup";
import type { RuntimeSnapshot } from "../types/domain";
import "../styles/r-setup.css";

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
                    className="btn btn-primary"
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
