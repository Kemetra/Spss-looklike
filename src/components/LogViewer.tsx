import React from "react";
import type { LogSnapshot } from "../types/domain";
import { useI18n } from "../i18n";
import { StatusBadge } from "./StatusBadge";

export const LogViewer: React.FC<{ snapshot: LogSnapshot | null }> = ({ snapshot }) => {
  const { t, tx, tb } = useI18n();
  if (!snapshot) {
    return (
      <div className="log-viewer" role="log" aria-label={tx("Execution log viewer", "سجل التشغيل")}>
        <div>{tx("No run selected.", "لم تختر تشغيلًا.")}</div>
      </div>
    );
  }

  return (
    <div className="stack" style={{ gap: 8 }}>
      <div className="row-wrap row-between sheet-meta">
        <div className="row-wrap">
          {snapshot.logPathRel && <span className="mono">{snapshot.logPathRel}</span>}
          <span className="tabular">
            {snapshot.totalBytes.toLocaleString()} {t.common.bytes}
          </span>
          {snapshot.silentSeconds >= 5 && (
            <StatusBadge status="unknown" labelOverride={tx(`Silent ${snapshot.silentSeconds}s`, `بلا جديد منذ ${snapshot.silentSeconds} ث`)} />
          )}
          {snapshot.truncated && <StatusBadge status="review_required" labelOverride={tx("Bounded / Truncated", "السجل مختصر")} />}
          {snapshot.hasPartialLine && <StatusBadge status="running" labelOverride={tx("Partial line buffered", "سطر لم يكتمل")} />}
        </div>
        <div className="row-wrap">
          {snapshot.statusMarkers.map((m) => (
            <span key={m} className="na-chip">
              {m}
            </span>
          ))}
        </div>
      </div>

      {snapshot.note && <div className="sheet-meta">{tb(snapshot.note)}</div>}

      <div className="log-viewer" role="log" aria-live="polite" aria-label={tx("Run output log", "سجل التشغيل")} tabIndex={0}>
        {snapshot.lines.length === 0 ? (
          <div>{tx("Waiting for log output...", "في انتظار أول سطر من السجل...")}</div>
        ) : (
          snapshot.lines.map((line, i) => {
            const isWarn = line.includes("WARNING") || line.includes("ERROR") || line.includes("FAILED");
            const isMarker =
              line.includes("START ") ||
              line.includes("CHECKPOINT ") ||
              line.includes("COMPLETED_STAGE") ||
              line.includes("ADMISSIBLE_REVIEW_REQUIRED") ||
              line.includes("NOT_RUN");
            return (
              <div
                key={i}
                className={`log-line ${isWarn ? "log-line-warn" : isMarker ? "log-line-marker" : ""}`}
              >
                {line}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
