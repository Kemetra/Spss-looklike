import { useEffect, useState } from "react";

const textScale = () => Number(document.documentElement.style.getPropertyValue("--text-scale")) || 1;

/** Whether there is less room than `least` in the window, or in the part of it that `inside` names. Larger letters need as much more. */
export function useNarrow(least: number, inside?: string): boolean {
  const isNarrow = () => ((inside && document.querySelector(inside)?.clientWidth) || window.innerWidth) <= least * textScale();
  const [narrow, setNarrow] = useState(isNarrow);
  useEffect(() => {
    const look = () => setNarrow(isNarrow());
    look();
    window.addEventListener("resize", look);
    // The size of the letters is a style of the page.
    const letters = new MutationObserver(look);
    letters.observe(document.documentElement, { attributes: true, attributeFilter: ["style"] });
    const part = inside ? document.querySelector(inside) : null;
    const size = part && typeof ResizeObserver !== "undefined" ? new ResizeObserver(look) : null;
    if (part) size?.observe(part);
    return () => {
      window.removeEventListener("resize", look);
      letters.disconnect();
      size?.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- isNarrow only reads what is named here
  }, [least, inside]);
  return narrow;
}
