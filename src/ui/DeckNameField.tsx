import { useEffect, useRef, useState } from "react";
import { IconButton } from "./IconButton";
import { RenameDeckForm } from "./RenameDeckForm";

interface DeckNameFieldProps {
  name: string;
  onRename: (name: string) => void;
  /** Only for decks that did not come from a link. */
  onDuplicate?: () => void;
}

/** The name of the open deck, which turns into a field to rename it. */
export function DeckNameField({ name, onRename, onDuplicate }: DeckNameFieldProps) {
  const [renaming, setRenaming] = useState(false);
  const row = useRef<HTMLDivElement>(null);
  /** Taking the field away also counts as leaving it, which must not save the name after Save or Cancel. */
  const finished = useRef(false);

  useEffect(() => {
    // The field had focus, and is gone now.
    if (!renaming && finished.current) row.current?.querySelector<HTMLElement>("[data-icon=rename]")?.focus();
  }, [renaming]);

  const commit = (typed: string): void => {
    const wanted = typed.trim();
    if (!finished.current && wanted && wanted !== name) onRename(wanted);
  };
  const finish = (): void => {
    finished.current = true;
    setRenaming(false);
  };

  if (renaming) {
    return (
      <RenameDeckForm
        label="Deck name"
        name={name}
        onSave={(typed) => {
          commit(typed);
          finish();
        }}
        onCancel={finish}
        // Closing the panel keeps the new name.
        onLeave={commit}
      />
    );
  }
  return (
    <div ref={row} className="open-deck">
      <strong>{name}</strong>
      {onDuplicate && (
        <button type="button" onClick={onDuplicate}>
          Duplicate
        </button>
      )}
      <IconButton
        icon="rename"
        label={`Rename ${name}`}
        tip="Rename"
        onClick={() => {
          finished.current = false;
          setRenaming(true);
        }}
      />
    </div>
  );
}
