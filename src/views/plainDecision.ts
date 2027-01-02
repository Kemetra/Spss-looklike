import { plainDecisionText, type Symbol } from "../i18n/plainDecision";
import type { Decision, Linked } from "./chapter";
import { severalFactors } from "./findings";
import { rowsUnsaid } from "./engineRules";
import { quoted } from "../i18n/mends";

/** How a symbol stands in a statistic such as "B = 0.566, t(87) = 8.229, p < .001". */
const IN_STAT: [Symbol, RegExp][] = [["B", /\bB\s*=/], ["r", /\br(?:\(\d+\))?\s*=/], ["t", /\bt\s*\(/], ["F", /\bF\s*\(/], ["χ²", /χ²/], ["p", /\bp\s*[=<>]/]];

/**
 * What a decision means, without symbols: what the answers say of the hypothesis, in which direction, and what the person can do where nothing
 * is decided. It only says again what the chapter decided, and calculates nothing.
 */
export function plainDecision(decision: Decision, linked: Linked[], locale: "ar" | "en"): { say: string[]; symbols: Symbol[] } {
  const t = plainDecisionText[locale];
  const { kind, good, total } = decision;
  const tests = linked.flatMap((l) => l.chosen.map((f) => ({ f, result: l.item.result, several: severalFactors(l.all) })));
  const symbols = IN_STAT.filter(([, at]) => tests.some(({ f }) => at.test(f.stat))).map(([symbol]) => symbol);
  const meaning = ((): string | null => {
    switch (kind) {
      case "question":
        return null;
      case "untested":
        return decision.open ? t.choose : null;
      case "unsettled":
        return tests.some(({ result }) => rowsUnsaid(result)) ? t.rows : t.unsettled;
      case "partly":
      case "partly_rejected":
        return t[kind](good, total);
      default:
        return t[kind];
    }
  })();
  if (meaning === null) return { say: [], symbols };
  const say = [meaning];
  // The direction of a clear relationship between two numbers. A group stands beside the one that it is compared with, and its table says it better.
  const told = ["supported", "partly", "opposite", "rejected", "partly_rejected"].includes(kind) ? tests.filter(({ f, result }) => f.clear && !f.withheld && f.sign !== 0 && ["regression", "correlation"].includes(result.analysis) && !f.between && !f.key.includes("=")) : [];
  const pairs = told.flatMap(({ f, result }) => {
    const [x, y] = result.analysis === "regression" ? [f.names[0], result.outcome] : f.names;
    return x && y && x !== y ? [{ x: quoted(x, locale), y: quoted(y, locale), up: f.sign > 0 }] : [];
  });
  if (pairs.length > 0 && pairs.length <= 3) {
    say.push(...pairs.map(({ x, y, up }) => (up ? t.up(x, y) : t.down(x, y))));
    if (told.some(({ several }) => several)) say.push(t.alike);
    say.push(t.cause);
  }
  return { say, symbols };
}
