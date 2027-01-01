import "../styles/words.css";
import React, { createContext, useContext, useMemo, useState } from "react";
import { Languages } from "lucide-react";
import { api, pickSaveFileDialog } from "../api/client";
import { keepPlace } from "../keepPlace";
import { newSave, useOneSave } from "../oneSave";
import { InLanguage, useI18n } from "../i18n";
import { useLook } from "../look";
import { wordsText } from "../i18n/words";
import type { AnalysisReport, DataAnalysisResult, DatasetSummary } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import { cleanFileName } from "./outputExport";
import type { OutputItem } from "./outputs";
import { AS_IS, FILE_LANGUAGES, NO_WORDS, fileLocales, itemsIn, missingIn, namesIn, sayIn, termsFor, translated, type FoundName, type Locale, type Say, type ThesisWords } from "./thesisWords";
import type { useOutputs } from "./useOutputs";

interface ThesisNames {
  words: ThesisWords;
  setWords: (words: ThesisWords) => void;
  found: FoundName[];
  /** The supervisor's words in each language. */
  terms: Record<Locale, Say>;
  openPage: () => void;
}
const ThesisNamesContext = createContext<ThesisNames>({ words: NO_WORDS, setWords: () => {}, found: [], terms: { ar: AS_IS, en: AS_IS }, openPage: () => {} });
export const useThesisNames = () => useContext(ThesisNamesContext);

/** Gives every page the names and words of the open thesis. */
export const ThesisNamesProvider: React.FC<{ outputs: ReturnType<typeof useOutputs>; data: DatasetSummary | null; onOpenPage: () => void; children: React.ReactNode }> = ({ outputs, data, onOpenPage, children }) => {
  const { items, chapter, papers, prior, viva, comments, words, setWords } = outputs;
  const found = useMemo(() => namesIn({ items, chapter, papers, prior, viva, comments, data }), [items, chapter, papers, prior, viva, comments, data]);
  const terms = useMemo(() => {
    const own = words.terms.length > 0 ? [...found.map((f) => f.name), ...words.names.flatMap((n) => [n.ar, n.en])] : [];
    return { ar: termsFor(words, "ar", own), en: termsFor(words, "en", own) };
  }, [words, found]);
  return <ThesisNamesContext.Provider value={{ words, setWords, found, terms, openPage: onOpenPage }}>{children}</ThesisNamesContext.Provider>;
};

/** The supervisor's words, for a part that is drawn outside the pages of the app. */
export const WithTerms: React.FC<{ locale: Locale; terms: Say; children: React.ReactNode }> = ({ locale, terms, children }) => {
  const names = useThesisNames();
  return <ThesisNamesContext.Provider value={{ ...names, terms: { ...names.terms, [locale]: terms } }}>{children}</ThesisNamesContext.Provider>;
};

export function useTerms(locale: Locale): Say {
  return useThesisNames().terms[locale];
}

/** The entries with the person's names in the language of the screen. For reading only: the saved ones stay as they are. */
export function useItemsShown(items: OutputItem[]): OutputItem[] {
  const { locale } = useI18n();
  const { words } = useThesisNames();
  return useMemo(() => itemsIn(items, words, locale), [items, words, locale]);
}

/** One result as the screen shows it, with the person's names in its language. */
export function useReport(result: DataAnalysisResult | null | undefined): AnalysisReport | null {
  const { locale } = useI18n();
  const { words } = useThesisNames();
  const look = useLook();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- The numbers in it are written as the look says.
  return useMemo(() => (result ? buildReport(translated(result, sayIn(words, locale)), locale) : null), [result, words, locale, look]);
}

const ENDINGS: Record<Locale, string> = { ar: "عربي", en: "English" };

/** What is written, and where. */
interface ThesisFile {
  title: string;
  name: (locale: Locale) => string;
  ext: string;
  kind?: string;
  write: (dest: string, locale: Locale, terms: Say) => Promise<void>;
}
/** What came of the last save. */
export type Saved = { files: string[] } | { error: unknown } | null;

/** Saving a file of the thesis in the language that was chosen for its files, which can be both. */
export function useThesisFiles() {
  const { locale } = useI18n();
  const { words, terms } = useThesisNames();
  const locales = useMemo(() => fileLocales(words.language, locale).sort((a, b) => Number(b === locale) - Number(a === locale)), [words.language, locale]);
  /** Asks for one place and gives the names of the files that were written; null when the person changed their mind. */
  const save = async (file: ThesisFile): Promise<string[] | null> => {
    const [first, second] = locales;
    const dest = await pickSaveFileDialog(file.title, `${cleanFileName(file.name(first)) || "thesis"}.${file.ext}`, file.ext, file.kind);
    if (!dest) return null;
    newSave();
    await file.write(dest, first, terms[first]);
    if (!second) return [dest];
    // The save window asked about the first name only.
    const other = await api.freePath(dest, ENDINGS[second]);
    await file.write(other, second, terms[second]);
    return [dest, other];
  };
  return { words, terms, locales, /** The language that a preview shows. */ shown: locales[0], save };
}

/** The save of a page: one at a time, and what came of the last one. */
export function useThesisSave() {
  const files = useThesisFiles();
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<Saved>(null);
  useOneSave(() => setSaved(null));
  const save = async (file: ThesisFile) => {
    const back = keepPlace();
    setSaving(true);
    try {
      const written = await files.save(file);
      if (written) setSaved({ files: written });
    } catch (error) {
      setSaved({ error });
    } finally {
      setSaving(false);
      back();
    }
  };
  /** The page changed, so the file is no longer what the page says. */
  return { files, save, saving, saved, forget: () => setSaved(null) };
}

/** A file as it will be written, in its own language and direction. */
export const FilePreview: React.FC<{ locale: Locale; children: React.ReactNode }> = ({ locale, children }) => {
  const { locale: screen } = useI18n();
  if (locale === screen) return <>{children}</>;
  return (
    <InLanguage locale={locale}>
      <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="file-preview">
        {children}
      </div>
    </InLanguage>
  );
};

/** The language of the files, and how many names have no translation for it. */
export const FileLanguagePicker: React.FC<{ /** On the page of the names there is nothing to open. */ here?: boolean }> = ({ here = false }) => {
  const { locale } = useI18n();
  const t = wordsText[locale];
  const { words, setWords, found, openPage } = useThesisNames();
  const missing = fileLocales(words.language, locale).flatMap((l) => {
    const n = missingIn(found, words, l).length;
    return n > 0 ? [t.missing[l](n)] : [];
  });
  // As long as the files follow the screen, untranslated names are how the person works.
  const says = words.language !== "screen" && missing.length > 0;
  return (
    <div className="file-language">
      <label>
        <Languages size={15} aria-hidden="true" />
        <span>{t.language}</span>
        <select className="select" value={words.language} onChange={(e) => setWords({ ...words, language: FILE_LANGUAGES.find((l) => l === e.target.value) ?? "screen" })}>
          {FILE_LANGUAGES.map((l) => (
            <option key={l} value={l}>
              {t.languages[l]}
            </option>
          ))}
        </select>
      </label>
      {says && !here && (
        <span className="sheet-meta" role="status">
          {missing.join(locale === "ar" ? "، " : ", ")}. {t.missingHint}{" "}
          <button type="button" className="link" onClick={openPage}>
            {t.translate}
          </button>
        </span>
      )}
    </div>
  );
};
