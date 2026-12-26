import React from "react";
import { ArrowLeft, ArrowRight, type LucideIcon } from "lucide-react";
import { useI18n } from "../i18n";
import "../styles/home.css";

export interface IndexEntry {
  id: string;
  icon: LucideIcon;
  name: string;
  /** What it is for, in one sentence. */
  what: string;
  /** What is there already, or what it waits for. */
  state?: string;
  /** It has nothing to work on yet. */
  off?: boolean;
  open: () => void;
}

/** Pages one under another, like the contents of a book: the name of each, what it is for, and how far it is. */
export const PageIndex: React.FC<{ entries: IndexEntry[] }> = ({ entries }) => {
  const { dir } = useI18n();
  const Forward = dir === "rtl" ? ArrowLeft : ArrowRight;
  return (
    <ul className="index">
      {entries.map(({ id, icon: Icon, name, what, state, off, open }) => (
        <li key={id}>
          <button type="button" onClick={open} disabled={off}>
            <Icon size={20} aria-hidden="true" />
            <span className="index-name">
              <strong>{name}</strong>
              <span>{what}</span>
            </span>
            {state && <span className="index-state">{state}</span>}
            <Forward size={17} aria-hidden="true" />
          </button>
        </li>
      ))}
    </ul>
  );
};
