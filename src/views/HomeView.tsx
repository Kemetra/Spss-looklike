import React from "react";
import { ArrowLeft, ArrowRight, BookOpenText, ChartColumn, CircleHelp, ClipboardList, FileSpreadsheet, FlaskConical, FolderOpen, ListChecks, Table2, Waypoints } from "lucide-react";
import { api } from "../api/client";
import type { MenuId } from "../components/AppShell";
import { Mixed } from "../components/Mixed";
import { ThesisList } from "../components/ThesisList";
import { useI18n } from "../i18n";
import { dataAnalysisText } from "../i18n/dataAnalysis";
import { outputsText } from "../i18n/outputs";
import { planningText } from "../i18n/planning";
import { thesisMapText } from "../i18n/thesisMap";
import { openEntry } from "./dataShelf";
import { titleOf } from "./outputExport";
import { useItemsShown } from "./thesisFiles";
import type { useDataAnalysis } from "./useDataAnalysis";
import type { useOutputs } from "./useOutputs";
import type { usePlanning } from "./usePlanning";
import type { useTheses } from "./useTheses";
import "../styles/home.css";

/** Where the person stopped, and the steps of the work with what is ready in each. */
export const HomeView: React.FC<{
  analysis: ReturnType<typeof useDataAnalysis>;
  outputs: ReturnType<typeof useOutputs>;
  planning: ReturnType<typeof usePlanning>;
  onOpen: (id: MenuId) => void;
  onChooser: () => void;
  /** Data, a thesis or an SPSS output: one window opens all of them. */
  onOpenFile: () => void;
  /** How to get R, while it is missing. */
  rSetup?: React.ReactNode;
  theses: ReturnType<typeof useTheses>;
}> = ({ analysis, outputs, planning, onOpen, onChooser, onOpenFile, rSetup, theses }) => {
  const { locale, tx, dir } = useI18n();
  const t = dataAnalysisText[locale];
  const { data, offer, busy } = analysis;
  const Forward = dir === "rtl" ? ArrowLeft : ArrowRight;
  const last = useItemsShown(outputs.items).filter((i) => i.kind === "analysis").at(-1);
  const axes = data?.columns.filter((c) => c.origin?.type === "score").length ?? 0;
  const scales = planning.library?.length ?? 0;
  const file = data || offer ? (openEntry(outputs.shelf)?.name ?? data?.fileName ?? offer?.fileName) : undefined;

  const chooseFile = () => (api.isTauri() ? onOpenFile() : onOpen("data"));
  /** A file that cannot be found is asked for on the page of the analysis. */
  const resume = () => {
    onOpen("analyse");
    // Data on another computer are opened only where their place is shown.
    if (!data && !analysis.farPlace) analysis.restore();
  };

  const tested = outputs.chapter?.hypotheses.filter((h) => h.results.length > 0).length ?? 0;
  const steps: { id: MenuId; icon: typeof Table2; name: string; what: string; state: string }[] = [
    {
      id: "map",
      icon: Waypoints,
      name: thesisMapText[locale].nav,
      what: tx("From your research plan and your data to the results chapter, on one page", "من خطة البحث وبياناتك إلى فصل النتائج، في صفحة واحدة"),
      state: tested > 0 ? tx(`Hypotheses with results: ${tested}`, `فرضيات لها نتائج: ${tested}`) : "",
    },
    { id: "plan", icon: ClipboardList, name: planningText[locale].nav, what: tx("Scales, sample size and a rehearsal", "المقاييس وحجم العينة وبروفة الدراسة"), state: scales > 0 ? tx(`Scales saved: ${scales}`, `مقاييس محفوظة: ${scales}`) : "" },
    { id: "data", icon: Table2, name: t.nav, what: tx("Open the file, check it and make the axes", "افتح الملف وراجعه وجهّز المحاور"), state: data ? (axes > 0 ? tx(`File open, axes: ${axes}`, `الملف مفتوح، والمحاور: ${axes}`) : tx("File open", "الملف مفتوح")) : "" },
    { id: "analyse", icon: ChartColumn, name: t.navAnalyse, what: tx("Choose an analysis and read the result", "اختر التحليل واقرأ النتيجة"), state: last ? titleOf(last, locale) : "" },
    { id: "outputs", icon: ListChecks, name: outputsText[locale].nav, what: tx("All your results in one list", "كل نتائجك في قائمة واحدة"), state: outputs.items.length > 0 ? tx(`Saved: ${outputs.items.length}`, `المحفوظ: ${outputs.items.length}`) : "" },
    { id: "writing", icon: BookOpenText, name: tx("Thesis", "الرسالة"), what: tx("Write the chapter, check the numbers, prepare for the viva", "اكتب الفصل وراجع الأرقام واستعد للمناقشة"), state: outputs.chapter ? tx("Chapter started", "بدأت فصل النتائج") : tx("Not started yet", "لم تبدأ بعد") },
  ];

  return (
    <div className="stack home">
      <div>
        <h1 className="page-title">{file ? tx("Continue where you stopped", "أكمل من حيث توقفت") : tx("Start with your data file", "ابدأ بملف بياناتك")}</h1>
        <p className="page-subtitle">{file ? t.work.saved : t.subtitle}</p>
      </div>

      <section className="home-file" aria-label={file ? tx("Your file", "ملفك") : t.openFile}>
        <span className="tile"><FileSpreadsheet size={24} aria-hidden="true" /></span>
        <div>
          <strong>{file ? <Mixed>{file}</Mixed> : tx("Excel, CSV or SPSS, or a thesis that you saved", "Excel أو CSV أو SPSS، أو رسالة حفظتها من قبل")}</strong>
          <p>{file ? (last ? tx(`Last result: ${titleOf(last, locale)}`, `آخر نتيجة: ${titleOf(last, locale)}`) : t.subtitle) : t.sample.hint}</p>
        </div>
        <div className="row-wrap">
          {file && (
            <button type="button" className="btn btn-primary" onClick={resume} disabled={busy !== null}>
              {tx("Continue the analysis", "أكمل التحليل")}
            </button>
          )}
          <button type="button" className={file ? "btn" : "btn btn-primary"} onClick={chooseFile} disabled={busy !== null}>
            <FolderOpen size={16} aria-hidden="true" />
            {file ? t.openAnother : t.openFile}
          </button>
          {!file && (
            <button
              type="button"
              className="btn"
              disabled={busy !== null}
              onClick={() => {
                onOpen("analyse");
                analysis.openSample(locale);
              }}
            >
              <FlaskConical size={16} aria-hidden="true" />
              {t.sample.open}
            </button>
          )}
        </div>
      </section>

      {rSetup}

      <ThesisList theses={theses} />

      <section>
        <h2 className="sheet-title">{tx("The steps of your work", "خطوات رسالتك")}</h2>
        <ul className="home-steps">
          {steps.map(({ id, icon: Icon, name, what, state }) => (
            <li key={id} className={id === "map" ? "home-wide" : undefined}>
              <button type="button" onClick={() => onOpen(id)}>
                <span className="tile"><Icon size={20} aria-hidden="true" /></span>
                <strong>{name}</strong>
                <span className="home-what">{what}</span>
                <span className="home-foot">
                  <span className="home-state">{state}</span>
                  <Forward size={17} aria-hidden="true" />
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      {data && (
        <p className="row-wrap">
          <button type="button" className="btn" onClick={onChooser}>
            <CircleHelp size={16} aria-hidden="true" />
            {tx("Which analysis do I need?", "أي تحليل أحتاج؟")}
          </button>
          <span className="sheet-meta">{tx("Four simple questions at the most take you to the right analysis.", "أربعة أسئلة بسيطة على الأكثر توصلك إلى التحليل المناسب.")}</span>
        </p>
      )}
    </div>
  );
};
