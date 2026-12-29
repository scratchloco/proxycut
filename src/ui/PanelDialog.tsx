import { useEffect, useId, useRef, type ReactNode } from "react";

interface PanelDialogProps {
  title: string;
  /** The latest change. Screen readers cannot reach the page behind the dialog, so it is announced here. */
  message: string;
  onClose: () => void;
  children: ReactNode;
}

/** A dialog with a title that stays in view. It fills the screen on a phone. */
export function PanelDialog({ title, message, onClose, children }: PanelDialogProps) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog ref={dialog} className="move-dialog panel-dialog" aria-labelledby={id} onClose={onClose}>
      <div className="panel-dialog-title">
        <h2 id={id}>{title}</h2>
        <button type="button" aria-label={`Close ${title}`} onClick={() => dialog.current?.close()}>
          Close
        </button>
      </div>
      {children}
      <p role="status" className="visually-hidden">
        {message}
      </p>
    </dialog>
  );
}

export function SettingsSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="settings-section">
      <h3>{title}</h3>
      {children}
    </section>
  );
}
