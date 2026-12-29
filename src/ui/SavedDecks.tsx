import { useEffect, useId, useRef, useState } from "react";
import { mergePapers, STARTING_PAPERS, type Papers } from "../core/papers";
import { SavedDataError } from "../core/savedDeck";
import { plural } from "../import/request";
import type { DeckSummary, Library } from "../storage/library";
import { save } from "./save";
import { saveProblem } from "./useAutosave";

interface SavedDecksProps {
  library: Library;
  /** The deck on screen, which cannot be deleted while it is open. */
  openId: string | null;
  /** Changes whenever something is saved. */
  savedCount: number;
  papers: Papers;
  onOpen: (id: string) => Promise<void>;
  onPapers: (papers: Papers) => void;
}

/** The Delete button is replaced by a safer one, which takes over its focus. */
const takeFocus = (button: HTMLButtonElement | null): void => button?.focus();

const WHEN = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" });

export function SavedDecks({ library, openId, savedCount, papers, onOpen, onPapers }: SavedDecksProps) {
  const id = useId();
  const [decks, setDecks] = useState<readonly DeckSummary[]>([]);
  const [deleting, setDeleting] = useState<string | null>(null);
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
      heading.current?.focus();
      return `${deck.name} deleted`;
    });
  };

  const backUp = (): void => {
    void attempt(async () => {
      const file = await library.backup(papers === STARTING_PAPERS ? null : papers);
      save(`proxymoxy-backup-${new Date().toISOString().slice(0, 10)}.json`, "application/json", file);
      return "Backup downloaded";
    });
  };

  const restore = (input: HTMLInputElement): void => {
    const file = input.files?.[0];
    if (!file) return;
    void attempt(async () => {
      const restored = await library.restore(await file.text());
      setChanges((n) => n + 1);
      const parts = [`${plural(restored.added, "deck")} restored`];
      if (restored.alreadyHere > 0) parts.push(`${plural(restored.alreadyHere, "deck")} already here`);
      const merged = restored.papers ? mergePapers(papers, restored.papers) : papers;
      if (merged !== papers) {
        onPapers(merged);
        parts.push("paper presets restored");
      } else if (restored.papers) parts.push("your current paper presets were kept");
      return parts.join(", ");
    }).finally(() => {
      // Lets the same file be chosen again.
      input.value = "";
    });
  };

  return (
    <section className="saved-decks" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} ref={heading} tabIndex={-1}>
        Recent decks
      </h2>
      {decks.length === 0 ? (
        <p className="hint">Decks you load are saved here as you work.</p>
      ) : (
        <ul>
          {decks.map((deck) => (
            <li key={deck.id}>
              <div>
                <strong>{deck.name}</strong>
                {deck.copies !== null && (
                  <p className="hint">
                    {plural(deck.copies, "card")}, changed {WHEN.format(new Date(deck.updatedAt))}
                  </p>
                )}
              </div>
              {deck.id === openId ? (
                <p className="hint">Open now</p>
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
                <div className="saved-deck-actions">
                  {deck.copies !== null && (
                    <button
                      type="button"
                      aria-label={`Open ${deck.name}`}
                      onClick={() =>
                        void attempt(async () => {
                          await onOpen(deck.id);
                          return "";
                        })
                      }
                    >
                      Open
                    </button>
                  )}
                  <button type="button" aria-label={`Delete ${deck.name}`} onClick={() => setDeleting(deck.id)}>
                    Delete
                  </button>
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
      <h3>Backup</h3>
      <p className="hint">
        Decks are saved in this browser only, and clearing its data deletes them. Safari can also delete them after 7
        days of use without a visit here. A backup file holds every deck, your own images and your paper presets.
      </p>
      <div className="saved-deck-actions">
        <button type="button" aria-disabled={decks.length === 0} onClick={() => decks.length > 0 && backUp()}>
          Download backup
        </button>
      </div>
      <div className="field">
        <label htmlFor={`${id}-restore`}>Restore a backup file</label>
        <input
          id={`${id}-restore`}
          type="file"
          accept=".json,application/json"
          onChange={(event) => restore(event.currentTarget)}
        />
      </div>
    </section>
  );
}
