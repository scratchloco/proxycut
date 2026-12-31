import { useEffect, useId, useRef, useState } from "react";
import { SavedDataError } from "../core/savedDeck";
import { plural } from "../import/request";
import type { Library } from "../storage/library";
import type { DeckSummary } from "../storage/tables";
import { IconButton } from "./IconButton";
import { saveProblem } from "./useAutosave";

interface SavedDecksProps {
  library: Library;
  /** The deck on screen, which cannot be deleted while it is open. */
  openId: string | null;
  /** Changes whenever something is saved. */
  savedCount: number;
  onOpen: (id: string) => Promise<void>;
  /** A deck was deleted or renamed, which other lists of decks need to know. */
  onChanged?: () => void;
}

/** The Delete button is replaced by a safer one, which takes over its focus. */
const takeFocus = (button: HTMLButtonElement | null): void => button?.focus();
/** The same for the name field, ready to be typed over. */
const takeSelection = (input: HTMLInputElement | null): void => {
  input?.focus();
  input?.select();
};

const WHEN = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" });

export const details = ({ copies, updatedAt, isList }: DeckSummary): string =>
  copies === null ? "" : `${isList ? "Print list, " : ""}${plural(copies, "card")}, changed ${WHEN.format(new Date(updatedAt))}`;

const about = (deck: DeckSummary) => (
  <>
    <strong>{deck.name}</strong>{" "}
    {deck.copies !== null && <span className="hint">{details(deck)}</span>}
  </>
);

export function SavedDecks({ library, openId, savedCount, onOpen, onChanged }: SavedDecksProps) {
  const id = useId();
  const [decks, setDecks] = useState<readonly DeckSummary[]>([]);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  /** Goes up when this list itself changes what is saved. */
  const [changes, setChanges] = useState(0);

  useEffect(() => {
    let current = true;
    library.recent().then(
      (found) => {
        if (current) setDecks(found);
      },
      // The app already says when nothing can be saved here.
      (problem: unknown) => console.error(problem),
    );
    return () => {
      current = false;
    };
  }, [library, savedCount, changes]);

  const attempt = async (job: () => Promise<string>): Promise<void> => {
    setError(null);
    setMessage("");
    try {
      setMessage(await job());
    } catch (problem) {
      if (problem instanceof SavedDataError) setError(problem.message);
      else setError(saveProblem(problem));
    }
  };

  const remove = (deck: DeckSummary): void => {
    void attempt(async () => {
      await library.remove(deck.id);
      setDeleting(null);
      setChanges((n) => n + 1);
      onChanged?.();
      heading.current?.focus();
      return `${deck.name} deleted`;
    });
  };

  const rename = (deck: DeckSummary, wanted: string): void => {
    const name = wanted.trim();
    if (!name || name === deck.name) {
      heading.current?.focus();
      return setRenaming(null);
    }
    void attempt(async () => {
      await library.rename(deck.id, name);
      setRenaming(null);
      setChanges((n) => n + 1);
      onChanged?.();
      heading.current?.focus();
      return `${deck.name} renamed to ${name}`;
    });
  };

  return (
    <section className="saved-decks" aria-labelledby={`${id}-title`}>
      <h3 id={`${id}-title`} ref={heading} tabIndex={-1}>
        Recent decks
      </h3>
      {decks.length === 0 ? (
        <p className="hint">Decks you load are saved here as you work.</p>
      ) : (
        <ul>
          {decks.map((deck) => renaming === deck.id && deck.id !== openId ? (
            <li key={deck.id}>
              <form
                className="saved-deck-rename"
                data-keep-open="the new name is not saved yet"
                onSubmit={(event) => {
                  event.preventDefault();
                  rename(deck, String(new FormData(event.currentTarget).get("name")));
                }}
              >
                <label htmlFor={`${id}-name`}>New name for {deck.name}</label>
                <div className="name-field">
                  <input ref={takeSelection} id={`${id}-name`} name="name" type="text" autoComplete="off" defaultValue={deck.name} />
                  <button type="submit">Save</button>
                  <button type="button" onClick={() => {
                    heading.current?.focus();
                    setRenaming(null);
                  }}>
                    Cancel
                  </button>
                </div>
              </form>
            </li>
          ) : (
            <li key={deck.id}>
              {deck.id === openId || deck.copies === null ? (
                <div>{about(deck)}</div>
              ) : (
                <button
                  type="button"
                  className="saved-deck-open"
                  aria-label={`Open ${deck.name} ${details(deck)}`}
                  onClick={() =>
                    void attempt(async () => {
                      await onOpen(deck.id);
                      return "";
                    })
                  }
                >
                  {about(deck)}
                </button>
              )}
              {deck.id === openId ? (
                <span className="hint">Open now</span>
              ) : deleting === deck.id ? (
                <div className="saved-deck-actions" role="group" aria-label={`Delete ${deck.name} for good?`}>
                  <button type="button" className="danger" onClick={() => remove(deck)}>
                    Delete for good
                  </button>
                  <button type="button" ref={takeFocus} onClick={() => {
                    heading.current?.focus();
                    setDeleting(null);
                  }}>
                    Keep
                  </button>
                </div>
              ) : (
                <div className="saved-deck-icons">
                  {deck.copies !== null && (
                    <IconButton icon="rename" label={`Rename ${deck.name}`} tip="Rename" onClick={() => setRenaming(deck.id)} />
                  )}
                  <IconButton icon="remove" label={`Delete ${deck.name}`} tip="Delete" onClick={() => setDeleting(deck.id)} />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <p role="status">{message}</p>
      <p role="alert" className="error">
        {error}
      </p>
    </section>
  );
}
