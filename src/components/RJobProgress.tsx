import React, { useState } from "react";
import { Square } from "lucide-react";
import { api } from "../api/client";
import { useI18n } from "../i18n";
import { scriptText } from "../i18n/scripts";
import { RText } from "./RText";
import type { RJob } from "../types/scripts";

/** What R is doing now, with a way to stop it. */
export const RJobProgress: React.FC<{ job: RJob | null }> = ({ job }) => {
  const { locale } = useI18n();
  const t = scriptText[locale];
  const [stopping, setStopping] = useState(false);
  return (
    <section className="sheet stack">
      <div className="row-wrap">
        <strong role="status">{!job ? t.starting : job.kind === "script" ? t.running : t.libraries.working}</strong>
        {job && <span className="sheet-meta tabular">{t.seconds(job.seconds)}</span>}
        <button
          type="button"
          className="btn"
          disabled={!job || stopping}
          onClick={() => {
            setStopping(true);
            api.stopRJob().catch(() => setStopping(false));
          }}
        >
          <Square size={14} aria-hidden="true" />
          {stopping ? t.stopping : t.stop}
        </button>
      </div>
      {job?.output && (
        <pre className="rs-output" dir="ltr">
          <RText text={job.output} />
        </pre>
      )}
    </section>
  );
};
