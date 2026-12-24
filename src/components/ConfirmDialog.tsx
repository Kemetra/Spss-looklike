import React, { useEffect, useRef, useState } from "react";

export const ConfirmDialog: React.FC<{
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: "primary" | "danger";
  requireAckLabel?: string;
  children?: React.ReactNode;
  onConfirm: () => void;
  onCancel: () => void;
}> = ({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = "Cancel",
  tone = "primary",
  requireAckLabel,
  children,
  onConfirm,
  onCancel,
}) => {
  const [acked, setAcked] = useState(false);
  const openerRef = useRef<HTMLElement | null>(null);
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (open) {
      setAcked(false);
      openerRef.current = document.activeElement as HTMLElement | null;
      setTimeout(() => cancelBtnRef.current?.focus(), 0);
      const onKey = (e: KeyboardEvent) => {
        if (e.key === "Escape") {
          e.preventDefault();
          onCancel();
        }
      };
      document.addEventListener("keydown", onKey);
      return () => {
        document.removeEventListener("keydown", onKey);
        openerRef.current?.focus();
      };
    }
  }, [open, onCancel]);

  if (!open) return null;

  const canConfirm = !requireAckLabel || acked;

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
      <div className="dialog-card">
        <div>
          <h2 id="confirm-dialog-title" className="sheet-title">
            {title}
          </h2>
          <p style={{ marginTop: 6, fontSize: "var(--text-sm)", color: "var(--text-secondary)" }}>
            {description}
          </p>
        </div>

        {children}

        {requireAckLabel && (
          <label
            style={{
              display: "flex",
              gap: 8,
              alignItems: "flex-start",
              fontSize: "var(--text-xs)",
              background: "var(--surface-subtle)",
              padding: "10px 12px",
              borderRadius: "var(--r-md)",
              border: "1px solid var(--border-subtle)",
              cursor: "pointer",
            }}
          >
            <input
              type="checkbox"
              checked={acked}
              onChange={(e) => setAcked(e.target.checked)}
              style={{ marginTop: 2 }}
            />
            <span>{requireAckLabel}</span>
          </label>
        )}

        <div className="dialog-actions">
          <button ref={cancelBtnRef} type="button" className="btn" onClick={onCancel}>
            {cancelLabel}
          </button>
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
