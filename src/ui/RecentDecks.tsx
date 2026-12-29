import { useEffect, useState } from "react";
import { SavedDataError } from "../core/savedDeck";
import type { Library } from "../storage/library";
import type { DeckSummary } from "../storage/tables";
import { details } from "./SavedDecks";
import { saveProblem } from "./useAutosave";

interface RecentDecksProps {
  library: Library;
  /** Changes whenever something is saved. */
  savedCount: number;
  onOpen: (id: string) => Promise<void>;
  /** Shows every deck, where they can also be deleted. */
  onAll: () => void;
}

const MOST_SHOWN = 4;

/** The last few decks, on the opening page. Shows nothing until there are any. */
export function RecentDecks({ library, savedCount, onOpen, onAll }: RecentDecksProps) {
  const [decks, setDecks] = useState<readonly DeckSummary[]>([]);
  const [error, setError] = useState<string | null>(null);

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
  }, [library, savedCount]);

  const open = async (deckId: string): Promise<void> => {
    setError(null);
    try {
      await onOpen(deckId);
    } catch (problem) {
      setError(problem instanceof SavedDataError ? problem.message : saveProblem(problem));
    }
  };

  if (decks.length === 0) return null;
  const shown = decks.filter((deck) => deck.copies !== null).slice(0, MOST_SHOWN);
  return (
    <div className="recent-decks">
      <h2>Recent decks</h2>
      <ul>
        {shown.map((deck) => (
          <li key={deck.id}>
            <button type="button" aria-label={`Open ${deck.name} ${details(deck)}`} onClick={() => void open(deck.id)}>
              <strong>{deck.name}</strong>
              <span className="hint">{details(deck)}</span>
            </button>
          </li>
        ))}
      </ul>
      <p role="alert" className="error">
        {error}
      </p>
      {decks.length > shown.length && (
        <button type="button" className="link" aria-haspopup="dialog" onClick={onAll}>
          See all {decks.length} decks
        </button>
      )}
    </div>
  );
}
