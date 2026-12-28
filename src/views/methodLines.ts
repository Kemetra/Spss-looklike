import { commandText } from "../i18n/commands";
import type { ScriptResult } from "../types/scripts";
import { resultStanding, type CaseStanding, type UsedScreen, type Versions } from "./ownMethod";

type Locale = "ar" | "en";
export interface MethodLine {
  text: string;
  /** bad: the test case failed. warn: nothing shows that the numbers are right. */
  tone?: "bad" | "warn";
}
const code = (text: string) => `\u2066${text}\u2069`;
const words = (text: string) => `\u2068${text.trim()}\u2069`;
/** Seven digits are enough to compare with a printed number. */
export const shortNumber = (value: string) => (Number.isFinite(Number(value)) ? String(Number(Number(value).toPrecision(7))) : value);

/** What a test case says, in words. `of`: a result that was calculated, or the screen on this computer. */
export function caseLines(standing: CaseStanding, command: string, of: "screen" | "result", locale: Locale): MethodLine[] {
  const t = commandText[locale].own;
  const { state, numbers, unread, hasNumbers, error, settings, versions } = standing;
  if (state === "none" || state === "waits") return [{ text: t[state], tone: "warn" }];
  const library = command.split("::")[0];
  // A library that comes with R has the number of R.
  const called = (v: Versions) => code(v.library === v.r ? `R ${v.r}` : `${library} ${v.library || t.noLibrary}, R ${v.r}`);
  const list = (all: string[]) => all.join(locale === "ar" ? "، " : ", ");
  const wrong = numbers.filter((n) => !n.fits).length;
  const verdict = (): MethodLine => {
    if (error !== null) return { text: t.stopped, tone: "bad" };
    if (state === "differs") return { text: t.disagrees(wrong, numbers.length), tone: "bad" };
    if (state === "agrees") return { text: `${t.agrees(numbers.length)} ${t.scope}` };
    return { text: unread.length > 0 ? t.unclear : hasNumbers ? t.nothingToCompare : t.noNumbers, tone: "warn" };
  };
  return [
    verdict(),
    ...(error ? [{ text: code(error) }] : []),
    ...numbers.map((n) => ({ text: t.number(code(n.place), code(n.says), n.got === null ? null : code(shortNumber(n.got))), ...(!n.fits && { tone: "bad" as const }) })),
    ...(unread.length > 0 ? [{ text: t.unread(list(unread.map(words))), tone: "warn" as const }] : []),
    ...(settings.length > 0 ? [{ text: t.otherChoices(list(settings.map((name) => (name === "" ? t.form : code(name))))), tone: "warn" as const }] : []),
    ...(versions ? [{ text: (of === "screen" ? t.versionsHere : t.versionsThen)(called(versions.was), called(versions.now)), tone: "warn" as const }] : []),
  ];
}

/** What stands with a result of a command that the researcher added, on the page and in every file. */
export function methodLines(used: UsedScreen, result: Pick<ScriptResult, "rVersion" | "libraries">, locale: Locale): MethodLine[] {
  const t = commandText[locale].own;
  const { does, reference, limits } = used.own;
  return [
    { text: t.by(words(used.title), code(used.command)) },
    ...(does.trim() ? [{ text: t.line.does(words(does)) }] : []),
    reference.trim() ? { text: t.line.reference(words(reference)) } : { text: t.noReference, tone: "warn" as const },
    limits.trim() ? { text: t.line.limits(words(limits)) } : { text: t.noLimits },
    ...caseLines(resultStanding(used, result), used.command, "result", locale),
  ];
}
