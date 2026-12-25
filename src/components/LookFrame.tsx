import React from "react";
import { useLook, type LookStyle } from "../look";
import "../styles/looks.css";

/** Gives everything inside it the chosen look, or the one named by `as`. */
export const LookFrame: React.FC<{ as?: LookStyle; children: React.ReactNode }> = ({ as, children }) => {
  const look = useLook();
  const style = as ?? look.style;
  const own = {
    "--look-font": `"${look.font}", "Times New Roman", serif`,
    "--look-text": `${look.textSize}pt`,
    "--look-table": `${look.tableSize}pt`,
  } as React.CSSProperties;
  return (
    <div className={`look look-${style}`} style={style === "thesis" ? own : undefined}>
      {children}
    </div>
  );
};
