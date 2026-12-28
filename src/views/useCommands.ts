import { useCallback, useRef, useState } from "react";
import { api } from "../api/client";
import type { CommandForm, RCommand } from "../types/commands";
import type { ScriptResult } from "../types/scripts";
import { HINTS, commandId, startingShow, startingValues, type FieldValue, type ShowChoices } from "./commandForm";
import { caseScript, isDescribed, runOf, runsTheSame, saysTheSame, type CommandScreen, type OwnMethod, type SavedScreen } from "./ownMethod";

export type { CommandScreen, SavedScreen } from "./ownMethod";

const SAVED_KEY = "thesis-studio-command-screens";

function readSaved(): SavedScreen[] {
  try {
    const all: unknown = JSON.parse(localStorage.getItem(SAVED_KEY) ?? "[]");
    return Array.isArray(all) ? all.filter((s) => s?.title && s.command?.name && s.values && s.show && s.forms?.some((f: CommandForm) => f.id === s.formId)) : [];
  } catch {
    return [];
  }
}

/** The screens that are kept with the thesis, and how to change them. */
export interface ThesisScreens {
  screens: SavedScreen[];
  onScreens: (change: (screens: SavedScreen[]) => SavedScreen[]) => void;
}
const NO_THESIS: ThesisScreens = { screens: [], onScreens: () => {} };

/** Lives in the app with the scripts, so a half-filled screen survives a visit to another page. */
export function useCommands(onError: (e: unknown) => void, { screens: inThesis, onScreens }: ThesisScreens = NO_THESIS) {
  const [commands, setCommands] = useState<RCommand[] | null>(null);
  const [query, setQuery] = useState("");
  const [library, setLibrary] = useState("");
  const [screen, setScreen] = useState<CommandScreen | null>(null);
  /** The open screen came with a thesis, and nobody has looked at its code on this computer. */
  const [strange, setStrange] = useState(false);
  /** The open screen as it was saved the last time; null for one that nobody saved. */
  const [opened, setOpened] = useState<SavedScreen | null>(null);
  /** The code of the test cases that ran on this computer since the app was started. */
  const [ranHere, setRanHere] = useState<string[]>([]);
  const [opening, setOpening] = useState(false);
  const [saved, setSaved] = useState<SavedScreen[]>(readSaved);
  /** The last code that ran from a screen, to tell its result from a script's. */
  const [ranCode, setRanCode] = useState<string | null>(null);
  // A test case can end after another page or another screen was opened.
  const kept = useRef(saved);
  /** The screens of theses whose code the person let run since the app was started. */
  const allowed = useRef<CommandScreen[]>([]);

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
      setStrange(false);
      setOpened(null);
      setScreen({ command, forms, formId: form.id, values: startingValues(form, HINTS[commandId(command)]), show: startingShow(command, Boolean(commands?.some((c) => c.library === "broom"))) });
    } catch (e) {
      onError(e);
    } finally {
      setOpening(false);
    }
  };

  /** Opens a saved screen. One that is only in the thesis can come from anybody, and its code can do anything that R can. */
  const openSaved = (next: SavedScreen) => {
    onError(null);
    setStrange(![...saved, ...allowed.current].some((s) => runsTheSame(s, next)));
    setOpened(next);
    setScreen(next);
  };
  const close = () => setScreen(null);
  /** The person looked at the code and wants it to run. A test case that could not be shown as code comes in without what it was filled with. */
  const allow = () => {
    if (!screen) return;
    const test = screen.own?.test;
    const seen = test && caseScript(screen) === null ? { ...screen, own: { ...screen.own!, test: { ...test, values: {}, ran: null } } } : screen;
    allowed.current.push(seen);
    setScreen(seen);
    setStrange(false);
  };

  const selectForm = (id: CommandForm["id"]) =>
    setScreen((s) => {
      const form = s?.forms.find((f) => f.id === id);
      if (!s || !form) return s;
      // The other arrangement has other options, so the test case is filled again too.
      const own = s.own?.test ? { ...s.own, test: { ...s.own.test, values: {}, ran: null } } : s.own;
      return { ...s, formId: id, values: startingValues(form, HINTS[commandId(s.command)]), own };
    });

  const fill = (name: string, value: FieldValue) => setScreen((s) => s && { ...s, values: { ...s.values, [name]: value } });
  const setShow = (show: ShowChoices) => setScreen((s) => s && { ...s, show });
  const setOwn = (own: OwnMethod) => setScreen((s) => s && { ...s, own });

  /** False when the computer did not keep it. */
  const keep = useCallback((next: SavedScreen[]) => {
    try {
      localStorage.setItem(SAVED_KEY, JSON.stringify(next));
    } catch {
      return false;
    }
    kept.current = next;
    setSaved(next);
    return true;
  }, []);
  /** The test case of a screen that came with a thesis: what the file says about its run was not seen on this computer. */
  const ranElsewhere = (s: CommandScreen) => Boolean(s.own?.test?.ran) && !saved.some((x) => runsTheSame(x, s)) && !ranHere.includes(caseScript(s) ?? "");
  /** Whether saving under this title would replace another screen than the open one. */
  const isTaken = (title: string) => [...saved, ...inThesis].some((s) => s.title === title && !(opened && opened.title === title && saysTheSame(s, opened)));
  /** Whether nothing else keeps what the person wrote about this method. */
  const isOnlyCopy = (s: SavedScreen, others: SavedScreen[]) => isDescribed(s.own) && !others.some((x) => saysTheSame(x, s));
  /** Keeps the open screen with the thesis and on this computer, where it is ready for other theses too. A screen with the same title is replaced. */
  const save = (title: string) => {
    if (!screen) return false;
    // This computer keeps only a run that it saw.
    const own = ranElsewhere(screen) ? { ...screen.own!, test: { ...screen.own!.test!, ran: null } } : screen.own;
    const next = { ...screen, own, title };
    const withNext = (all: SavedScreen[]) => [...all.filter((s) => s.title !== title), next];
    setScreen(next);
    setOpened(next);
    onScreens(withNext);
    return keep(withNext(saved));
  };
  const remove = (title: string) => keep(saved.filter((s) => s.title !== title));
  const removeFromThesis = (title: string) => onScreens((all) => all.filter((s) => s.title !== title));

  /** What came of a test case goes to every screen that has this very case, open or saved. */
  const caseRan = useCallback(
    (code: string, result: ScriptResult) => {
      const withRun = <T extends CommandScreen>(s: T): T => {
        const ran = s.own?.test && caseScript(s) === code ? runOf(s, result) : null;
        return ran ? { ...s, own: { ...s.own!, test: { ...s.own!.test!, ran } } } : s;
      };
      const all = (screens: SavedScreen[]) => {
        const next = screens.map(withRun);
        return next.some((s, i) => s !== screens[i]) ? next : screens;
      };
      setScreen((s) => s && withRun(s));
      setRanHere((all) => (result.status === "stopped" || all.includes(code) ? all : [...all, code]));
      const here = all(kept.current);
      if (here !== kept.current) keep(here);
      onScreens(all);
    },
    [keep, onScreens],
  );

  return {
    commands, load, forget, query, setQuery, library, setLibrary, screen, strange, allow, opening, open, openSaved, close, selectForm, fill, setShow, setOwn,
    saved, inThesis, save, isTaken, isOnlyCopy, ranElsewhere, remove, removeFromThesis, caseRan, ranCode, setRanCode,
  };
}

export type CommandSession = ReturnType<typeof useCommands>;
