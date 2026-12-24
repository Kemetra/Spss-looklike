import React from "react";
import { FolderOpen } from "lucide-react";

export const EmptyState: React.FC<{
  title: string;
  description: string;
  action?: React.ReactNode;
}> = ({ title, description, action }) => (
  <div
    className="sheet"
    style={{
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      textAlign: "center",
      padding: "40px 24px",
      gap: 12,
    }}
  >
    <FolderOpen size={28} style={{ color: "var(--text-muted)" }} aria-hidden="true" />
    <h2 className="sheet-title">{title}</h2>
    <p style={{ color: "var(--text-secondary)", maxWidth: "56ch", fontSize: "var(--text-sm)" }}>
      {description}
    </p>
    {action && <div style={{ marginTop: 6 }}>{action}</div>}
  </div>
);
