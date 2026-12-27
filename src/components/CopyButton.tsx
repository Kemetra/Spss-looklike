import React, { useState } from "react";
import { Copy } from "lucide-react";
import { useI18n } from "../i18n";
import { aiText } from "../i18n/ai";

export const CopyButton: React.FC<{ text: string; /** What is copied, where a page has several of them. */ label?: string }> = ({ text, label }) => {
  const t = aiText[useI18n().locale];
  const [said, setSaid] = useState<{ about: string; what: string } | null>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setSaid({ about: text, what: t.copied });
    } catch {
      setSaid({ about: text, what: t.copyFailed });
    }
  };
  return (
    <>
      <button type="button" className="btn btn-sm" onClick={copy}>
        <Copy size={15} aria-hidden="true" />
        {label ?? t.copy}
      </button>
      {said?.about === text && <span role="status">{said.what}</span>}
    </>
  );
};
