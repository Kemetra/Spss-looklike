/** The page is drawn again a moment after the work is done, and a button that is still off takes no keyboard. */
const TRIES = 20;
const WAIT = 25;

/** A button that is off while a file is written loses the keyboard. This gives it back once the button is on again, unless the person went elsewhere. */
export function keepPlace(): () => void {
  const was = document.activeElement;
  const back = (left: number) => {
    if (!(was instanceof HTMLElement) || !was.isConnected || document.activeElement !== document.body) return;
    was.focus({ preventScroll: true });
    if (document.activeElement !== was && left > 0) setTimeout(() => back(left - 1), WAIT);
  };
  return () => void setTimeout(() => back(TRIES), 0);
}
