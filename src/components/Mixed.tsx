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
 * The same for a line in pieces, some of which are drawn in their own way, such as a number to press. A range can lie
 * across several of them: "[0.066", ", " and "0.934]". `whole`: a piece that must not be cut in two.
 */
export function PiecesInOrder<T extends { text: string }>({ of, whole, children }: { of: T[]; whole: (piece: T) => boolean; children: (piece: T, text: string, at: number) => React.ReactNode }) {
  const starts = of.reduce<number[]>((all, p) => [...all, all[all.length - 1] + p.text.length], [0]);
  const drawn = (from: number, to: number) =>
    of.map((piece, i) => {
      const text = piece.text.slice(Math.max(0, from - starts[i]), Math.max(0, to - starts[i]));
      return text && <React.Fragment key={i}>{children(piece, text, i)}</React.Fragment>;
    });
  const out: React.ReactNode[] = [];
  let [at, done] = [0, 0];
  for (const { text, turned, behind } of numbersApart(of.map((p) => p.text).join(""))) {
    let [from, to] = [at, at + text.length];
    at = to;
    if (!turned) continue;
    of.forEach((p, i) => {
      if (whole(p) && starts[i] < to && starts[i + 1] > from) [from, to] = [Math.min(from, starts[i]), Math.max(to, starts[i + 1])];
    });
    // Two ranges in one piece stay together.
    if (from < done) continue;
    out.push(
      <React.Fragment key={from}>
        {drawn(done, from)}
        <span dir="ltr">{drawn(from, to)}</span>
        {behind && <span className="from-right" />}
      </React.Fragment>,
    );
    done = to;
  }
  return (
    <>
      {out}
      {drawn(done, starts[of.length])}
    </>
  );
}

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
