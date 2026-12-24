import React from "react";
import type { LogSnapshot } from "../types/domain";
import { StatusBadge } from "./StatusBadge";

export const LogViewer: React.FC<{ snapshot: LogSnapshot | null }> = ({ snapshot }) => {
  if (!snapshot) {
    return (
      <div className="log-viewer" role="log" aria-label="Execution log viewer">
        <div style={{ color: "#9AA5B4" }}>No run selected.</div>
      </div>
    );
  }

  return (
    <div className="stack" style={{ gap: 8 }}>
      <div className="row-wrap" style={{ justifyContent: "space-between", fontSize: "var(--text-xs)" }}>
        <div className="row-wrap">
          {snapshot.logPathRel && <span className="mono">{snapshot.logPathRel}</span>}
          <span className="tabular" style={{ color: "var(--text-muted)" }}>
            {snapshot.totalBytes.toLocaleString()} bytes
          </span>
          {snapshot.silentSeconds >= 5 && (
            <StatusBadge status="unknown" labelOverride={`Silent ${snapshot.silentSeconds}s`} />
          )}
          {snapshot.truncated && <StatusBadge status="review_required" labelOverride="Bounded / Truncated" />}
          {snapshot.hasPartialLine && <StatusBadge status="running" labelOverride="Partial line buffered" />}
        </div>
        <div className="row-wrap">
          {snapshot.statusMarkers.map((m) => (
            <span key={m} className="na-chip" style={{ fontSize: "0.66rem" }}>
              {m}
            </span>
          ))}
        </div>
      </div>

      {snapshot.note && <div className="sheet-meta">{snapshot.note}</div>}

      <div className="log-viewer" role="log" aria-live="polite" aria-label="Run output log" tabIndex={0}>
        {snapshot.lines.length === 0 ? (
          <div style={{ color: "#9AA5B4" }}>Waiting for log output...</div>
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
