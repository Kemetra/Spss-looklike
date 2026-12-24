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
}

export interface AiResultText {
  title: string;
  tables: { title: string; columns: string[]; rows: { label: string; cells: string[] }[] }[];
  notes: string[];
}

export type AiTask =
  | { task: "suggest"; language: "ar" | "en"; question: string; columns: AiColumn[]; analyses: AiAnalysis[] }
  | { task: "explain" | "draft"; language: "ar" | "en"; result: AiResultText };

export interface AiPreview {
  instructions: string;
  content: string;
}

export interface AiSegment {
  text: string;
  unverified: boolean;
}

export type AiReply =
  | { type: "suggestion"; analysis: string; outcome: string | null; group: string | null; variables: string[]; reason: string }
  | { type: "noSuggestion"; reason: string }
  | { type: "text"; segments: AiSegment[] };
