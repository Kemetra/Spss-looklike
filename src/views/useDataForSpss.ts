import { api } from "../api/client";
import { placeToSave } from "../oneSave";
import { fileNameOf } from "../components/SavedFiles";
import { useI18n } from "../i18n";
import { dataAnalysisText, explainError } from "../i18n/dataAnalysis";
import { quoted, shortList } from "../i18n/mends";
import type { SpssSaved } from "../types/dataAnalysis";
import type { useDataAnalysis } from "./useDataAnalysis";
import type { useTheses } from "./useTheses";
import { isolated } from "../i18n/direction";

const LEFT = ["questions", "answers", "texts", "missing", "left", "sets"] as const satisfies (keyof SpssSaved)[];

/** Saving the open data as a file for SPSS, with the columns that were prepared. The person's own file stays as it is. */
export function useDataForSpss({ data, setBusy }: ReturnType<typeof useDataAnalysis>, { setNotice }: ReturnType<typeof useTheses>) {
  const { locale } = useI18n();
  const t = dataAnalysisText[locale];
  return async () => {
    if (!data) return;
    const dest = await placeToSave(t.saveSpss, `${data.fileName.replace(/\.[^.]+$/, "")}.sav`, "sav", "SPSS");
    if (!dest) return;
    setBusy("save");
    setNotice(null);
    try {
      const { weightedBy, weightLeft, ...left } = await api.saveDataset(data.token, dest);
      const cut = LEFT.filter((what) => left[what].length > 0).map((what) => t.spssLeft[what](shortList(left[what].map((name) => quoted(name, locale)), locale)));
      const weight = [...(weightedBy === null ? [] : [t.spssWeight(isolated(weightedBy, locale))]), ...(weightLeft === null ? [] : [t.spssWeightLeft(isolated(weightLeft, locale))])];
      const said = [t.savedSpss(isolated(fileNameOf(dest), locale)), ...cut, ...weight];
      setNotice({ lines: said.map((line) => () => line), files: [dest], ofSave: true, ...(said.length > 1 && { warn: true }) });
    } catch (e) {
      setNotice({ lines: [() => explainError(e, locale)], wrong: true, ofSave: true });
    } finally {
      setBusy(null);
    }
  };
}
