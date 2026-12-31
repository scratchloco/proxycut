import { useId, type FocusEvent } from "react";

interface RenameDeckFormProps {
  label: string;
  name: string;
  onSave: (name: string) => void;
  onCancel: () => void;
  /** Focus went elsewhere without Save or Cancel. */
  onLeave?: (name: string) => void;
}

/** Ready to be typed over. */
const takeSelection = (input: HTMLInputElement | null): void => {
  input?.focus();
  input?.select();
};

const nameIn = (form: HTMLFormElement): string => String(new FormData(form).get("name"));

export function RenameDeckForm({ label, name, onSave, onCancel, onLeave }: RenameDeckFormProps) {
  const id = useId();
  const leave = ({ currentTarget, relatedTarget }: FocusEvent<HTMLInputElement | HTMLButtonElement>): void => {
    const { form } = currentTarget;
    if (form && !form.contains(relatedTarget)) onLeave?.(nameIn(form));
  };
  return (
    <form
      className="saved-deck-rename"
      data-keep-open="the new name is not saved yet"
      onSubmit={(event) => {
        event.preventDefault();
        onSave(nameIn(event.currentTarget));
      }}
    >
      <label htmlFor={id}>{label}</label>
      <div className="name-field">
        <input ref={takeSelection} id={id} name="name" type="text" autoComplete="off" defaultValue={name} onBlur={leave} />
        <button type="submit" onBlur={leave}>
          Save
        </button>
        {/* Safari does not focus a clicked button, so without this the click would count as leaving. */}
        <button type="button" onMouseDown={(event) => event.preventDefault()} onBlur={leave} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
