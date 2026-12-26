import React from "react";
import { ChevronDown } from "lucide-react";
import { Mixed } from "./Mixed";

export const partId = (id: string) => `chapter-part-${id}`;

/** One line of the parts of the chapter. What is changed there stands under it, for one part at a time. */
export const ChapterPart: React.FC<{
  id: string;
  /** Which part is open. */
  open: string | null;
  onOpen: (id: string | null) => void;
  name: string;
  /** What it says, while it is closed. */
  about?: string;
  /** What is known of it, in two or three words. */
  mark?: React.ReactNode;
  /** A hypothesis or a question, and not something about the whole chapter. */
  own?: boolean;
  children: React.ReactNode;
}> = ({ id, open: current, onOpen, name, about, mark, own = false, children }) => {
  const open = current === id;
  const Box = own ? "article" : "section";
  const body = `${partId(id)}-body`;
  return (
    <Box id={partId(id)} className="cw-part" aria-label={name} data-open={open || undefined}>
      <h2>
        <button type="button" aria-expanded={open} aria-controls={body} onClick={() => onOpen(open ? null : id)}>
          <ChevronDown size={16} aria-hidden="true" />
          <span className="cw-name">{name}</span>
          {mark && <span className="cw-mark">{mark}</span>}
          {about && !open && <Mixed className="cw-about">{about}</Mixed>}
        </button>
      </h2>
      <div id={body} className="cw-body stack" hidden={!open}>
        {open && children}
      </div>
    </Box>
  );
};
