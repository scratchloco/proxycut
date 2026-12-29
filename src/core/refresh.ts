import { keepChoices, sidesOf, type DeckCard } from "./cards";
import { cardByKey, countCopies, setTotalCopies, tidy, type Deck, type Entry } from "./deck";

/** One difference between the last time a deck was loaded and what Archidekt has now. */
export interface DeckChange {
  id: string;
  kind: "added" | "removed" | "version" | "quantity";
  card: DeckCard;
  /** For a version change, the version it replaces. */
  previous: DeckCard | null;
  /** Copies the deck had when it was last loaded, copies here now, and copies on Archidekt now. */
  before: number;
  here: number;
  after: number;
  /** The person changed this card here too, so it needs their choice. */
  changedHere: boolean;
}

/** Lists what changed on Archidekt since the deck was last loaded. `latest` is a fresh import. */
export function findChanges(deck: Deck, latest: Deck): DeckChange[] {
  const before = deck.source?.copies ?? {};
  const after = latest.source?.copies ?? {};
  const here = (key: string): number => countCopies(deck.entries.filter((e) => e.cardKey === key));
  const gone = Object.keys(before).filter((key) => !(key in after));
  const changes: DeckChange[] = [];

  for (const [key, copies] of Object.entries(after)) {
    const card = cardByKey(latest, key);
    const old = before[key];
    if (old !== undefined) {
      if (old === copies || here(key) === copies) continue;
      const changedHere = here(key) !== old;
      changes.push({ id: key, kind: "quantity", card, previous: null, before: old, here: here(key), after: copies, changedHere });
      continue;
    }
    // A new version of a card that lost one is the same card with different art.
    const twin = gone.findIndex((goneKey) => cardByKey(deck, goneKey).request.name === card.request.name);
    const [previousKey] = twin === -1 ? [] : gone.splice(twin, 1);
    const counted = here(previousKey ?? key);
    if (here(key) === copies && (previousKey === undefined || counted === 0)) continue;
    const had = previousKey === undefined ? 0 : (before[previousKey] ?? 0);
    changes.push({
      id: key,
      kind: previousKey === undefined ? "added" : "version",
      card,
      previous: previousKey === undefined ? null : cardByKey(deck, previousKey),
      before: had,
      here: counted,
      after: copies,
      changedHere: counted !== had,
    });
  }
  for (const key of gone) {
    const had = before[key] ?? 0;
    if (here(key) === 0) continue;
    const changedHere = here(key) !== had;
    changes.push({ id: key, kind: "removed", card: cardByKey(deck, key), previous: null, before: had, here: here(key), after: 0, changedHere });
  }
  return changes;
}

/** Applies the chosen changes and remembers the rest as seen, so they are not offered again. */
export function applyChanges(deck: Deck, latest: Deck, chosen: readonly DeckChange[], capacity: number): Deck {
  const latestCards = Object.fromEntries(
    Object.entries(latest.cards).map(([key, card]) => [key, keepChoices(deck.cards[key], card)]),
  );
  let next: Deck = {
    ...deck,
    name: latest.name,
    notes: latest.notes,
    source: latest.source,
    cards: { ...deck.cards, ...latestCards },
  };
  for (const change of chosen) {
    if (change.previous) next = swapVersion(next, change.previous, change.card);
    next = setTotalCopies(next, change.card.key, change.after);
  }
  return tidy(next, capacity);
}

/** Puts a new version where the old one was, on the same page if it has the same number of sides. */
function swapVersion(deck: Deck, from: DeckCard, version: DeckCard): Deck {
  const current = deck.cards[from.key] ?? from;
  const to = keepChoices(current, version);
  const sameSides = sidesOf(current) === sidesOf(to);
  const entries: Entry[] = [];
  for (const entry of deck.entries) {
    const moved: Entry =
      entry.cardKey !== from.key
        ? entry
        : sameSides
          ? { ...entry, cardKey: to.key }
          : { id: entry.id, cardKey: to.key, quantity: entry.quantity, pinnedPage: null };
    const twin = entries.findIndex((e) => e.cardKey === moved.cardKey && e.pinnedPage === moved.pinnedPage);
    const existing = entries[twin];
    if (existing) entries[twin] = { ...existing, quantity: existing.quantity + moved.quantity };
    else entries.push(moved);
  }
  return { ...deck, cards: { ...deck.cards, [to.key]: to }, entries };
}
