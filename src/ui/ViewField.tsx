import { useId } from "react";
import { VIEWS, type View } from "./view";

const HINTS: Record<View, string> = {
  simple: "The basics: add and remove cards, change quantities and art, upscale and print.",
  advanced: "Everything in Simple, plus tools to filter, group, move and select several cards.",
};

/** Picks how many tools the main screen shows. */
export function ViewField({ view, onChange }: { view: View; onChange: (view: View) => void }) {
  const id = useId();
  return (
    <>
      <fieldset className="mark-options described-choices">
        <legend className="visually-hidden">View</legend>
        {(Object.keys(VIEWS) as View[]).map((option) => (
          <div key={option}>
            <label className="field-inline">
              <input
                type="radio"
                name={id}
                checked={view === option}
                aria-describedby={`${id}-${option}`}
                onChange={() => onChange(option)}
              />
              {VIEWS[option]}
            </label>
            <p id={`${id}-${option}`} className="hint">
              {HINTS[option]}
            </p>
          </div>
        ))}
      </fieldset>
      <p className="hint">Switching never changes your decks. Cards you moved or grouped stay where they are.</p>
    </>
  );
}
