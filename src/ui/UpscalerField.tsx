import { useId } from "react";
import type { UpscalerId } from "../core/upscale";
import { plural } from "../import/request";
import { UPSCALERS } from "./upscalers";

interface UpscalerFieldProps {
  chosen: UpscalerId;
  /** Pictures in the open deck that the chosen upscaler has not done yet. Null without a deck. */
  left: number | null;
  /** Pictures are being upscaled now, so the choice has to wait. */
  busy: boolean;
  onChange: (id: UpscalerId) => void;
}

/** Picks the model that upscales art. */
export function UpscalerField({ chosen, left, busy, onChange }: UpscalerFieldProps) {
  const id = useId();
  return (
    <>
      <fieldset className="mark-options upscaler-choices" disabled={busy}>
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
        Each upscaler keeps its own pictures, and cards print with the chosen one. Switching deletes nothing, so you can switch back at any
        time. Pictures from Upscayl stay with the upscaler that was chosen when you added them.
      </p>
      {left !== null && left > 0 && (
        <p>
          {plural(left, "picture")} in this deck {left === 1 ? "is" : "are"} not upscaled with {UPSCALERS[chosen].name} yet.
        </p>
      )}
    </>
  );
}
