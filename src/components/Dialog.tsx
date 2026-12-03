import { useEffect, useRef, type ReactNode } from 'react';

/**
 * A modal dialog (native <dialog>: focus is trapped and Escape closes it). Closing by Escape or
 * the backdrop calls onClose.
 */
export function Dialog({
  open, title, children, actions, onClose,
}: { open: boolean; title: string; children: ReactNode; actions: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-labelledby="dialog-title"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose(); // the backdrop
      }}
    >
      <div className="dialog-body">
        <h2 id="dialog-title" className="section-title">{title}</h2>
        {children}
        <div className="dialog-actions">{actions}</div>
      </div>
    </dialog>
  );
}
