import React from "react";
import type { StudyState } from "../study/outline";

/** Four shapes with one key. Awaiting review stays hollow, whatever the numbers say. */
export const StateIcon: React.FC<{ state: StudyState; size?: number }> = ({ state, size = 16 }) => (
  <svg className="state-icon" width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
    {state === "verified" && (
      <>
        <circle cx="8" cy="8" r="7" fill="currentColor" />
        <path
          d="M4.8 8.2l2.3 2.3 4.2-4.6"
          fill="none"
          stroke="var(--state-check, #fff)"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </>
    )}
    {state === "review" && <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" strokeWidth="2.4" />}
    {state === "locked" && (
      <>
        <rect x="2.6" y="7" width="10.8" height="7.6" rx="1.8" fill="currentColor" />
        <path d="M5 7V5a3 3 0 016 0v2" fill="none" stroke="currentColor" strokeWidth="1.7" />
      </>
    )}
    {state === "inadmissible" && (
      <>
        <circle cx="8" cy="8" r="6.4" fill="none" stroke="currentColor" strokeWidth="1.6" />
        <path d="M5.5 5.5l5 5m0-5l-5 5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </>
    )}
    {state === "ready" && <path d="M4 2.5l9 5.5-9 5.5z" fill="currentColor" />}
    {state === "unavailable" && (
      <path d="M3 8h10" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    )}
  </svg>
);
