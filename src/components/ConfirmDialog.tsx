import React, { useEffect, useRef, useState } from "react";
import { useI18n } from "../i18n";

export const ConfirmDialog: React.FC<{
  open: boolean;
  title: string;
  description: string;
  /** Without it there is nothing to choose: the dialog goes by itself when what it waits for is done. */
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "primary" | "danger";
  requireAckLabel?: string;
  /** Not to be confirmed yet. */
  busy?: boolean;
  /** Being done at this moment, so it cannot be left either. */
  held?: boolean;
  children?: React.ReactNode;
  /** A third way, between the two. */
  other?: { label: string; onChoose: () => void };
  onConfirm: () => void;
  onCancel: () => void;
}> = ({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel,
  tone = "primary",
  requireAckLabel,
  busy = false,
  held: isHeld = false,
  children,
  other,
  onConfirm,
  onCancel,
}) => {
  const { t } = useI18n();
  const waits = confirmLabel === undefined;
  const held = isHeld || waits;
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [acked, setAcked] = useState(false);
  const openerRef = useRef<HTMLElement | null>(null);
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);

  // The page behind re-renders while an analysis runs. That must not restart the dialog,
  // so the effect depends on opening alone and reads the latest onCancel from here.
  const onCancelRef = useRef(onCancel);
  useEffect(() => {
    onCancelRef.current = held ? () => {} : onCancel;
  }, [held, onCancel]);

  useEffect(() => {
    if (open) {
      setAcked(false);
      openerRef.current = document.activeElement as HTMLElement | null;
      // A dialog that asks for a name begins with its field.
      setTimeout(() => (cardRef.current?.querySelector<HTMLElement>("[data-first]") ?? cancelBtnRef.current ?? cardRef.current)?.focus(), 0);
      const onKey = (e: KeyboardEvent) => {
        if (e.key === "Escape") {
          e.preventDefault();
          onCancelRef.current();
        } else if (e.key === "Tab" && cardRef.current) {
          const stops = [...cardRef.current.querySelectorAll<HTMLElement>("button:not(:disabled), input:not(:disabled)")];
          // What had the focus can have been switched off since. The way goes on inside the dialog.
          const at = stops.indexOf(document.activeElement as HTMLElement);
          if (at < 0 || at === (e.shiftKey ? 0 : stops.length - 1)) {
            e.preventDefault();
            stops.at(e.shiftKey ? -1 : 0)?.focus();
          }
        }
      };
      document.addEventListener("keydown", onKey);
      return () => {
        document.removeEventListener("keydown", onKey);
        openerRef.current?.focus();
      };
    }
  }, [open]);

  if (!open) return null;

  const canConfirm = !busy && !held && (!requireAckLabel || acked);

  return (
    <div
      className="dialog-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !held) onCancel();
      }}
    >
      <div className="dialog-card" ref={cardRef} tabIndex={-1}>
        <div>
          <h2 id="confirm-dialog-title" className="sheet-title">
            {title}
          </h2>
          <p className="gate-detail">
            {description}
          </p>
        </div>

        {children}

        {requireAckLabel && (
          <label className="check-row">
            <input
              type="checkbox"
              checked={acked}
              onChange={(e) => setAcked(e.target.checked)}
            />
            <span>{requireAckLabel}</span>
          </label>
        )}

        {!waits && (
          <div className="dialog-actions">
            <button ref={cancelBtnRef} type="button" className="btn" disabled={held} onClick={onCancel}>
              {cancelLabel ?? t.common.cancel}
            </button>
            {other && (
              <button type="button" className="btn" onClick={other.onChoose}>
                {other.label}
              </button>
            )}
            <button
              type="button"
              className={`btn ${tone === "danger" ? "btn-danger" : "btn-primary"}`}
              disabled={!canConfirm}
              onClick={onConfirm}
            >
              {confirmLabel}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
