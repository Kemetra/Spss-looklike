import type { AiConnection, AiProvider, AiResultText } from "./types/ai";
import type { AnalysisReport } from "./types/dataAnalysis";

const STORAGE_KEY = "thesis-studio-ai";

/** The key itself is never here: it is in Windows Credential Manager. */
export interface AiSettingsValue {
  on: boolean;
  provider: AiProvider;
  /** Empty means the default model of the service. */
  models: Partial<Record<AiProvider, string>>;
  localPort: number;
}

const OFF: AiSettingsValue = { on: false, provider: "gemini", models: {}, localPort: 11434 };

export function loadAiSettings(): AiSettingsValue {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") as Partial<AiSettingsValue>;
    return { ...OFF, ...saved, on: saved.on === true };
  } catch {
    return OFF;
  }
}

export function saveAiSettings(value: AiSettingsValue) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
  } catch {
    // Without storage the assistant simply stays off next time.
  }
}

export const connectionOf = (s: AiSettingsValue): AiConnection => ({
  provider: s.provider,
  model: s.models[s.provider] ?? "",
  localPort: s.provider === "local" ? s.localPort : null,
});

/** `default_model` in `provider.rs`. A model on this computer has none. */
export const DEFAULT_MODELS: Record<AiProvider, string> = { gemini: "gemini-3.8-flash", openai: "gpt-6.3-astra", claude: "claude-opus-5-6", local: "" };

/** Who wrote a text, or proposed something, for the person. "claude_app" and "assistant_app": the Claude app, or another assistant app, on this computer, which do not say their model: `model` holds the name that the app gives itself, or nothing. */
export interface AiWriter {
  service: AiProvider | "claude_app" | "assistant_app";
  model: string;
  at: string;
}
export const writerNow = (s: AiSettingsValue): AiWriter => ({ service: s.provider, model: s.models[s.provider]?.trim() || DEFAULT_MODELS[s.provider], at: new Date().toISOString() });
const isWriter = (x: Partial<AiWriter>) => [x.service, x.model, x.at].every((v) => typeof v === "string");
export const readWriter = (x: unknown): AiWriter | undefined => (typeof x === "object" && x !== null && isWriter(x) ? (x as AiWriter) : undefined);

/** Models that Ollama runs on its own servers, although they are asked through this computer. */
export const isCloudModel = (s: AiSettingsValue) => s.provider === "local" && /(^|[:-])cloud($|[:-])/i.test((s.models.local ?? "").trim());

/** The result as shown on screen, without the line that names the file and without the words of single cells. */
export function resultForAi(report: AnalysisReport, fileName: string): AiResultText {
  // Direction marks only help the screen.
  const clean = (s: string) => s.replace(/[\u200e\u200f\u2066-\u2069]/g, "");
  return {
    title: clean(report.title),
    tables: report.tables.filter((t) => !t.onePerRow).map((t) => ({
      title: clean(t.title),
      columns: t.headers.slice(1).map(clean),
      rows: t.rows.map(([label, ...cells]) => ({ label: clean(label), cells: cells.map(clean) })),
    })),
    notes: [...report.paragraphs, ...report.footnotes.filter((f) => !f.includes(fileName) && !report.ofCells?.includes(f))].map(clean),
  };
}
