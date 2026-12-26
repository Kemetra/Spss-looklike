import React, { useLayoutEffect, useRef, useState } from "react";
import { ArrowUp, MessageSquareText } from "lucide-react";
import { useI18n } from "../i18n";
import { mapChangeText } from "../i18n/mapChange";

/** One line for a question or a request in the person's own words. Nothing is sent from here: the next page shows it first. */
export const RequestBar: React.FC<{ onAsk: (request: string) => void; focus?: boolean }> = ({ onAsk, focus }) => {
  const t = mapChangeText[useI18n().locale];
  const [text, setText] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);
  // As high as its text, up to a few lines.
  useLayoutEffect(() => {
    const { current } = box;
    if (!current) return;
    current.style.height = "auto";
    current.style.height = `${current.scrollHeight}px`;
  }, [text]);
  const ask = () => {
    if (!text.trim()) return;
    onAsk(text.trim());
    setText("");
  };
  return (
    <form
      className="rq-bar"
      onSubmit={(e) => {
        e.preventDefault();
        ask();
      }}
    >
      <MessageSquareText size={20} aria-hidden="true" />
      <textarea
        ref={box}
        // Only where the box opened because the person asked for it.
        autoFocus={focus}
        rows={1}
        dir={text ? "auto" : undefined}
        aria-label={t.bar}
        placeholder={t.bar}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
          e.preventDefault();
          ask();
        }}
      />
      <button type="submit" disabled={!text.trim()} aria-label={t.show} title={t.show}>
        <ArrowUp size={19} aria-hidden="true" />
      </button>
    </form>
  );
};
