import { useEffect, useRef } from "react";
import { pickSaveFileDialog } from "./api/client";

/** Every place that says what came of a save. Only the last save is true of the files as they are now. */
const places = new Set<() => void>();

/** A file is being written, so what was said of the save before it goes away, wherever it stands. */
export const newSave = () => places.forEach((forget) => forget());

/** Asks where a file goes. Null when the person changed their mind, and then the save before is still the last one. */
export async function placeToSave(...ask: Parameters<typeof pickSaveFileDialog>): Promise<string | null> {
  const dest = await pickSaveFileDialog(...ask);
  if (dest) newSave();
  return dest;
}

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
