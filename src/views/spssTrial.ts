import trialJson from "../../src-tauri/resources/checks/trial.json";
import { spssFilesText } from "../i18n/spssFiles";
import type { AnalysisReport } from "../types/dataAnalysis";
import type { TrialFile, TrialResult, TrialValue, TrialVerdict } from "../types/spssFiles";

type Locale = "ar" | "en";

export interface TrialQuestion {
  id: string;
  title: Record<Locale, string>;
  values: { label: Record<Locale, string> }[];
}
/** The same file that makes the commands for SPSS. */
export const TRIAL = trialJson as unknown as TrialQuestion[];
export const TRIAL_NUMBERS = TRIAL.reduce((n, q) => n + q.values.length, 0);

export const count = (values: TrialValue[], verdict: TrialVerdict) => values.filter((v) => v.verdict === verdict).length;

const shown = (x: number, digits: number) => String(Number(x.toPrecision(digits)));

/** Both numbers with six digits, and with more when they would look the same but are not. */
export function sideBySide({ ours, spss, verdict }: TrialValue, locale: Locale): [string, string] {
  const t = spssFilesText[locale].trial;
  const digits = [6, 9, 12].find((d) => ours === null || spss === null || verdict === "agrees" || shown(ours, d) !== shown(spss, d)) ?? 15;
  const theirs = spss === null ? t.none : shown(spss, digits);
  return [ours === null ? t.none : shown(ours, digits), verdict === "unclear" && spss !== null ? t.nearest(theirs) : theirs];
}

/** "SPSS 20.0"; empty when the file does not say. */
export const versionName = (file: TrialFile) => file.spssVersion && `SPSS ${file.spssVersion}`;

export function trialSummary(file: TrialFile, results: Record<string, TrialResult>, locale: Locale): string {
  const t = spssFilesText[locale].trial;
  const all = Object.values(results).flatMap((r) => r.values);
  const [agrees, differs, unclear] = (["agrees", "differs", "unclear"] as const).map((v) => count(all, v));
  return agrees === all.length ? t.allAgree(agrees, versionName(file)) : t.counts(agrees, differs, unclear, versionName(file));
}

export function trialReport(file: TrialFile, results: Record<string, TrialResult>, when: string, locale: Locale): AnalysisReport {
  const t = spssFilesText[locale].trial;
  const all = Object.values(results);
  const values = all.flatMap((r) => r.values);
  const missing = TRIAL.filter((q) => file.unanswered.includes(q.id)).map((q) => q.title[locale]);
  return {
    locale,
    title: t.reportTitle,
    paragraphs: [
      trialSummary(file, results, locale),
      ...(count(values, "differs") > 0 ? [t.differsMeaning] : []),
      ...(count(values, "unclear") > 0 ? [t.unclearMeaning] : []),
      ...(missing.length > 0 ? [`${t.unanswered(missing.length)} ${missing.join(locale === "ar" ? "، " : ", ")}.`] : []),
    ],
    tables: TRIAL.flatMap((q) => {
      const result = results[q.id];
      if (!result) return [];
      return [
        {
          title: q.title[locale],
          headers: [t.headers.what, t.headers.ours, t.headers.spss, t.headers.verdict],
          rows: q.values.map((v, i) => [v.label[locale], ...sideBySide(result.values[i], locale), t.verdicts[result.values[i].verdict]]),
        },
      ];
    }),
    footnotes: [t.precision, ...(all[0] ? [t.about(file.fileName, all[0].rVersion, all[0].appVersion, when)] : [])],
  };
}
