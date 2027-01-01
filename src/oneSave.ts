import { useEffect, useRef } from "react";

/** Every place that says what came of a save. Only the last save is true of the files as they are now. */
const places = new Set<() => void>();

/** A file is being written, so what was said of the save before it goes away, wherever it stands. */
export const newSave = () => places.forEach((forget) => forget());

/** `forget` takes away what this place says of a save, once another one begins. */
export function useOneSave(forget: () => void) {
  const now = useRef(forget);
  useEffect(() => {
    now.current = forget;
  });
  useEffect(() => {
    const mine = () => now.current();
    places.add(mine);
    return () => void places.delete(mine);
  }, []);
}
