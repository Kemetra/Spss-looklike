import React from "react";
import { useI18n } from "../i18n";
import { directionOn, numbersApart, numbersInPlace, signsInPlace } from "../i18n/direction";

/** A line with its numbers in their order: "العمر 18-25" would be drawn as 25-18. What a person copies has no marks from here. */
export const InOrder: React.FC<{ children: string }> = ({ children }) => {
  const parts = numbersApart(children);
  if (parts.length === 1 && !parts[0].turned) return <>{children}</>;
  return (
    <>
      {parts.map((p, i) =>
        p.turned ? (
          <React.Fragment key={i}>
            <span dir="ltr">{p.text}</span>
            {p.behind && <span className="from-right" />}
          </React.Fragment>
        ) : (
          p.text
        ),
      )}
    </>
  );
};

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
      <InOrder>{own === "rtl" ? signsInPlace(children) : children}</InOrder>
    </bdi>
  );
};

/** A name in a list to choose from. It has no direction of its own: the names of a list stay under one another at one side. */
export const NameOption: React.FC<{ children: string } & Omit<React.OptionHTMLAttributes<HTMLOptionElement>, "children">> = ({ children, ...rest }) => {
  const { dir } = useI18n();
  return <option {...rest}>{numbersInPlace(dir === "rtl" ? signsInPlace(children) : children)}</option>;
};
