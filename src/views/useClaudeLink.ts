import { useEffect, useRef, useState } from "react";
import { api } from "../api/client";
import type { ClaudeAnswer } from "../types/ai";

// An older version of the app saved the switch under this name.
const STORAGE_KEY = "thesis-studio-claude-link";
const KEPT = 8;
const RETRY = 2000;

export interface ClaudeCall {
  tool: string;
  at: Date;
  ok: boolean;
}

const savedOn = () => {
  try {
    return localStorage.getItem(STORAGE_KEY) === "on";
  } catch {
    return false;
  }
};

/** Opening and closing are asked for one after the other, so that the last wish wins. */
let before: Promise<unknown> = Promise.resolve();
const inTurn = (work: () => Promise<unknown>) => {
  const next = before.then(work);
  before = next.catch(() => {});
  return next;
};

/** Answers the assistant app while the person allows it. */
export function useClaudeLink(answer: (tool: string, args: unknown, client?: string | null) => ClaudeAnswer) {
  const [on, setOn] = useState(savedOn);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [calls, setCalls] = useState<ClaudeCall[]>([]);
  // A question sees the app as it is when the question comes.
  const newest = useRef(answer);
  newest.current = answer;

  useEffect(() => {
    if (!on) return;
    let live = true;
    const listen = async () => {
      await inTurn(api.linkStart);
      if (!live) return;
      setOpen(true);
      setError(null);
      while (live) {
        const asked = await api.linkTake();
        for (const { id, tool, arguments: args, client } of asked) {
          let said: ClaudeAnswer;
          try {
            said = live ? newest.current(tool, args, client) : { ok: false, text: "The person has just closed the way to Thesis Studio." };
          } catch {
            said = { ok: false, text: "Thesis Studio could not answer this." };
          }
          setCalls((old) => [{ tool, at: new Date(), ok: said.ok }, ...old].slice(0, KEPT));
          await api.linkAnswer(id, said);
        }
      }
    };
    const keep = () =>
      listen().catch((e) => {
        if (!live) return;
        setOpen(false);
        setError(e);
        setTimeout(() => live && keep(), RETRY);
      });
    void keep();
    return () => {
      live = false;
      setOpen(false);
      void inTurn(api.linkStop).catch(() => {});
    };
  }, [on]);

  return {
    on, open, error, calls,
    turn: (next: boolean) => {
      setOn(next);
      setError(null);
      try {
        localStorage.setItem(STORAGE_KEY, next ? "on" : "off");
      } catch {
        // It is asked for again next time.
      }
    },
  };
}
export type ClaudeLinkSession = ReturnType<typeof useClaudeLink>;
