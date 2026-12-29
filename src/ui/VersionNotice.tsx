import { hasVersions } from "../core/cards";
import { cardFor, printedEntries, type Deck } from "../core/deck";
import { plural } from "../import/request";

/** Says how many cards are not yet a version the person chose. */
export function VersionNotice({ deck, onConfirm }: { deck: Deck; onConfirm: (cardKeys: string[]) => void }) {
  const cards = [...new Set(printedEntries(deck).map((entry) => cardFor(deck, entry)))];
  const missing = cards.filter((card) => card.version.status === "missing");
  const unconfirmed = cards.filter((card) => card.version.status === "unconfirmed");
  if (missing.length + unconfirmed.length === 0) return null;
  return (
    <div className="notice">
      {missing.length > 0 && (
        <p>
          {plural(missing.length, "card needs", "cards need")} {missing.some(hasVersions) ? "a version" : "a picture"}. Their slots stay empty.
        </p>
      )}
      {unconfirmed.length > 0 && (
        <>
          <p>
            Your list does not say which version to use for {plural(unconfirmed.length, "card")}, so these are
            Scryfall&apos;s picks.
          </p>
          <button type="button" onClick={() => onConfirm(unconfirmed.map((card) => card.key))}>
            Keep all of Scryfall&apos;s picks
          </button>
        </>
      )}
    </div>
  );
}
