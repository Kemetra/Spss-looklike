import type { Locale } from "../i18n";
import { decisionPaperText } from "../i18n/decisionPaper";
import { planningText } from "../i18n/planning";
import type { PlanResult } from "../types/planning";
import { formatNumber } from "./analysisReport";
import { isScale, readNumber, rehearsalReport, type Study, type Tested } from "./planning";

/** Which way to collect was chosen, and why. `about` and `whyAbout`: the study as it was when each of the two was written. */
export interface DesignDecision {
  design: string;
  why: string;
  about: string;
  whyAbout: string;
}

const withoutDecision = (study: Study): Study => ({ ...study, decision: undefined });
/** The same text for the same study. The store of the app gives the parts of a study back in another order. */
const textOf = (study: Study) =>
  JSON.stringify({ ...withoutDecision(study), seed: undefined }, (key, value) =>
    key === "whole" ? [...value].sort()
    : typeof value === "object" && value !== null && !Array.isArray(value) ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)))
    : value,
  );
/** Whether a rehearsal of `a` says the same about `b`. The decision about it is no part of it. */
export const isSameStudy = (a: Study, b: Study) => a === b || (a.seed === b.seed && textOf(a) === textOf(b));

export const decide = (study: Study, patch: Partial<Pick<DesignDecision, "design" | "why">>): Study => {
  const { design, why, about, whyAbout } = study.decision ?? { design: "", why: "", about: "", whyAbout: "" };
  const now = textOf(study);
  return { ...study, decision: { design: patch.design ?? design, why: patch.why ?? why, about: patch.design === undefined ? about : now, whyAbout: patch.why === undefined ? whyAbout : now } };
};

/** The place of the chosen design; null when none is chosen, or when the study is another one since. */
export function chosenIn(study: Study): number | null {
  const at = study.designs?.findIndex((d) => d.id === study.decision?.design) ?? -1;
  return at >= 0 && study.decision?.about === textOf(study) ? at : null;
}
export const isDecisionOld = (study: Study) => !!study.decision?.design && chosenIn(study) === null;
/** The reason was written for another study, such as an agreement on twenty classes that are ten by now. */
export const isReasonOld = (study: Study) => !!study.decision?.why.trim() && study.decision.whyAbout !== textOf(study);
export const hasDecision = (study: Study) => !!(study.decision?.design || study.decision?.why.trim());

/** What the numbers rest on and nobody has shown yet. */
export function toFindOut(study: Study, tested: Tested[], result: PlanResult, locale: Locale): string[] {
  const t = decisionPaperText[locale];
  const designs = study.designs ?? [];
  const { paragraphs } = rehearsalReport(withoutDecision(study), tested, result, locale);
  const w = planningText[locale].rehearsal.designs;
  const alike = [...new Set(designs.filter((d) => d.inPlaces).map((d) => formatNumber("alpha", readNumber(d.alike))))];
  const isNothing = paragraphs.includes(w.onlyNothing);
  return [
    ...(isNothing ? [t.notJudged] : paragraphs.includes(w.same) ? [t.noChoice] : []),
    ...(isNothing ? [] : [t.size]),
    ...(alike.length > 0 ? [t.alike(alike.join(locale === "ar" ? "، " : ", "))] : []),
    ...(alike.length === 1 ? [t.oneAlike] : []),
    designs.some((d) => readNumber(d.leave)) ? t.someLeave : t.nobodyLeaves,
    ...(study.axes.some(isScale) ? [t.alpha] : []),
    t.cost,
    ...(designs.some((d) => d.inPlaces) ? [t.agree] : []),
  ];
}

/** The paper as plain text. Its second line and the titles above the chances say that the answers are invented. */
export function decisionPaper(study: Study, tested: Tested[], result: PlanResult, locale: Locale): string {
  const t = decisionPaperText[locale];
  const comma = locale === "ar" ? "، " : ", ";
  const semicolon = locale === "ar" ? "؛ " : "; ";
  const report = rehearsalReport(withoutDecision(study), tested, result, locale);
  const [found, differs] = [report.tables[0], report.tables[report.tables.length - 1]];
  const names = differs.headers.slice(1);
  // A design can set one alpha for all scales. Then those of the first step count for nothing in it.
  const designsTakeTheirs = study.designs?.some((d) => !d.alpha.trim());
  const scales = designsTakeTheirs ? study.axes.filter(isScale) : [];
  const chosen = chosenIn(study);
  // One line, so that no words of it stand like a line of the paper.
  const why = study.decision?.why.trim().replace(/\s+/g, " ");
  const part = (title: string, lines: string[]) => ["", title, ...lines.map((l) => `- ${l}`)];
  return [
    t.heading,
    t.notice,
    ...part(t.designs, names.map((name, d) => `${name}: ${differs.rows.filter((r) => r[d + 1]).map((r) => `${r[0].replace(/[,،]? *%$/, "")}: ${r[d + 1]}`).join(semicolon)}.`)),
    ...(scales.length > 0 ? [t.assumed(scales.map((a) => `${a.name.trim()} ${formatNumber("alpha", readNumber(a.alpha))}`).join(comma))] : []),
    ...part(t.supposed, found.rows.map(([what, size, ...shares]) => `${what} (${size}): ${shares.map((s, d) => `${names[d]} ${s}`).join(comma)}.`)),
    ...part(t.shows, report.paragraphs),
    ...part(t.first, toFindOut(study, tested, result, locale)),
    "",
    `${t.decision}: ${chosen === null ? t.open : names[chosen]}`,
    `${t.why}: ${why ? (isReasonOld(study) ? `${t.oldReason} ${why}` : why) : t.noReason}`,
    "",
    planningText[locale].rehearsal.result.rounding,
    ...(study.seed === undefined ? [] : [t.start(study.seed)]),
  ].join("\n");
}
