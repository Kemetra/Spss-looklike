import React from "react";
import type { LucideIcon } from "lucide-react";
import { Mixed } from "./Mixed";

/** One line of a list of changes: what it is, what stands under it, and what can be done with it. */
export const ChangeLine: React.FC<{ icon: LucideIcon; title: string; more?: string[]; children?: React.ReactNode; actions?: React.ReactNode }> = ({ icon: Icon, title, more = [], children, actions }) => (
  <li className="ch-line">
    <Icon size={20} aria-hidden="true" />
    <div>
      <div className="ch-head">
        <strong>
          <Mixed>{title}</Mixed>
        </strong>
        {actions && <span className="ch-actions">{actions}</span>}
      </div>
      {more.map((m) => (
        <p key={m} className="tm-muted">
          <Mixed>{m}</Mixed>
        </p>
      ))}
      {children}
    </div>
  </li>
);
