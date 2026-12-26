import React from "react";
import { useI18n } from "../i18n";
import { directionOn } from "../i18n/direction";

/**
 * A name or a label that can hold both languages, apart from the text around it. A plain `bdi` takes its direction
 * from the first letter, so an Arabic page would show «QU1: المكان هادئ» from its end.
 */
export const Mixed: React.FC<{ children: string | null | undefined } & Omit<React.HTMLAttributes<HTMLElement>, "dir" | "children">> = ({ children, ...rest }) => {
  const { dir } = useI18n();
  if (!children) return null;
  return (
    <bdi dir={directionOn(dir, children)} {...rest}>
      {children}
    </bdi>
  );
};
