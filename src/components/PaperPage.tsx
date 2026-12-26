import React from "react";
import { useI18n } from "../i18n";
import { FilePreview } from "../views/thesisFiles";
import { DrawingRoom } from "./drawingRoom";
import { useRoom } from "./useRoom";
import "../styles/result.css";

/** The width of an A4 page on the screen, in the size that it is printed in. */
const PAGE = 794;

/** Smaller than this, the text of a page that is read or written on is hard to read. */
export const LEAST_PAGE = 0.82;

/** What a file will hold, on its page. The whole page becomes smaller, so that its lines break where they will break in the file. */
export const PaperPage: React.FC<{
  /** The language of the file. */
  locale: "ar" | "en";
  /** A page that is written on is never smaller than this. Where there is less room, its lines are shorter than in the file. */
  least?: number;
  children: React.ReactNode;
}> = ({ locale, least = 0, children }) => {
  const { tx } = useI18n();
  const [desk, room] = useRoom<HTMLDivElement>();
  const size = Math.min(1, Math.max(least, (room?.w ?? PAGE) / PAGE));
  const label = tx("The page as it will be saved", "الصفحة كما ستُحفظ");
  return (
    <div className="publish-desk" ref={desk}>
      <FilePreview locale={locale}>
        <article className="publish-page on-paper" style={{ width: Math.min(PAGE, (room?.w ?? PAGE) / size), zoom: size }} aria-label={label}>
          <DrawingRoom.Provider value="paper">{children}</DrawingRoom.Provider>
        </article>
      </FilePreview>
    </div>
  );
};
