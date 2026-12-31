import { useEffect, useRef, useState, type ComponentProps } from "react";
import type { Deck } from "../core/deck";
import { ImportForm } from "./ImportForm";
import { SettingsSection } from "./PanelDialog";
import { SavedDecks } from "./SavedDecks";

interface DecksPanelProps extends Omit<ComponentProps<typeof SavedDecks>, "action"> {
  /** Starts with the form for a new deck, for someone who already asked for it. */
  startAdding: boolean;
  onLoad: (deck: Deck) => void;
}

/** Every saved deck, with a button that shows the form for a new one. */
export function DecksPanel({ startAdding, onLoad, ...saved }: DecksPanelProps) {
  const [adding, setAdding] = useState(startAdding);
  /** The button was used, so focus follows to the form and back. */
  const [moved, setMoved] = useState(false);
  const addButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (moved && !adding) addButton.current?.focus();
  }, [moved, adding]);

  const show = (next: boolean): void => {
    setMoved(true);
    setAdding(next);
  };

  return (
    <>
      {adding && (
        <SettingsSection title="Add a new deck">
          <ImportForm takesFocus={moved} onLoad={onLoad} onCancel={() => show(false)} />
        </SettingsSection>
      )}
      <SavedDecks
        {...saved}
        action={
          !adding && (
            <button ref={addButton} type="button" className="new-deck" onClick={() => show(true)}>
              <span aria-hidden="true">+ </span>Add new deck
            </button>
          )
        }
      />
    </>
  );
}
