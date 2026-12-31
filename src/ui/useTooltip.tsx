import { useEffect, useState, type FocusEvent, type PointerEvent, type ReactNode } from "react";

/** Shows a label on hover and on keyboard focus, or nothing if it is empty. Spread `handlers` on the button and put `tooltip` inside it. */
export function useTooltip(label: string): {
  handlers: {
    onPointerEnter: (event: PointerEvent) => void;
    onPointerLeave: () => void;
    onFocus: (event: FocusEvent) => void;
    onBlur: () => void;
  };
  tooltip: ReactNode;
  setShown: (shown: boolean) => void;
} {
  const [shown, setShown] = useState(false);

  useEffect(() => {
    if (!shown) return;
    // Lets the person uncover what is under the label without moving the pointer.
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") setShown(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [shown]);

  return {
    handlers: {
      onPointerEnter: (event) => event.pointerType === "mouse" && setShown(true),
      onPointerLeave: () => setShown(false),
      onFocus: (event) => event.target.matches(":focus-visible") && setShown(true),
      onBlur: () => setShown(false),
    },
    tooltip: shown && label && (
      <span className="tooltip" aria-hidden="true">
        {label}
      </span>
    ),
    setShown,
  };
}
