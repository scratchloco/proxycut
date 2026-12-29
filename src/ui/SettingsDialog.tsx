import { useEffect, useRef, type ReactNode } from "react";

interface SettingsDialogProps {
  /** The latest change. Screen readers cannot reach the page behind the dialog, so it is announced here. */
  message: string;
  onClose: () => void;
  children: ReactNode;
}

export function SettingsDialog({ message, onClose, children }: SettingsDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog ref={dialog} className="move-dialog settings" aria-labelledby="settings-title" onClose={onClose}>
      <div className="settings-title">
        <h2 id="settings-title">Settings</h2>
        <button type="button" onClick={() => dialog.current?.close()}>
          Close<span className="visually-hidden"> settings</span>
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
