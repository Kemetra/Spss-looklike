import { evidencePackText } from "../i18n/evidencePack";
import { sayProposer, sayWhen, sayWriter } from "../i18n/planRecord";
import type { AnalysisItem, DraftWriter } from "./outputs";
import { readPlan, type PlanRecord } from "./planRecord";

type Locale = "ar" | "en";

/** What the app kept of the assistant's part in the study. */
export interface PackedAssistant {
  /** `number`: the place of the plan on the page. */
  plans: { number: number; said: string }[];
  drafts: { result: string; said: string }[];
  /** Drafts beside numbers that were calculated again since. */
  earlier: number;
}

/** A draft in words that say what the assistant did, and what the person did with it. */
function sayPart(by: DraftWriter | undefined, locale: Locale): string {
  const t = evidencePackText[locale].page.assistantDraft;
  return by ? `${t.by(sayWriter(by, locale), sayWhen(by.at, locale))} ${by.edited ? t.edited : t.asItWas}` : t.unknown;
}

export function packedAssistant(plans: PlanRecord[], analyses: AnalysisItem[], folderOf: (item: AnalysisItem) => string, locale: Locale): PackedAssistant {
  return {
    // A plan that cannot be read has no number, here and in the part about the plans.
    plans: plans.flatMap((record) => readPlan(record) ?? []).flatMap((plan, i) => (plan.by ? [{ number: i + 1, said: sayProposer(plan, locale) }] : [])),
    drafts: analyses.flatMap((item) => (item.aiDraft ? [{ result: folderOf(item), said: sayPart(item.draftBy, locale) }] : [])),
    earlier: analyses.reduce((n, item) => n + (item.earlier ?? []).filter((e) => e.aiDraft).length, 0),
  };
}
