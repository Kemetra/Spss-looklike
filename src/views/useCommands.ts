import { useCallback, useState } from "react";
import { api } from "../api/client";
import type { CommandForm, RCommand } from "../types/commands";
import { HINTS, commandId, startingShow, startingValues, type FieldValue, type FormValues, type ShowChoices } from "./commandForm";

const SAVED_KEY = "thesis-studio-command-screens";

/** A command's screen with what the person chose in it. It holds column names, and no data. */
export interface CommandScreen {
  command: RCommand;
  forms: CommandForm[];
  formId: CommandForm["id"];
  values: FormValues;
  show: ShowChoices;
}

export interface SavedScreen extends CommandScreen {
  title: string;
}

function readSaved(): SavedScreen[] {
  try {
    const all: unknown = JSON.parse(localStorage.getItem(SAVED_KEY) ?? "[]");
    return Array.isArray(all) ? all.filter((s) => s?.title && s.command?.name && s.values && s.show && s.forms?.some((f: CommandForm) => f.id === s.formId)) : [];
  } catch {
    return [];
  }
}

/** Lives in the app with the scripts, so a half-filled screen survives a visit to another page. */
export function useCommands(onError: (e: unknown) => void) {
  const [commands, setCommands] = useState<RCommand[] | null>(null);
  const [query, setQuery] = useState("");
  const [library, setLibrary] = useState("");
  const [screen, setScreen] = useState<CommandScreen | null>(null);
  const [opening, setOpening] = useState(false);
  const [saved, setSaved] = useState<SavedScreen[]>(readSaved);
  /** The last code that ran from a screen, to tell its result from a script's. */
  const [ranCode, setRanCode] = useState<string | null>(null);

  const load = useCallback(() => {
    api.listCommands().then(setCommands).catch(onError);
  }, [onError]);
  /** After an install, the list is read again when it is next needed. */
  const forget = useCallback(() => setCommands(null), []);

  const open = async (command: RCommand) => {
    onError(null);
    setOpening(true);
    try {
      const known = HINTS[commandId(command)]?.choices ?? {};
      const forms = (await api.commandForms(command.library, command.name)).map((f) => ({
        ...f,
        options: f.options.map((o) => (known[o.name] ? { ...o, choices: known[o.name] } : o)),
      }));
      const form = forms[0];
      setScreen({ command, forms, formId: form.id, values: startingValues(form, HINTS[commandId(command)]), show: startingShow(command, Boolean(commands?.some((c) => c.library === "broom"))) });
    } catch (e) {
      onError(e);
    } finally {
      setOpening(false);
    }
  };

  const selectForm = (id: CommandForm["id"]) =>
    setScreen((s) => {
      const form = s?.forms.find((f) => f.id === id);
      return s && form ? { ...s, formId: id, values: startingValues(form, HINTS[commandId(s.command)]) } : s;
    });

  const fill = (name: string, value: FieldValue) => setScreen((s) => s && { ...s, values: { ...s.values, [name]: value } });
  const setShow = (show: ShowChoices) => setScreen((s) => s && { ...s, show });

  /** False when the computer did not keep it. A screen with the same title is replaced. */
  const keep = (next: SavedScreen[]) => {
    try {
      localStorage.setItem(SAVED_KEY, JSON.stringify(next));
    } catch {
      return false;
    }
    setSaved(next);
    return true;
  };
  const save = (title: string) => (screen ? keep([...saved.filter((s) => s.title !== title), { ...screen, title }]) : false);
  const remove = (title: string) => keep(saved.filter((s) => s.title !== title));

  return {
    commands, load, forget, query, setQuery, library, setLibrary, screen, setScreen, opening, open, selectForm, fill, setShow,
    saved, save, remove, ranCode, setRanCode,
  };
}

export type CommandSession = ReturnType<typeof useCommands>;
