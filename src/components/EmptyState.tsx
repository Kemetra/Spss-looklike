import React from "react";
import { PageHeader } from "./PageHeader";

/** A page with nothing in it yet: what it is for, and the one step that fills it. */
export const EmptyState: React.FC<{
  title: string;
  description: string;
  action?: React.ReactNode;
}> = ({ title, description, action }) => (
  <div className="stack stack-page">
    <PageHeader title={title} subtitle={description} />
    {action && <div>{action}</div>}
  </div>
);
