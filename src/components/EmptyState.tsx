import React from "react";

export const EmptyState: React.FC<{
  title: string;
  description: string;
  action?: React.ReactNode;
}> = ({ title, description, action }) => (
  <div className="stack" style={{ maxWidth: 560 }}>
    <h1 className="page-title">{title}</h1>
    <p className="page-subtitle">{description}</p>
    {action && <div>{action}</div>}
  </div>
);
