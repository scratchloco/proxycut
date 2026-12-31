import { useEffect, useId, useRef } from "react";
import { CUTTING, type Cutting } from "../core/sheet";
import { saveCuttingAnswer } from "./cuttingAnswer";

const CHOICES: Record<Cutting, string> = {
  cameo: "The machine cuts for you. Pages have 8 cards and the marks that it looks for.",
  hand: "You cut with a ruler and knife. Pages have guides to cut along, and more layouts to choose from.",
};

/**
 * Asks someone new how they cut, with their first deck. A click outside does nothing, because it could be
 * an accident. Escape keeps the Cameo, which is what the app starts with.
 */
export function CuttingQuestion({ onAnswer }: { onAnswer: (cutting: Cutting) => void }) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const answer = useRef<Cutting>("cameo");
  useEffect(() => {
    saveCuttingAnswer("unanswered");
    dialog.current?.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="move-dialog cutting-question"
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-note`}
      onClose={() => {
        saveCuttingAnswer("answered");
        onAnswer(answer.current);
      }}
    >
      <h2 id={`${id}-title`}>How will you cut your cards?</h2>
      <ul>
        {(Object.keys(CUTTING) as Cutting[]).map((cutting) => (
          <li key={cutting}>
            <button
              type="button"
              aria-labelledby={`${id}-${cutting}`}
              aria-describedby={`${id}-${cutting}-about`}
              onClick={() => {
                answer.current = cutting;
                dialog.current?.close();
              }}
            >
              <strong id={`${id}-${cutting}`}>{CUTTING[cutting]}</strong>
              <span id={`${id}-${cutting}-about`} className="hint">
                {CHOICES[cutting]}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <p id={`${id}-note`} className="hint">
        This applies to all your decks. You can change it in Settings, under Print format.
      </p>
    </dialog>
  );
}
