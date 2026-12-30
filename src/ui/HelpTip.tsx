import { useEffect, useId, useRef, useState } from "react";

interface HelpTipProps {
  /** The setting this explains, for screen readers. */
  topic: string;
  children: string;
}

/**
 * A "?" button that shows what a setting is for. It opens on a tap, a click or a key press, never on
 * hover, so it works the same on a phone. The text is placed inside the closest `help-area`.
 */
export function HelpTip({ topic, children }: HelpTipProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLSpanElement>(null);
  const text = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    text.current?.scrollIntoView?.({ block: "nearest" });
    const onPointerDown = (event: PointerEvent): void => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== "Escape") return;
      // Escape also closes the dialog around this, which should wait for a second press.
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <span ref={root} className="help">
      <button
        type="button"
        aria-label={`Help: ${topic}`}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        // The text would cover whatever gets focus next.
        onBlur={() => setOpen(false)}
      >
        <span aria-hidden="true">?</span>
      </button>
      {/* Always here, so that screen readers announce the text when it appears. */}
      <span id={id} role="status">
        {open && (
          <span ref={text} className="help-text">
            {children}
          </span>
        )}
      </span>
    </span>
  );
}
