import { useEffect, useRef } from 'react';

import './confirm.css';

// One confirmation step for every consequential action.
// Before anything is saved, voided or reversed, the person sees a short summary of what they
// are about to do and chooses Confirm or Cancel. Nothing runs until they confirm.

import type { ConfirmOptions } from './useConfirm';

export function ConfirmDialog({
  options,
  onConfirm,
  onCancel,
}: {
  options: ConfirmOptions;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);

  // A risky action starts on Cancel, so a stray Enter cannot confirm it
  useEffect(() => {
    (options.danger ? cancelRef : confirmRef).current?.focus();
  }, [options.danger]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onCancel();
    }

    window.addEventListener('keydown', onKey);

    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);

  return (
    <div
      className="modal-backdrop confirm-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        className="confirm-box"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
      >
        <h2 id="confirm-title">{options.title}</h2>

        <p className="confirm-intro">Please check this before you go on.</p>

        <dl className="confirm-lines">
          {options.lines.map((line) => (
            <div key={line.label}>
              <dt>{line.label}</dt>
              <dd>{line.value}</dd>
            </div>
          ))}
        </dl>

        {options.note && <p className="confirm-note">{options.note}</p>}

        <div className="confirm-actions">
          <button
            type="button"
            className="secondary"
            ref={cancelRef}
            onClick={onCancel}
          >
            Cancel
          </button>

          <button
            type="button"
            className={options.danger ? 'confirm-danger' : 'primary'}
            ref={confirmRef}
            onClick={onConfirm}
          >
            {options.confirmLabel || 'Confirm'}
          </button>
        </div>
      </div>
    </div>
  );
}
