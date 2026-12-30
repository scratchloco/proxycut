import { useEffect, useState, type ComponentProps, type RefObject } from "react";

interface ModalProps extends ComponentProps<"dialog"> {
  ref: RefObject<HTMLDialogElement | null>;
  onClose: () => void;
}

/**
 * A dialog that opens right away, and closes on a click outside it. While something inside has a
 * `data-keep-open` reason, such as a decklist that is not loaded yet, a click outside only shows the
 * reason. Escape and the dialog's own buttons always close it.
 */
export function Modal({ ref, children, ...props }: ModalProps) {
  const [reason, setReason] = useState<string | null>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    /** The backdrop counts as the dialog itself, so only the position tells them apart. */
    const isOutside = (event: MouseEvent): boolean => {
      const { left, right, top, bottom } = dialog.getBoundingClientRect();
      const { clientX: x, clientY: y } = event;
      return event.target === dialog && (x < left || x > right || y < top || y > bottom);
    };
    // Dragging from inside to outside, such as to select text, also ends in a click on the dialog.
    let startedOutside = false;
    const onPointerDown = (event: PointerEvent): void => {
      startedOutside = isOutside(event);
      if (!startedOutside) setReason(null);
    };
    const onClick = (event: MouseEvent): void => {
      if (!startedOutside || !isOutside(event)) return;
      startedOutside = false;
      const kept = dialog.querySelector<HTMLElement>("[data-keep-open]")?.dataset["keepOpen"];
      if (kept) setReason(kept);
      else dialog.close();
    };
    dialog.addEventListener("pointerdown", onPointerDown);
    dialog.addEventListener("click", onClick);
    return () => {
      dialog.removeEventListener("pointerdown", onPointerDown);
      dialog.removeEventListener("click", onClick);
    };
  }, [ref]);

  return (
    <dialog ref={ref} {...props}>
      {children}
      {reason && (
        <p role="alert" className="keep-open-note">
          This stayed open because {reason}. To leave anyway, choose Cancel or Close.
        </p>
      )}
    </dialog>
  );
}
