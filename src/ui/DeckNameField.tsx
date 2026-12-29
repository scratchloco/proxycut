import { useId } from "react";

interface DeckNameFieldProps {
  name: string;
  onRename: (name: string) => void;
  onDuplicate: () => void;
}

/** For decks that did not come from a link, whose names a refresh would bring back. */
export function DeckNameField({ name, onRename, onDuplicate }: DeckNameFieldProps) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>Deck name</label>
      <div className="name-field">
        <input
          key={name}
          id={id}
          type="text"
          defaultValue={name}
          autoComplete="off"
          onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
          onBlur={({ target }) => {
            const wanted = target.value.trim();
            if (wanted && wanted !== name) onRename(wanted);
            else target.value = name;
          }}
        />
        <button type="button" onClick={onDuplicate}>
          Duplicate
        </button>
      </div>
    </div>
  );
}
