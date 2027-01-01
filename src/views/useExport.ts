import { useEffect, useRef } from "react";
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
import { joined, type Notice, type useTheses } from "./useTheses";

const ICONS: Record<FileKind, LucideIcon> = { docx: FileText, xlsx: Sheet, pdf: Printer, html: Globe };

/** The kinds that are handed in most, where there is room for short names only. */
export const shortKinds = (acts: Act[]) => acts.filter((a) => a.id === "docx" || a.id === "xlsx" || a.id === "pdf");

/** What was last said of the pages. It is about the results and the look of that time, and goes when they change. */
let counted: Notice | null = null;

/** Saving results in a file to hand in, for the File menu and the page of the results. What came of it is said in one place, above every page. */
export function useExport(items: OutputItem[], theses: ReturnType<typeof useTheses>) {
  const { locale } = useI18n();
  const t = outputsText[locale];
  const look = useLook();
  const files = useThesisFiles();
  const beside = useBeside(items);
  const { exporting, setExporting, setNotice, name: thesis } = theses;

  const reports = (which: OutputItem[], l: "ar" | "en", ext: FileKind, people: boolean, main: boolean) => {
    const made = reportsOf(itemsIn(which, files.words, l, items), l, lookFor(ext, look), tablesBefore(items, which[0].id, l), ext === "html", people, main);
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
      if (written) setNotice({ lines: [], files: written, ofSave: true });
    } catch (e) {
      setNotice({ lines: [() => explainOutputError(e, locale)], wrong: true, ofSave: true });
    } finally {
      setExporting(false);
    }
  };

  // The menu of files is on every page, so a count goes on when the page of the results is left, and goes away when a result is added elsewhere.
  const of = files.locales.join();
  const about = useRef({ items, look, of });
  useEffect(() => {
    const was = about.current;
    about.current = { items, look, of };
    if (!counted || (was.items === items && was.look === look && was.of === of)) return;
    const old = counted;
    counted = null;
    setNotice((now) => (now === old ? null : now));
  }, [items, look, of, setNotice]);

  /** Says how long the file will be, before anything is saved. */
  const count = async () => {
    const say = (lines: Notice["lines"]) => {
      const late: Notice = (counted = { lines, stays: true });
      // Another file that could not be saved meanwhile is still said.
      setNotice((now) => joined(now, late));
      return late;
    };
    setNotice(null);
    const waiting = say([(_, l) => outputsText[l].counting]);
    setExporting(true);
    try {
      const both = files.locales.length > 1;
      const lines: Notice["lines"] = [];
      for (const file of files.locales) {
        const pages = (main: boolean) => countPages(reports(items, file, "pdf", false, main), look, files.terms[file]);
        const [all, main] = [await pages(false), await pages(true)];
        lines.push((_, l) => outputsText[l].pages(all, main, both ? file : null));
      }
      // Something changed meanwhile, so the numbers are of results that are gone.
      if (counted === waiting) say([...lines, (_, l) => outputsText[l].pagesWord]);
    } catch (e) {
      counted = null;
      setNotice({ lines: [(_, l) => explainOutputError(e, l)], wrong: true });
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
    one: (item: OutputItem) => acts([item], (l) => titleOf(itemsIn([item], files.words, l, items)[0], l)),
  };
}
