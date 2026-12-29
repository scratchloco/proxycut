import { cardName, isBlurry, type DeckCard } from "../core/cards";
import { cardFor, printedEntries, type Deck } from "../core/deck";
import { plural } from "../import/request";

export const blurryCards = (deck: Deck): DeckCard[] =>
  [...new Set(printedEntries(deck).map((entry) => cardFor(deck, entry)))].filter(isBlurry);

/** Lists the cards that Scryfall only has a poor scan of, with a way to a sharper one. */
export function BlurryNotice({ deck, onPick }: { deck: Deck; onPick: (card: DeckCard) => void }) {
  const cards = blurryCards(deck);
  if (cards.length === 0) return null;
  return (
    <details className="notice">
      <summary>{plural(cards.length, "card has a", "cards have a")} blurry scan</summary>
      <p>These versions may look soft in print. Pick a sharper version, or leave them as they are.</p>
      <ul>
        {cards.map((card) => (
          <li key={card.key}>
            <button
              type="button"
              className="link"
              aria-label={`Find a sharper version of ${cardName(card)}`}
              onClick={() => onPick(card)}
            >
              {cardName(card)}
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}
