import { api, pickSaveFileDialog } from "../api/client";
import { fileNameOf } from "../components/SavedFiles";
import { useI18n } from "../i18n";
import { dataAnalysisText, explainError } from "../i18n/dataAnalysis";
import type { useDataAnalysis } from "./useDataAnalysis";
import type { useTheses } from "./useTheses";
import { isolated } from "../i18n/direction";

/** Saving the open data as a file for SPSS, with the columns that were prepared. The person's own file stays as it is. */
export function useDataForSpss({ data, setBusy }: ReturnType<typeof useDataAnalysis>, { setNotice }: ReturnType<typeof useTheses>) {
  const { locale } = useI18n();
  const t = dataAnalysisText[locale];
  return async () => {
    if (!data) return;
    const dest = await pickSaveFileDialog(t.saveSpss, `${data.fileName.replace(/\.[^.]+$/, "")}.sav`, "sav", "SPSS");
    if (!dest) return;
    setBusy("save");
    setNotice(null);
    try {
      await api.saveDataset(data.token, dest);
      setNotice({ lines: [() => t.savedSpss(isolated(fileNameOf(dest), locale))], files: [dest] });
    } catch (e) {
      setNotice({ lines: [() => explainError(e, locale)], wrong: true });
    } finally {
      setBusy(null);
    }
  };
}
