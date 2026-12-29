import { useEffect, useId, useRef, useState } from "react";
import { cardGroups, withoutTraits, type CardGroup } from "../core/cardGroups";
import { isBlank, printingOf, type CardTraits } from "../core/cards";
import { canPack, cardFor, changeDeck, printedEntries, type Deck } from "../core/deck";
import { paginate } from "../core/pagination";
import { ImportError } from "../import/errors";
import { plural } from "../import/request";
import { findTraits } from "../import/scryfall";

interface GroupDialogProps {
  deck: Deck;
  capacity: number;
  /** Traits of cards that were saved without them. */
  onFound: (traits: ReadonlyMap<string, CardTraits>) => void;
  onGroup: (group: CardGroup) => void;
  /** Goes back to the fewest pages. */
  onPack: () => void;
  onClose: () => void;
}

/** Puts every card of one kind on pages of their own, with one tap. */
export function GroupDialog({ deck, capacity, onFound, onGroup, onPack, onClose }: GroupDialogProps) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  /** What to look up. Null once that is done, because Scryfall may not have every card. */
  const [missing, setMissing] = useState<readonly string[] | null>(() => {
    const ids = withoutTraits(deck);
    return ids.length > 0 ? ids : null;
  });
  const [error, setError] = useState<string | null>(null);
  const found = useRef(onFound);
  useEffect(() => {
    found.current = onFound;
  }, [onFound]);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  useEffect(() => {
    if (!missing || error) return;
    const controller = new AbortController();
    findTraits(missing, controller.signal).then(
      (traits) => {
        if (controller.signal.aborted) return;
        found.current(traits);
        setMissing(null);
      },
      (problem: unknown) => {
        if (controller.signal.aborted) return;
        if (!(problem instanceof ImportError)) console.error(problem);
        setError(problem instanceof ImportError ? problem.message : "The card types could not be loaded. Try again.");
      },
    );
    return () => controller.abort();
  }, [missing, error]);

  const pagesNow = paginate(deck, capacity).length;
  const pagesPacked = paginate(changeDeck(deck, { type: "pack" }, capacity), capacity).length;
  const { types, art } = cardGroups(deck, capacity);
  const hasOthers = printedEntries(deck).some((e) => {
    const card = cardFor(deck, e);
    return !printingOf(card) && !isBlank(card);
  });
  const show = (label: string, groups: readonly CardGroup[]) =>
    groups.length > 0 && (
      <section aria-labelledby={`${id}-${label}`}>
        <h3 id={`${id}-${label}`}>By {label}</h3>
        <ul>
          {groups.map((group) => (
            <li key={group.name}>
              <button type="button" onClick={() => onGroup(group)}>
                {group.name}{" "}
                <span className="hint">
                  {plural(group.copies, "card")}, {plural(group.pages, "page")}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    );

  return (
    <dialog ref={dialog} className="move-dialog group-dialog" aria-labelledby={`${id}-title`} onClose={onClose}>
      <h2 id={`${id}-title`}>Group cards</h2>
      <p>Pick a kind of card. All of them move to their own pages, and nothing else fills the spare slots.</p>
      <p role="status" className="hint">
        {missing && !error && "Looking up card types on Scryfall"}
        {!missing && types.length + art.length === 0 && "No card on your pages has a type to group by."}
      </p>
      <p role="alert" className="error">
        {error}
      </p>
      {error && (
        <button type="button" onClick={() => setError(null)}>
          Try again
        </button>
      )}
      {!missing && (
        <>
          {show("type", types)}
          {show("art", art)}
          {hasOthers && <p className="hint">Custom cards, and cards that still need a version, are not in these groups.</p>}
        </>
      )}
      <section aria-labelledby={`${id}-reset`}>
        <h3 id={`${id}-reset`}>Use the least paper</h3>
        {canPack(deck, capacity) ? (
          <ul>
            <li>
              <button type="button" aria-describedby={`${id}-reset-note`} onClick={onPack}>
                Reset to fewest pages{" "}
                <span className="hint">
                  {pagesPacked < pagesNow ? `${pagesNow} pages to ${pagesPacked}` : plural(pagesPacked, "page")}
                </span>
              </button>
              <p id={`${id}-reset-note`} className="hint">
                Clears every group, page name, blank slot and card placed by hand.
              </p>
            </li>
          </ul>
        ) : (
          <p className="hint">Your cards already fill the fewest pages.</p>
        )}
      </section>
      <button type="button" onClick={() => dialog.current?.close()}>
        Cancel
      </button>
    </dialog>
  );
}
