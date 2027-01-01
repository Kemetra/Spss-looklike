import React, { useEffect, useRef } from "react";
import { PencilLine } from "lucide-react";
import { useI18n } from "../i18n";
import { againText } from "../i18n/again";
import { Mixed } from "./Mixed";

/** Opens the choices of a result again. */
export const ChangeChoicesButton: React.FC<{ onPress: () => void; disabled?: boolean }> = ({ onPress, disabled }) => {
  const t = againText[useI18n().locale];
  return (
    <button type="button" className="btn btn-sm" title={t.hint} onClick={onPress} disabled={disabled}>
      <PencilLine size={15} aria-hidden="true" />
      {t.change}
    </button>
  );
};

/** What the person has to know before choices open on data that are not as they were. `file`: the data of the result, where others are open. */
export const ChangeChoicesNotice: React.FC<{ file: string | null; prepared: boolean; onOpen: () => void; onCancel: () => void }> = ({ file, prepared, onOpen, onCancel }) => {
  const t = againText[useI18n().locale];
  const box = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    box.current?.scrollIntoView?.({ block: "nearest" });
    box.current?.querySelector("button")?.focus({ preventScroll: true });
  }, []);
  return (
    <div className="callout callout-warn stack" role="group" aria-label={t.change} ref={box}>
      {file !== null && <p><Mixed>{t.otherFile(file)}</Mixed></p>}
      {prepared && <p>{t.prepared}</p>}
      <p>{t.stays}</p>
      <div className="row-wrap">
        <button type="button" className="btn btn-primary btn-sm" onClick={onOpen}>{t.open}</button>
        <button type="button" className="btn btn-sm" onClick={onCancel}>{t.cancel}</button>
      </div>
    </div>
  );
};
