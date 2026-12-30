import { useEffect, useId, useRef, useState } from "react";
import { cardName, facesOf, type DeckCard } from "../core/cards";
import { countCopies, MAX_COPIES, type Deck } from "../core/deck";
import { ImportError } from "../import/errors";
import { findTokens, type FoundToken } from "../import/scryfall";
import { Modal } from "./Modal";

interface TokenPickerProps {
  deck: Deck;
  onApply: (tokens: { card: DeckCard; copies: number }[]) => void;
  onClose: () => void;
}

export function TokenPicker({ deck, onApply, onClose }: TokenPickerProps) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [tokens, setTokens] = useState<readonly FoundToken[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [edited, setEdited] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const here = (key: string): number => countCopies(deck.entries.filter((e) => e.cardKey === key));

  useEffect(() => {
    const controller = new AbortController();
    const inUse = new Set(deck.entries.map((e) => e.cardKey));
    const cards = Object.values(deck.cards).filter((card) => inUse.has(card.key));
    findTokens(cards, controller.signal).then(setTokens, (problem: unknown) => {
      if (controller.signal.aborted) return;
      if (!(problem instanceof ImportError)) console.error(problem);
      setError(problem instanceof ImportError ? problem.message : "The tokens could not be loaded. Try again.");
    });
    return () => controller.abort();
  }, [deck, attempt]);

  return (
    <Modal ref={dialog} className="move-dialog picker" aria-labelledby={`${id}-title`} onClose={onClose}>
      <h2 id={`${id}-title`}>Tokens this deck makes</h2>
      <p>Set how many of each to print. Once a token is in your list, you can change its art like any other card.</p>
      <p role="status" className="hint">
        {!tokens && !error && "Looking up tokens on Scryfall"}
        {tokens?.length === 0 && "The cards in this deck do not make any tokens."}
      </p>
      <p role="alert" className="error">
        {error}
      </p>
      {error && (
        <button
          type="button"
          onClick={() => {
            setError(null);
            setAttempt(attempt + 1);
          }}
        >
          Try again
        </button>
      )}
      <form
        data-keep-open={edited ? "these copies are not added yet" : undefined}
        onChange={() => setEdited(true)}
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const changed = (tokens ?? []).flatMap(({ card }) => {
            const copies = Number(form.get(card.key));
            return copies === here(card.key) ? [] : [{ card, copies }];
          });
          onApply(changed);
        }}
      >
        <ul className="tokens">
          {tokens?.map(({ card, madeBy }) => (
            <li key={card.key}>
              <img src={facesOf(card)?.[0].previewUrl} alt="" width={73} height={102} loading="lazy" />
              <div>
                <label htmlFor={`${id}-${card.key}`}>{cardName(card)}</label>
                <p id={`${id}-${card.key}-by`} className="hint">
                  From {madeBy.join(", ")}
                </p>
              </div>
              <input
                id={`${id}-${card.key}`}
                name={card.key}
                type="number"
                min={0}
                max={MAX_COPIES}
                required
                defaultValue={here(card.key)}
                aria-describedby={`${id}-${card.key}-by`}
              />
            </li>
          ))}
        </ul>
        <div className="dialog-actions">
          {tokens && tokens.length > 0 && (
            <button type="submit" className="primary">
              Update tokens
            </button>
          )}
          <button type="button" onClick={() => dialog.current?.close()}>
            {tokens?.length === 0 ? "Close" : "Cancel"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
