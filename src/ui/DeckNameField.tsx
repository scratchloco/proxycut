import { useId } from "react";

interface DeckNameFieldProps {
  name: string;
  onRename: (name: string) => void;
  onDuplicate: () => void;
}

/** Not for decks that ProxyMoxy fetches itself, because a re-sync would bring their names back. */
export function DeckNameField({ name, onRename, onDuplicate }: DeckNameFieldProps) {
  const id = useId();
  const commit = (input: HTMLInputElement): void => {
    const wanted = input.value.trim();
    if (wanted && wanted !== name) onRename(wanted);
    input.value = wanted || name;
  };
  return (
    <form
      className="field"
      onSubmit={(event) => {
        event.preventDefault();
        const input = event.currentTarget.querySelector("input");
        if (input) commit(input);
      }}
    >
      <label htmlFor={id}>Deck name</label>
      <div className="name-field">
        <input id={id} type="text" defaultValue={name} autoComplete="off" onBlur={({ target }) => commit(target)} />
        <button type="button" onClick={onDuplicate}>
          Duplicate
        </button>
      </div>
    </form>
  );
}
