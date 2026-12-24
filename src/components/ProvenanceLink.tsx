import React from "react";
import { ArrowUpRight } from "lucide-react";

export const ProvenanceLink: React.FC<{
  label: string;
  onClick: () => void;
  title?: string;
}> = ({ label, onClick, title }) => (
  <button type="button" className="prov-link" onClick={onClick} title={title ?? `Navigate to ${label}`}>
    <span>{label}</span>
    <ArrowUpRight size={11} aria-hidden="true" />
  </button>
);
