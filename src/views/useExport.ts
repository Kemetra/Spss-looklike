import { BookOpen, FileText, Globe, type LucideIcon, Printer, Sheet, Users } from "lucide-react";
import type { Act } from "../components/ActionMenu";
import { useBeside } from "../components/OldNumbers";
import { useI18n } from "../i18n";
import { explainOutputError, outputsText } from "../i18n/outputs";
import { thesesText } from "../i18n/theses";
import { useLook } from "../look";
import { besideLine } from "./chapterPlan";
import { cleanFileName, figuresBefore, hasPeople, reportsOf, tablesBefore, titleOf } from "./outputExport";
import type { OutputItem } from "./outputs";
import { withPlanLine } from "./publication";
import { FILE_KINDS, countPages, lookFor, saveReports, type FileKind } from "./saveReports";
import { useThesisFiles } from "./thesisFiles";
import { itemsIn, sayIn } from "./thesisWords";
import type { useTheses } from "./useTheses";

const ICONS: Record<FileKind, LucideIcon> = { docx: FileText, xlsx: Sheet, pdf: Printer, html: Globe };

/** The kinds that are handed in most, where there is room for short names only. */
export const shortKinds = (acts: Act[]) => acts.filter((a) => a.id === "docx" || a.id === "xlsx" || a.id === "pdf");

/** Saving results in a file to hand in, for the File menu and the page of the results. What came of it is said in one place, above every page. */
export function useExport(items: OutputItem[], theses: ReturnType<typeof useTheses>) {
  const { locale } = useI18n();
  const t = outputsText[locale];
  const look = useLook();
  const files = useThesisFiles();
  const beside = useBeside(items);
  const { exporting, setExporting, setNotice, name: thesis } = theses;

  const reports = (which: OutputItem[], l: "ar" | "en", ext: FileKind, people: boolean, main: boolean) => {
    const made = reportsOf(itemsIn(which, files.words, l), l, lookFor(ext, look), tablesBefore(items, which[0].id, l), ext === "html", people, main);
    return made.map((r, i) => withPlanLine(r, besideLine(which[i], { ...beside, called: sayIn(files.words, l) }, l, items)));
  };

  const exportTo = async (which: OutputItem[], name: (locale: "ar" | "en") => string, ext: FileKind, people: boolean, main: boolean) => {
    setNotice(null);
    setExporting(true);
    try {
      const written = await files.save({
        title: t.exportTitle,
        name: (l) => cleanFileName(name(l)) || outputsText[l].defaultName,
        ext,
        write: (dest, l, say) => saveReports(dest, reports(which, l, ext, people, main), lookFor(ext, look), figuresBefore(items, which[0].id, l), say),
      });
      if (written) setNotice({ lines: [], files: written });
    } catch (e) {
      setNotice({ lines: [() => explainOutputError(e, locale)], wrong: true });
    } finally {
      setExporting(false);
    }
  };

  /** Says how long the file will be, before anything is saved. */
  const count = async () => {
    setNotice(null);
    setExporting(true);
    try {
      const l = files.shown;
      const of = (main: boolean) => countPages(reports(items, l, "pdf", false, main), look, files.terms[l]);
      const [all, main] = [await of(false), await of(true)];
      setNotice({ lines: [() => t.pages(all, main)], stays: true });
    } catch (e) {
      setNotice({ lines: [() => explainOutputError(e, locale)], wrong: true });
    } finally {
      setExporting(false);
    }
  };

  /** Each kind of file as an entry of a menu. The answers of each person go in a page of their own choice, never unasked. */
  const acts = (which: OutputItem[], name: (locale: "ar" | "en") => string, main = false): Act[] => {
    const act = (ext: FileKind, people: boolean): Act => ({
      id: people ? `${ext}-people` : main ? `${ext}-main` : ext,
      label: people ? t.people : FILE_KINDS[ext],
      hint: people ? t.peopleHint : t.exportHints[ext],
      icon: people ? Users : ICONS[ext],
      off: which.length === 0 ? thesesText[locale].noResults : exporting && t.exportWait,
      run: () => exportTo(which, name, ext, people, main),
    });
    // What is handed in as pages. A page for a browser has a menu that finds everything.
    if (main) return (["docx", "xlsx", "pdf"] as const).map((ext) => act(ext, false));
    return [...(Object.keys(FILE_KINDS) as FileKind[]).map((ext) => act(ext, false)), ...(hasPeople(which) ? [act("html", true)] : [])];
  };

  return {
    /** The whole list, with the name of the thesis. */
    all: () => acts(items, (l) => thesis ?? outputsText[l].defaultName),
    /** The whole list with the tables that a results chapter keeps in its text, and how long both are. */
    main: () => acts(items, (l) => thesis ?? outputsText[l].defaultName, true),
    pages: (): Act => ({ id: "pages", label: t.countPages, hint: t.countPagesHint, icon: BookOpen, off: items.length === 0 ? thesesText[locale].noResults : exporting && t.exportWait, run: () => void count() }),
    one: (item: OutputItem) => acts([item], (l) => titleOf(itemsIn([item], files.words, l)[0], l)),
  };
}
