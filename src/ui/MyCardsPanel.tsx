import { useEffect, useId, useRef, useState } from "react";
import type { DeckCard } from "../core/cards";
import { MAX_COPIES, type CardCopies } from "../core/deck";
import { SavedDataError, type MyCard } from "../core/savedDeck";
import type { SheetSettings } from "../core/sheet";
import { plural } from "../import/request";
import type { MyCards } from "../storage/myCards";
import { IconButton } from "./IconButton";
import { makeThumb } from "./thumbnail";
import { saveProblem } from "./useAutosave";

interface MyCardsPanelProps {
  cards: MyCards;
  sheet: SheetSettings;
  /** The open deck, if there is one to add cards to. */
  deckName: string | null;
  onAdd: (picked: CardCopies[]) => void;
  onPrint: (picked: CardCopies[]) => void;
}

/** The Delete button is replaced by a safer one, which takes over its focus. */
const takeFocus = (button: HTMLButtonElement | null): void => button?.focus();

/** The custom cards in someone's account, to add to a deck or print by themselves. */
export function MyCardsPanel({ cards, sheet, deckName, onAdd, onPrint }: MyCardsPanelProps) {
  const id = useId();
  const [saved, setSaved] = useState<readonly MyCard[] | null>(null);
  const [copies, setCopies] = useState<Readonly<Record<string, number>>>({});
  const [deleting, setDeleting] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const summary = useRef<HTMLParagraphElement>(null);

  const showProblem = (problem: unknown): void => {
    setMessage("");
    setError(problem instanceof SavedDataError ? problem.message : saveProblem(problem));
  };
  useEffect(() => {
    let current = true;
    cards.list().then(
      (found) => {
        if (current) setSaved(found);
      },
      (problem: unknown) => {
        if (current) showProblem(problem);
      },
    );
    return () => {
      current = false;
    };
  }, [cards]);

  /** Runs one job at a time, and says how it went. */
  const attempt = async (start: string, job: () => Promise<string>): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setError(null);
    setMessage(start);
    try {
      setMessage(await job());
    } catch (problem) {
      showProblem(problem);
    } finally {
      setBusy(false);
    }
  };

  const remove = ({ id: cardId, name }: MyCard): void =>
    void attempt("", async () => {
      await cards.remove(cardId);
      setDeleting(null);
      setCopies({ ...copies, [cardId]: 0 });
      setSaved(await cards.list());
      summary.current?.focus();
      return `${name} deleted from My cards`;
    });

  const addFromDecks = (): void =>
    void attempt("Looking for custom cards in your decks", async () => {
      try {
        const { added, missing } = await cards.addFromDecks((face) => makeThumb(face, sheet.card));
        const left =
          missing > 0
            ? `. The images of ${plural(missing, "other card")} are not in this browser. Do this again in the browser where you added them.`
            : "";
        return (added === 0 && missing === 0 ? "Every custom card in your decks is already here" : `${plural(added, "card")} added from your decks`) + left;
      } finally {
        // Some may have been saved before a problem.
        setSaved(await cards.list());
      }
    });

  const picked = (saved ?? []).filter((card) => (copies[card.id] ?? 0) > 0);
  const total = picked.reduce((sum, card) => sum + (copies[card.id] ?? 0), 0);

  const use = (then: (picked: CardCopies[]) => void): void => {
    if (picked.length === 0) {
      setMessage("");
      return setError("Set how many copies you want first.");
    }
    void attempt("Getting your images", async () => {
      const opened: { card: DeckCard; quantity: number }[] = [];
      for (const card of picked) opened.push({ card: await cards.open(card), quantity: copies[card.id] ?? 0 });
      then(opened);
      return "";
    });
  };

  return (
    <div className="my-cards" data-keep-open={total > 0 ? "the copies you set are not used yet" : undefined}>
      <p ref={summary} tabIndex={-1} className="hint">
        {saved === null
          ? error === null && "Opening your cards"
          : saved.length === 0
            ? "Custom cards you add to a deck are saved here, so you can print them again without that deck."
            : `${plural(saved.length, "custom card")} saved in your account, apart from any deck.`}
      </p>
      {saved && saved.length > 0 && (
        <ul className="tokens">
          {saved.map((card) => (
            <li key={card.id}>
              {card.thumb ? <img src={card.thumb} alt="" width={73} height={102} /> : <span className="no-thumb" aria-hidden="true" />}
              <div>
                <strong>{card.name}</strong>
                {card.faces.length === 2 && <span className="hint">Two-sided</span>}
                {deleting === card.id ? (
                  <div className="saved-deck-actions" role="group" aria-label={`Delete ${card.name} for good?`}>
                    <button type="button" className="danger" onClick={() => remove(card)}>
                      Delete for good
                    </button>
                    <button
                      type="button"
                      ref={takeFocus}
                      onClick={() => {
                        summary.current?.focus();
                        setDeleting(null);
                      }}
                    >
                      Keep
                    </button>
                  </div>
                ) : (
                  <div className="my-card-actions">
                    <label htmlFor={`${id}-${card.id}`}>
                      Copies<span className="visually-hidden"> of {card.name}</span>
                    </label>
                    <input
                      id={`${id}-${card.id}`}
                      type="number"
                      min={0}
                      max={MAX_COPIES}
                      value={copies[card.id] ?? 0}
                      onFocus={(event) => event.target.select()}
                      onChange={({ target }) => {
                        const wanted = Number.isNaN(target.valueAsNumber) ? 0 : Math.trunc(target.valueAsNumber);
                        const count = Math.min(Math.max(wanted, 0), MAX_COPIES);
                        // Clears a leading zero, which React leaves because the number is the same.
                        target.value = String(count);
                        setError(null);
                        setCopies({ ...copies, [card.id]: count });
                      }}
                    />
                    <IconButton icon="remove" label={`Delete ${card.name}`} tip="Delete" onClick={() => setDeleting(card.id)} />
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      <p role="status">{message}</p>
      <p role="alert" className="error">
        {error}
      </p>
      {saved && saved.length > 0 && (
        <div className="dialog-actions my-cards-use">
          {deckName !== null && (
            <button type="button" className="primary" aria-disabled={busy} onClick={() => use(onAdd)}>
              Add {total > 0 && `${total} `}to {deckName}
            </button>
          )}
          <button type="button" className={deckName === null ? "primary" : undefined} aria-disabled={busy} onClick={() => use(onPrint)}>
            Print {total > 0 && `${total} `}without a deck
          </button>
        </div>
      )}
      {saved && (
        <section className="settings-section">
          <h3>Cards already in your decks</h3>
          <p className="hint">Saves the custom cards in every deck you have. This works best in the browser where you added them.</p>
          <div>
            <button type="button" aria-disabled={busy} onClick={addFromDecks}>
              Save cards from my decks
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
