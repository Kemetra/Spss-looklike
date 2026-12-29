/**
 * Repeated samples that could not be calculated.
 *
 * A 95% interval leaves out 2.5% of the samples at each end. When more than that have no solution, all of them could
 * lie beyond one end, and the samples that are left cannot say where that end is. So from there on the interval says
 * that it is unsure. In made-up data with a known truth the intervals still held it about as often as they promise
 * (docs/VERIFICATION-MATRIX.md), so they are marked and not taken away. No number changes here.
 */
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { intervalPercent } from "./chosenSettings";

type Pair = readonly [en: string, ar: string];
/** The share that an interval leaves out at one end. */
export const unsureFrom = (result: DataAnalysisResult) => (100 - intervalPercent(result)) / 200;
export const UNSURE: Pair = ["Unsure: ", "غير مؤكدة: "];

export interface LostSamples {
  asked: number;
  lost: number;
  used: number;
  unsure: boolean;
}

export function lostSamples(result: DataAnalysisResult): LostSamples | null {
  const { notes } = result;
  const count = (code: string) => Number(notes.find((n) => n.code === code)?.detail.key ?? 0);
  const [asked, lost] = [count("boot_samples"), count("boot_dropped")];
  return asked > 0 && lost > 0 ? { asked, lost, used: asked - lost, unsure: lost / asked > unsureFrom(result) } : null;
}

export const isUnsure = (result: DataAnalysisResult, column: string) => /^boot_(low|high)$/.test(column) && lostSamples(result)?.unsure === true;

/** What the reader has to know before reading such an interval. */
export function aboutLostSamples(result: DataAnalysisResult, ltr: (s: string) => string): Pair | null {
  const found = lostSamples(result);
  if (!found?.unsure) return null;
  const share = `${(100 * found.lost / found.asked).toFixed(1).replace(/\.0$/, "")}%`;
  return [
    `${found.lost} of the ${found.asked} repeated samples (${share}) could not be calculated, so the 95% intervals rest on the other ${found.used}. The samples that are lost are often the unusual ones, and nobody can know where they would have moved the ends. The intervals marked “unsure” are approximate. Give this share in the thesis.`,
    `تعذر حساب ${ltr(String(found.lost))} من ${ltr(String(found.asked))} عينة معادة (${ltr(share)})، لذلك تعتمد فترات الثقة 95% على الباقي وعدده ${ltr(String(found.used))}. والعينات التي تعذر حسابها تكون في الغالب غير معتادة، ولا يمكن معرفة إلى أين كانت ستحرك طرفي الفترة. والفترات المكتوب معها «غير مؤكدة» تقريبية. اذكر هذه النسبة في الرسالة.`,
  ];
}

export function leftOutSamples(result: DataAnalysisResult, ltr: (s: string) => string, why?: Pair): Pair | null {
  const found = lostSamples(result);
  if (!found) return null;
  return [
    `${found.lost} of these samples could not be calculated and were left out${why?.[0] ?? ""}. The intervals rest on ${found.used}.`,
    `تعذر حساب ${ltr(String(found.lost))} من هذه العينات فتم استبعادها${why?.[1] ?? ""}. وتعتمد الفترات على ${ltr(String(found.used))}.`,
  ];
}
