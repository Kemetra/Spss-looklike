import React from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { useI18n } from "../i18n";

/** The head of a page: the way back, its title and one line on what it is for, on the page tone across the window. */
export const PageHeader: React.FC<{
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  /** The page that this one was opened from. */
  back?: { label: string; onClick: () => void };
  children?: React.ReactNode;
}> = ({ title, subtitle, actions, back, children }) => {
  const { dir } = useI18n();
  const Back = dir === "rtl" ? ArrowRight : ArrowLeft;
  return (
    <header className="page-header">
      <div>
        {back && (
          <button type="button" className="link page-back" onClick={back.onClick}>
            <Back size={15} aria-hidden="true" />
            {back.label}
          </button>
        )}
        <h1 className="page-title">{title}</h1>
        {subtitle && <p className="page-subtitle">{subtitle}</p>}
        {children}
      </div>
      {actions}
    </header>
  );
};
