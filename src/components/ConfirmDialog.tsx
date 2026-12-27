import React, { useEffect, useRef, useState } from "react";
import { useI18n } from "../i18n";

export const ConfirmDialog: React.FC<{
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: "primary" | "danger";
  requireAckLabel?: string;
  /** Not to be confirmed yet, or being done at this moment. */
  busy?: boolean;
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
  children,
  other,
  onConfirm,
  onCancel,
}) => {
  const { t } = useI18n();
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [acked, setAcked] = useState(false);
  const openerRef = useRef<HTMLElement | null>(null);
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);

  // The page behind re-renders while an analysis runs. That must not restart the dialog,
  // so the effect depends on opening alone and reads the latest onCancel from here.
  const onCancelRef = useRef(onCancel);
  useEffect(() => {
    onCancelRef.current = onCancel;
  }, [onCancel]);

  useEffect(() => {
    if (open) {
      setAcked(false);
      openerRef.current = document.activeElement as HTMLElement | null;
      // A dialog that asks for a name begins with its field.
      setTimeout(() => (cardRef.current?.querySelector<HTMLElement>("[data-first]") ?? cancelBtnRef.current)?.focus(), 0);
      const onKey = (e: KeyboardEvent) => {
        if (e.key === "Escape") {
          e.preventDefault();
          onCancelRef.current();
        } else if (e.key === "Tab" && cardRef.current) {
          const stops = [...cardRef.current.querySelectorAll<HTMLElement>("button:not(:disabled), input")];
          const edge = e.shiftKey ? stops[0] : stops[stops.length - 1];
          if (document.activeElement === edge) {
            e.preventDefault();
            (e.shiftKey ? stops[stops.length - 1] : stops[0]).focus();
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

  const canConfirm = !busy && (!requireAckLabel || acked);

  return (
    <div
      className="dialog-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="dialog-card" ref={cardRef}>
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

        <div className="dialog-actions">
          <button ref={cancelBtnRef} type="button" className="btn" onClick={onCancel}>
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
      </div>
    </div>
  );
};
