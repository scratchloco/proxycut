import { useId } from "react";
import type { DeckPicture, UpscalerId } from "../core/upscale";
import { plural } from "../import/request";
import { UPSCALERS } from "./upscalers";
import type { Upscaler } from "./useUpscaler";

interface UpscalerFieldProps {
  upscaler: Upscaler;
  /** The open deck and every picture it prints. */
  deck: { id: string; pictures: readonly DeckPicture[] } | null;
  onMessage: (message: string) => void;
  onChange: (id: UpscalerId) => void;
}

/** Picks the model that upscales art from now on, and can start the open deck over with it. */
export function UpscalerField({ upscaler, deck, onMessage, onChange }: UpscalerFieldProps) {
  const id = useId();
  const { id: chosen, artOf, stateOf, toStartOver, startOver, undoFor, undoStartOver } = upscaler;
  const busy = upscaler.progress !== null;
  const { name } = UPSCALERS[chosen];
  const affected = deck ? toStartOver(deck.pictures) : [];
  const upscaled = affected.filter((face) => stateOf(face) === "upscaled");
  const returning = affected.filter((face) => artOf(face).has.includes(chosen)).length;
  const lost = affected.length - returning;
  const [first] = affected;
  const canUndo = deck !== null && undoFor === deck.id;

  const changeDeck = async (): Promise<void> => {
    if (!deck || busy) return;
    if (canUndo) {
      await undoStartOver();
      onMessage("The deck has its earlier pictures back");
    } else {
      await startOver(deck.id, deck.pictures);
      onMessage(`The deck starts over with ${name}`);
    }
  };

  return (
    <>
      <fieldset className="mark-options described-choices" disabled={busy}>
        <legend className="visually-hidden">Upscaler</legend>
        {(Object.keys(UPSCALERS) as UpscalerId[]).map((option) => (
          <div key={option}>
            <label className="field-inline">
              <input
                type="radio"
                name={id}
                checked={chosen === option}
                aria-describedby={`${id}-${option}`}
                onChange={() => onChange(option)}
              />
              {UPSCALERS[option].name}
            </label>
            <p id={`${id}-${option}`} className="hint">
              {UPSCALERS[option].hint}
            </p>
          </div>
        ))}
      </fieldset>
      {busy && <p>Pictures are being upscaled. You can change this when they finish, or stop them in Upscale art.</p>}
      <p className="hint">
        This is for cards you upscale from now on. Cards that are already upscaled keep their pictures. Pictures you add from Upscayl count
        as made by the upscaler chosen here.
      </p>
      {(first || canUndo) && (
        <div className="start-over">
          <p id={`${id}-deck`}>
            {canUndo || !first
              ? `This deck started over with ${name}. Its earlier pictures are kept.`
              : [
                  upscaled.length > 0 && `${plural(upscaled.length, "picture")} in this deck ${upscaled.length === 1 ? "was" : "were"} upscaled with ${UPSCALERS[artOf(first).uses].name}.`,
                  "If you start over,",
                  returning > 0 && `${plural(returning, "picture")} that ${name} made before ${returning === 1 ? "comes" : "come"} back${lost > 0 ? ", and" : "."}`,
                  lost > 0 && `${plural(lost, "picture")} will need upscaling again.`,
                  "Nothing is deleted. Other decks with the same cards change too.",
                ]
                  .filter(Boolean)
                  .join(" ")}
          </p>
          <button type="button" aria-describedby={`${id}-deck`} aria-disabled={busy} onClick={() => void changeDeck()}>
            {canUndo ? "Undo starting over" : `Start this deck over with ${name}`}
          </button>
        </div>
      )}
    </>
  );
}
