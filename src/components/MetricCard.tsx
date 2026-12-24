import React from "react";

export const MetricCard: React.FC<{
  label: string;
  value: string | number | null | undefined;
  sublabel?: string;
  unit?: string;
}> = ({ label, value, sublabel, unit }) => {
  const display =
    value === null || value === undefined || value === "" ? "—" : `${value}${unit ? ` ${unit}` : ""}`;
  return (
    <div className="metric-card">
      <span className="metric-label">{label}</span>
      <span className="metric-value ltr-isolate">{display}</span>
      {sublabel && <span className="metric-sub">{sublabel}</span>}
    </div>
  );
};
