import React from "react";
import { useI18n } from "../i18n";
import { directionOn, signsInPlace } from "../i18n/direction";

/**
 * A name or a label that can hold both languages, apart from the text around it. A plain `bdi` takes its direction
 * from the first letter, so an Arabic page would show «QU1: المكان هادئ» from its end.
 */
export const Mixed: React.FC<{ children: string | null | undefined } & Omit<React.HTMLAttributes<HTMLElement>, "dir" | "children">> = ({ children, ...rest }) => {
  const { dir } = useI18n();
  if (!children) return null;
  const own = directionOn(dir, children);
  return (
    <bdi dir={own} {...rest}>
      {own === "rtl" ? signsInPlace(children) : children}
    </bdi>
  );
};

/** A name in a list to choose from. It has no direction of its own: the names of a list stay under one another at one side. */
export const NameOption: React.FC<{ children: string } & Omit<React.OptionHTMLAttributes<HTMLOptionElement>, "children">> = ({ children, ...rest }) => {
  const { dir } = useI18n();
  return <option {...rest}>{dir === "rtl" ? signsInPlace(children) : children}</option>;
};
