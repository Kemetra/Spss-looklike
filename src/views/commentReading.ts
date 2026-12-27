import { readWriter, type AiWriter } from "../ai";
import type { AiChanges, AiStep } from "../types/ai";
import { isObject } from "./analysisChoices";
import type { Chapter } from "./chapter";
import type { CommentCard, Desk } from "./comments";

/** What the assistant found in a comment. It stays with the card, so that nothing is sent twice. */
export interface Reading {
  /** The data that were open, by `fileKey`. Another file has other columns under the same keys. */
  file: string;
  /** The hypotheses of the chapter then, by id. The changes name them by their place, from 1. */
  hypotheses: string[];
  changes: AiChanges;
  /** Missing in older readings. */
  by?: AiWriter;
}

/** More comments in one request make a reply that is cut short. */
export const MOST_COMMENTS = 30;

export const isOpen = (c: Pick<CommentCard, "state">) => c.state === "todo" || c.state === "ask";
/** The reading of a card, when it belongs to the data that are open. */
export const readingOf = (card: CommentCard, file: string | null): Reading | null => (card.read && card.read.file === file ? card.read : null);
/** Open comments that were not read yet for these data. */
export const toRead = (desk: Desk, file: string | null): CommentCard[] => desk.filter((c) => isOpen(c) && c.text.trim() !== "" && !readingOf(c, file));
/** Those of `asking` in the order of the page, beginning after one of them. */
export function after(desk: Desk, id: string | null, asking: (card: CommentCard) => boolean): CommentCard[] {
  const at = desk.findIndex((c) => c.id === id);
  return [...desk.slice(at + 1), ...desk.slice(0, Math.max(at, 0))].filter((c) => isOpen(c) && asking(c));
}

/** Puts what was found on the cards that were sent, in their order. */
export function withReadings(desk: Desk, sent: string[], found: (AiChanges & { number: number })[], file: string, chapter: Chapter, writer?: AiWriter): Desk {
  const by = new Map(found.map(({ number, ...changes }) => [sent[number - 1], changes]));
  const hypotheses = chapter.hypotheses.map((h) => h.id);
  return desk.map((c) => {
    const changes = by.get(c.id);
    return changes ? { ...c, read: { file, hypotheses, changes, ...(writer && { by: writer }) } } : c;
  });
}

/** The changes of a reading for the chapter as it is now. An analysis for a hypothesis that is gone is dropped. */
export function changesNow({ hypotheses, changes }: Reading, chapter: Chapter): AiChanges {
  const steps = changes.steps.flatMap((s): AiStep[] => {
    if (s.hypothesis === 0) return [s];
    const at = chapter.hypotheses.findIndex((h) => h.id === hypotheses[s.hypothesis - 1]);
    return at < 0 ? [] : [{ ...s, hypothesis: at + 1 }];
  });
  return { ...changes, steps, dropped: changes.dropped + changes.steps.length - steps.length };
}

const isText = (x: unknown): x is string => typeof x === "string";
const isTexts = (x: unknown): x is string[] => Array.isArray(x) && x.every(isText);
const isLimit = (x: unknown) => x === null || typeof x === "number";
const isOrNone = (x: unknown) => x === null || isText(x);
const isList = (x: unknown, fits: (o: Record<string, unknown>) => boolean) => Array.isArray(x) && x.every((o) => isObject(o) && fits(o));
/** A reading as it was saved. One that is not whole is left out, and the comment can be read again. */
export function readReading(raw: unknown): Reading | null {
  if (!isObject(raw) || !isText(raw.file) || !isTexts(raw.hypotheses) || !isObject(raw.changes)) return null;
  const { leaveOut, bringBack, join, scales, steps, cannot, dropped, note } = raw.changes;
  const whole =
    isList(leaveOut, (o) => isText(o.column) && isTexts(o.answers) && isLimit(o.below) && isLimit(o.above) && isText(o.quote)) &&
    isTexts(bringBack) &&
    isList(join, (o) => isText(o.column) && isTexts(o.answers) && isText(o.name)) &&
    isList(scales, (o) => isText(o.key) && isTexts(o.add) && isTexts(o.remove)) &&
    isList(steps, (o) => Number.isInteger(o.hypothesis) && isText(o.analysis) && isOrNone(o.outcome) && isOrNone(o.group) && isTexts(o.variables) && isText(o.reason)) &&
    isTexts(cannot) &&
    Number.isInteger(dropped) &&
    isText(note);
  const by = readWriter(raw.by);
  return whole ? { file: raw.file, hypotheses: raw.hypotheses, changes: raw.changes as unknown as AiChanges, ...(by && { by }) } : null;
}
