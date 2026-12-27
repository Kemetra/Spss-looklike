import React from "react";

/** The head of a page: its title and one line on what it is for, on the page tone across the window. */
export const PageHeader: React.FC<{ title: React.ReactNode; subtitle?: React.ReactNode; actions?: React.ReactNode; children?: React.ReactNode }> = ({ title, subtitle, actions, children }) => (
  <header className="page-header">
    <div>
      <h1 className="page-title">{title}</h1>
      {subtitle && <p className="page-subtitle">{subtitle}</p>}
      {children}
    </div>
    {actions}
  </header>
);
