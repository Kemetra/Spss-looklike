/** Mirrors the `thesis-studio-ai` crate. */
export type AiProvider = "gemini" | "openai" | "claude" | "local";

export interface AiConnection {
  provider: AiProvider;
  model: string;
  localPort: number | null;
}

export interface AiColumn {
  key: string;
  name: string;
  description?: string;
  kind: "numeric" | "text";
  distinct: number;
}

export interface AiAnalysis {
  id: string;
  purpose: string;
  needsOutcome: boolean;
  needsGroup: boolean;
  minVariables: number;
  /** The most that the calculation takes; nothing when it takes them all. */
  maxVariables?: number;
  /** What the fields mean, where their names do not say it. */
  fields?: string;
}

/** An analysis that the app has and no step can name. The person opens it. */
export interface AiOther {
  id: string;
  name: string;
}

export interface AiResultText {
  title: string;
  tables: { title: string; columns: string[]; rows: { label: string; cells: string[] }[] }[];
  notes: string[];
}

type Language = "ar" | "en";
export type AiTask =
  | { task: "plan"; language: Language; request: string; hypotheses: string[]; columns: AiColumn[]; analyses: AiAnalysis[]; by_hand: AiOther[] }
  | { task: "map"; language: Language; sections: AiPlanSection[]; questionnaire: string[]; columns: AiColumn[]; analyses: AiAnalysis[]; by_hand: AiOther[] }
  | { task: "change"; language: Language; request: string; hypotheses: { text: string; analyses: string[] }[]; scales: { key: string; name: string; items: string[] }[]; left_out: string[]; columns: AiColumn[]; analyses: AiAnalysis[]; by_hand: AiOther[] }
  | { task: "comments"; language: Language; comments: { text: string; marked?: string }[]; hypotheses: { text: string; analyses: string[] }[]; scales: { key: string; name: string; items: string[] }[]; left_out: string[]; columns: AiColumn[]; analyses: AiAnalysis[]; by_hand: AiOther[] }
  | { task: "explain" | "draft"; language: Language; result: AiResultText }
  | { task: "answer"; language: Language; question: string; hypotheses: AiDecided[]; changes: string[]; results: AiResultText[]; columns: string[]; analyses: string[] }
  | { task: "review"; language: Language; paragraphs: string[]; results: AiResultText[] }
  | { task: "examine"; language: Language; question: string; cover: string[]; evidence: string[]; turns: AiTurn[] }
  | { task: "themes"; language: Language; question: string; topics: string[]; answers: string[] };

/** A part of the research plan that the person ticked. */
export interface AiPlanSection {
  title: string;
  paragraphs: string[];
}

/** A hypothesis with what the app decided, now and before the last change, and the places of its results from 1. */
export interface AiDecided {
  text: string;
  decision: string;
  before: string;
  results: number[];
}

/** What the examiner asked and what the person answered. */
export interface AiTurn {
  ask: string;
  answer: string;
}

export interface AiPreview {
  instructions: string;
  content: string;
}

export interface AiSegment {
  text: string;
  unverified: boolean;
}

/** One analysis that is proposed. Columns are named by key. */
export interface AiStep {
  /** The place of its hypothesis, from 1; 0 for none. */
  hypothesis: number;
  analysis: string;
  outcome: string | null;
  group: string | null;
  variables: string[];
  reason: string;
}

/** A hypothesis in the words of the plan. `paragraph` counts all paragraphs that were sent, from 1. */
export interface AiHypothesis {
  paragraph: number;
  quote: string;
  /** What it speaks of and no column holds; empty when nothing is missing. */
  lacks: string;
}

/** A scale that several columns measure. The steps name it by its key, such as "A1". */
export interface AiAxis {
  key: string;
  name: string;
  items: string[];
  reversed: string[];
}

/** `results` are places in the list that was sent, from 1. */
export interface AiSentence {
  segments: AiSegment[];
  results: number[];
}

export type FindingKind = "cause" | "proof" | "equal" | "size" | "beyond" | "number";
export interface AiFinding {
  paragraph: number;
  quote: string;
  kind: FindingKind;
  why: AiSegment[];
  better: AiSegment[];
}

export interface AiTopic {
  name: string;
  /** Places in the list that was sent, from 1. */
  answers: number[];
}

/** One question of an assistant app on this computer, such as Claude or ChatGPT, and what the app says to it. */
export interface ClaudeQuestion {
  id: number;
  tool: string;
  arguments: unknown;
  /** The name that the assistant app gives itself, which nobody can check. An extension of an older version sends none. */
  client?: string | null;
}
export interface ClaudeAnswer {
  ok: boolean;
  text: string;
}

/** What a request asks to change. Columns, scales and steps are named as in a plan. */
export interface AiChanges {
  /** `answers` as the request says them; `quote`: the words of the request that say who. */
  leaveOut: { column: string; answers: string[]; below: number | null; above: number | null; quote: string }[];
  bringBack: string[];
  /** Answers of one column that are to count as one; `name` is empty when the request gives none. */
  join: { column: string; answers: string[]; name: string }[];
  scales: { key: string; add: string[]; remove: string[] }[];
  steps: AiStep[];
  /** Words of the request that no change was found for. */
  cannot: string[];
  dropped: number;
  note: string;
}
export type AiChangeReply = AiChanges & { type: "change" };

export type AiReply =
  | { type: "plan"; steps: AiStep[]; dropped: number; note: string; by_hand: string[] }
  | { type: "map"; hypotheses: AiHypothesis[]; axes: AiAxis[]; steps: AiStep[]; dropped: number; lost: number; note: string }
  | AiChangeReply
  /** `number`: the place of the comment in the list that was sent, from 1. One that was passed over is not there. */
  | { type: "comments"; comments: (AiChanges & { number: number })[] }
  | { type: "text"; segments: AiSegment[] }
  | { type: "answer"; sentences: AiSentence[]; suggestion: string }
  | { type: "review"; findings: AiFinding[]; dropped: number }
  | { type: "examine"; comment: AiSegment[]; missing: AiSegment[][]; next: AiSegment[] }
  | { type: "themes"; topics: AiTopic[] };
