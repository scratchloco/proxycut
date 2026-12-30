import { useEffect, useId, useRef, type ReactNode } from "react";

interface PanelDialogProps {
  title: string;
  /** A page inside the dialog. Its title shows in place of the dialog's, after a Back button. */
  page?: { title: string; onBack: () => void };
  /** The latest change. Screen readers cannot reach the page behind the dialog, so it is announced here. */
  message: string;
  onClose: () => void;
  children: ReactNode;
}

/** A dialog with a title that stays in view. It fills the screen on a phone. */
export function PanelDialog({ title, page, message, onClose, children }: PanelDialogProps) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const pageTitle = page?.title;
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  useEffect(() => {
    if (pageTitle === undefined) return;
    // The button that opened the page is gone. From its title, screen readers say where this is.
    if (dialog.current) dialog.current.scrollTop = 0;
    heading.current?.focus({ preventScroll: true });
  }, [pageTitle]);
  return (
    <dialog ref={dialog} className="move-dialog panel-dialog" {...(page ? { "aria-label": title } : { "aria-labelledby": id })} onClose={onClose}>
      <div className="panel-dialog-title">
        {page && (
          <button type="button" className="panel-dialog-back" aria-label={`Back to ${title}`} onClick={page.onBack}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M15 5l-7 7 7 7" />
            </svg>
            Back
          </button>
        )}
        <h2 ref={heading} id={id} tabIndex={page && -1}>
          {pageTitle ?? title}
        </h2>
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
