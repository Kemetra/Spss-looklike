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

export function packedMethods(named: Named[], analyses: AnalysisItem[], folderOf: FolderOf, locale: Locale): PackedMethods {
  const t = evidencePackText[locale].page.methodState;
  const keys = new Map(analyses.map((item) => [item, new Set(keysOfResult(item.result))]));
  const all = new Set([...keys.values()].flatMap((own) => [...own]));
  const list = compareMethods(named, all).map((m): PackedMethod => {
    const one = named.filter((n) => n.id === m.id);
    const results = analyses.filter((item) => m.state !== "missing" && compareMethods(one, keys.get(item)!)[0].state === m.state).map(folderOf);
    return { id: m.id, name: methodName(m.id, locale), state: m.state, came: m.id === "correction" && m.state === "other" ? t.corrected : t[m.state], results, notNeeded: m.off };
  });
  const tests = analyses.filter(({ result }) => isTest(result));
  const those = (state: ReturnType<typeof besideWritten>) => tests.filter(({ result }) => besideWritten(named, result) === state).map(folderOf);
  return { list, unnamed: named.length > 0 ? those("unnamed") : [], unread: named.length > 0 ? those("unread") : [] };
}

/** The methods that the plan names for the question of this result, where it is another one. */
export const insteadOf = (named: Named[], { result }: AnalysisItem, locale: Locale): string[] => plannedInstead(named, result).map((id) => methodName(id, locale));
