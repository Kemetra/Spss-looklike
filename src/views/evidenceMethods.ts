import { evidencePackText } from "../i18n/evidencePack";
import { methodName } from "../i18n/plannedMethods";
import type { AnalysisItem } from "./outputs";
import { isTest } from "./planRecord";
import { besideWritten, compareMethods, keysOfResult, plannedInstead, type MethodId, type Named } from "./plannedMethods";

type Locale = "ar" | "en";
type FolderOf = (item: AnalysisItem) => string;

/** A method that the written research plan names, and what came of it. */
export interface PackedMethod {
  id: MethodId;
  name: string;
  state: "there" | "other" | "missing";
  /** What the reader is told of it. */
  came: string;
  /** The results that are this method, or that answer its question in another way. */
  results: string[];
  /** Beside those: tests of the same kind of question by a method that the plan does not name. */
  others: string[];
  /** The researcher said that it is not needed. */
  notNeeded: boolean;
}
/** The methods of the written research plan beside the results. The words of the plan are the researcher's own, so they are not here. */
export interface PackedMethods {
  list: PackedMethod[];
  /** Tests by a method that the plan does not name, nor another one for the same question. */
  unnamed: string[];
  /** Tests by a method whose name the app does not look for in a plan. */
  unread: string[];
}

/** A model without a route over a third concept is no mediation analysis, whatever the program was. */
const hasRoute = ({ result: { structure } }: AnalysisItem) => structure?.paths.some((a) => structure.paths.some((b) => a[1] === b[0])) ?? false;
const isModel = ({ result }: AnalysisItem) => result.analysis === "pls" || result.analysis === "sem";
/** The names that this result can be held against. */
const fitting = (named: Named[], item: AnalysisItem) => (isModel(item) && !hasRoute(item) ? named.filter((n) => n.id !== "mediation") : named);

export function packedMethods(named: Named[], analyses: AnalysisItem[], folderOf: FolderOf, locale: Locale): PackedMethods {
  const t = evidencePackText[locale].page.methodState;
  const keys = new Map(analyses.map((item) => [item, new Set(keysOfResult(item.result))]));
  const tests = analyses.filter(({ result }) => isTest(result));
  const those = (state: ReturnType<typeof besideWritten>) => tests.filter((item) => besideWritten(fitting(named, item), item.result) === state);
  const instead = those("instead");
  const list = named.map((one): PackedMethod => {
    const states = analyses.map((item) => ({ item, state: fitting([one], item).length > 0 ? compareMethods([one], keys.get(item)!)[0].state : "missing" }));
    const state = (["there", "other"] as const).find((s) => states.some((x) => x.state === s)) ?? "missing";
    const are = (s: PackedMethod["state"]) => states.filter((x) => x.state === s).map((x) => x.item);
    return {
      id: one.id,
      name: methodName(one.id, locale),
      state,
      came: one.id === "correction" && state === "other" ? t.corrected : t[state],
      results: state === "missing" ? [] : are(state).map(folderOf),
      others: state === "there" ? are("other").filter((item) => instead.includes(item)).map(folderOf) : [],
      notNeeded: one.off,
    };
  });
  return { list, unnamed: named.length > 0 ? those("unnamed").map(folderOf) : [], unread: named.length > 0 ? those("unread").map(folderOf) : [] };
}

/** The methods that the plan names for the question of this result, where it is another one. */
export const insteadOf = (named: Named[], item: AnalysisItem, locale: Locale): string[] => plannedInstead(fitting(named, item), item.result).map((id) => methodName(id, locale));
