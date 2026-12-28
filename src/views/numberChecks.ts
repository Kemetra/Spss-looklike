import checksJson from "../../src-tauri/resources/checks/checks.json";
import { numberChecksText } from "../i18n/numberChecks";
import type { AnalysisReport, NumberCheckResult } from "../types/dataAnalysis";

type Locale = "ar" | "en";
export type CheckSource = "nist" | "spss" | "amos" | "stata" | "python";

export interface NumberCheck {
  id: string;
  source: CheckSource;
  title: Record<Locale, string>;
  url?: string;
  values: { label: Record<Locale, string>; expected: string }[];
}

/** The same file that the Rust tests and the check on this computer read. */
export const CHECKS = checksJson as unknown as NumberCheck[];
export const SOURCES: CheckSource[] = ["nist", "spss", "amos", "stata", "python"];

/** Shows a calculated number with as many digits as the known answer has, so a reader can compare them. */
export function showLike(expected: string, got: number): string {
  const digits = expected.replace(/^-?0*\.?0*/, "").replace(".", "").length;
  const decimals = expected.split(".")[1]?.length ?? 0;
  const [plain, exact] = [got.toFixed(decimals), Number(got.toPrecision(Math.min(Math.max(digits, 1), 17)))];
  // Certified values carry 15 digits; more decimals than that would be noise.
  return digits >= 15 ? exact.toFixed(decimals) : plain;
}

export function checksReport(results: Record<string, NumberCheckResult>, summary: string, locale: Locale): AnalysisReport {
  const t = numberChecksText[locale];
  return {
    locale,
    title: t.title,
    paragraphs: [t.subtitle, summary, ...SOURCES.map((s) => `${t.groups[s].title}: ${t.groups[s].text}`)],
    tables: CHECKS.map((check) => ({
      title: `${t.groups[check.source].title}: ${check.title[locale]}`,
      headers: [t.headers.what, t.headers.expected, t.headers.got, t.headers.verdict],
      rows: check.values.map((v, i) => {
        const value = results[check.id]?.values[i];
        return [
          v.label[locale],
          v.expected,
          value?.got == null ? t.noValue : showLike(v.expected, value.got),
          value?.ok ? t.agrees : t.differs,
        ];
      }),
    })),
    footnotes: [
      ...[...new Set(CHECKS.flatMap((c) => (c.url ? [c.url] : [])))].map((url) => `${t.source}: ${url}`),
      `${t.limitsTitle}:`,
      ...t.limits,
    ],
  };
}
