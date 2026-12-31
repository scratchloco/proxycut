import { useEffect, useId, useRef, useState } from "react";
import { placeText, type TourStep } from "./tourSteps";

interface TourProps {
  steps: readonly TourStep[];
  /** The person left early. */
  onSkip: () => void;
  onDone: () => void;
}

/** How far the outline is from what it goes around. */
const OUTLINE = 6;

/** Points at one part of the screen after another, and says what each is for. The rest of the screen waits. */
export function Tour({ steps, onSkip, onDone }: TourProps) {
  const id = useId();
  const [index, setIndex] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const outline = useRef<HTMLDivElement>(null);
  const text = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const step = steps[index];
  const isLast = index === steps.length - 1;

  useEffect(() => dialog.current?.showModal(), []);

  useEffect(() => {
    const target = step && document.querySelector<HTMLElement>(step.target);
    target?.scrollIntoView({ block: "nearest" });
    const place = (): void => {
      if (!outline.current || !text.current) return;
      const screen = { width: document.documentElement.clientWidth, height: window.innerHeight };
      const box = target?.getBoundingClientRect();
      // Something hidden has no size. The part that is off the screen does not count.
      const top = Math.max(OUTLINE, (box?.top ?? 0) - OUTLINE);
      const left = Math.max(OUTLINE, (box?.left ?? 0) - OUTLINE);
      const height = Math.min(screen.height - OUTLINE, (box?.bottom ?? 0) + OUTLINE) - top;
      const width = Math.min(screen.width - OUTLINE, (box?.right ?? 0) + OUTLINE) - left;
      const shown = box && box.width > 0 && width > 0 && height > 0 ? { top, left, width, height } : null;
      const spot = placeText(shown, { width: text.current.offsetWidth, height: text.current.offsetHeight }, screen);
      const outlined = shown ?? { top: 0, left: 0, width: 0, height: 0 };
      outline.current.style.cssText = Object.entries(outlined).map(([side, size]) => `${side}: ${size}px`).join("; ");
      text.current.style.cssText = `top: ${spot.top}px; left: ${spot.left}px`;
    };
    place();
    // From the title, screen readers say which step this is.
    heading.current?.focus({ preventScroll: true });
    window.addEventListener("resize", place);
    // Scrolling inside a part of the page is only heard on the way down to it.
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [step]);

  /** Focus would otherwise return to whatever started the tour, which may be gone. */
  const leave = (then: () => void): void => {
    dialog.current?.close();
    document.querySelector<HTMLElement>('[data-icon="menu"]')?.focus({ preventScroll: true });
    then();
  };

  if (!step) return null;
  return (
    <dialog
      ref={dialog}
      className="tour"
      aria-labelledby={`${id}-title`}
      onCancel={(event) => {
        event.preventDefault();
        leave(onSkip);
      }}
    >
      <div ref={outline} className="tour-outline" />
      <div ref={text} className="tour-text">
        <p id={`${id}-count`} className="hint">
          Step {index + 1} of {steps.length}
        </p>
        <h2 ref={heading} id={`${id}-title`} tabIndex={-1} aria-describedby={`${id}-count ${id}-text`}>
          {step.title}
        </h2>
        <p id={`${id}-text`}>{step.text}</p>
        <div className="tour-actions">
          {!isLast && (
            <button type="button" className="link" onClick={() => leave(onSkip)}>
              Skip tour
            </button>
          )}
          {index > 0 && (
            <button type="button" onClick={() => setIndex(index - 1)}>
              Back
            </button>
          )}
          <button type="button" className="primary" onClick={() => (isLast ? leave(onDone) : setIndex(index + 1))}>
            {isLast ? "Got it" : "Next"}
          </button>
        </div>
      </div>
    </dialog>
  );
}

/** One line above the card list, until the person takes the tour or dismisses it. */
export function TourOffer({ onStart, onDismiss }: { onStart: () => void; onDismiss: () => void }) {
  return (
    <section className="tour-offer" aria-label="Tour">
      <p>
        <span>New to ProxyCut?</span>
        <button type="button" className="link" aria-haspopup="dialog" onClick={onStart}>
          Take the tour
        </button>
      </p>
      <button
        type="button"
        className="dismiss"
        aria-label="Dismiss the tour"
        onClick={(event) => {
          // This button is about to go, so focus needs somewhere to be.
          event.currentTarget.closest(".sidebar")?.querySelector<HTMLElement>(".card-list")?.focus();
          onDismiss();
        }}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M7 7l10 10M17 7L7 17" />
        </svg>
      </button>
    </section>
  );
}
