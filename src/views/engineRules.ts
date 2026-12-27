import type { DataAnalysisResult } from "../types/dataAnalysis";

/**
 * True when the numbers were calculated by the present rules. A saved result keeps the numbers of its own day,
 * so words that name a rule which changed since then are only for results with the new number.
 */
export const byNewRules = (result: Pick<DataAnalysisResult, "engine">) => (result.engine ?? 1) >= 2;

/** Whether means on scales of four, six and seven answers got words. Earlier tables have none. */
export const byScaleRules = (result: Pick<DataAnalysisResult, "engine">) => (result.engine ?? 1) >= 8;
