import React from "react";

export const ProvenanceLink: React.FC<{
  label: string;
  onClick: () => void;
  title?: string;
}> = ({ label, onClick, title }) => (
  <button type="button" className="prov-link" onClick={onClick} title={title}>
    {label}
  </button>
);
