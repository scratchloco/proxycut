import { isCustom, keepChoices, printingOf, type DeckCard } from "./cards";
import {
  appendCopies,
  cardByKey,
  countCopies,
  freshId,
  joinNeighbours,
  lastToKeep,
  pageSidesOf,
  setTotalCopies,
  tidy,
  type Deck,
  type Entry,
} from "./deck";

/** One difference between the last time a deck was loaded and what the deck site has now. */
export interface DeckChange {
  id: string;
  kind: "added" | "removed" | "version" | "quantity";
  card: DeckCard;
  /** For a version change, the version it replaces. */
  previous: DeckCard | null;
  /** Copies the deck had when it was last loaded, copies here now, and copies on the site now. */
  before: number;
  here: number;
  after: number;
  /** The person changed this card here too, so it needs their choice. */
  changedHere: boolean;
  /** The part of that change that was the person picking their own version. */
  pickedHere: boolean;
}

/** Lists what changed on the deck site since the deck was last loaded. `latest` is a fresh import. */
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
      changes.push({ id: key, kind: "quantity", card, previous: null, before: old, here: here(key), after: copies, changedHere, pickedHere: false });
      continue;
    }
    // A new version of a card that lost one is the same card with different art.
    const twin = gone.findIndex((goneKey) => cardByKey(deck, goneKey).request.name === card.request.name);
    const [previousKey] = twin === -1 ? [] : gone.splice(twin, 1);
    const counted = here(previousKey ?? key);
    if (here(key) === copies && (previousKey === undefined || counted === 0)) continue;
    const had = previousKey === undefined ? 0 : (before[previousKey] ?? 0);
    const previous = previousKey === undefined ? null : cardByKey(deck, previousKey);
    const pickedHere = previous?.picked === true && (isCustom(previous) || printingOf(previous)?.scryfallId !== printingOf(card)?.scryfallId);
    changes.push({
      id: key,
      kind: previousKey === undefined ? "added" : "version",
      card,
      previous,
      before: had,
      here: counted,
      after: copies,
      changedHere: counted !== had || pickedHere,
      pickedHere,
    });
  }
  for (const key of gone) {
    const had = before[key] ?? 0;
    if (here(key) === 0) continue;
    const changedHere = here(key) !== had;
    changes.push({ id: key, kind: "removed", card: cardByKey(deck, key), previous: null, before: had, here: here(key), after: 0, changedHere, pickedHere: false });
  }
  return changes;
}

/** Whether these changes only add this many cards (or take them away, below zero), and touch nothing edited here. */
export const onlyMoves = (changes: readonly DeckChange[], copies: number): boolean =>
  changes.every((c) => !c.changedHere && c.kind !== "version" && Math.sign(c.after - c.before) === Math.sign(copies)) &&
  changes.reduce((sum, c) => sum + c.after - c.before, 0) === copies;

/** Whether a card that had no art here has some now, which is not a change on the deck site. */
export const hasNewArt = (deck: Deck, latest: Deck): boolean =>
  Object.values(latest.cards).some(
    ({ key, version }) => version.status !== "missing" && deck.cards[key]?.version.status === "missing",
  );

/**
 * Applies the chosen changes and remembers the rest as seen, so they are not offered again. New art
 * goes where the old art was, new copies go at the end, and nothing else changes order.
 */
export function applyChanges(deck: Deck, latest: Deck, chosen: readonly DeckChange[], capacity: number): Deck {
  const latestCards = Object.fromEntries(
    Object.entries(latest.cards).map(([key, card]) => [key, refreshed(deck.cards[key], card)]),
  );
  let next: Deck = {
    ...deck,
    name: deck.named ? deck.name : latest.name,
    notes: latest.notes,
    source: latest.source,
    cards: { ...deck.cards, ...latestCards },
  };
  for (const { previous, card } of chosen) {
    if (!previous) continue;
    const current = cardByKey(next, previous.key);
    next = { ...next, cards: { ...next.cards, [card.key]: keepChoices(current, card) } };
    next = swapCopies(next, current.key, card.key, copiesOf(next, current.key));
  }
  // When one version of a card gains copies and another loses them, those copies changed art.
  for (const gaining of chosen) {
    for (const losing of chosen) {
      if (losing.card.request.name !== gaining.card.request.name) continue;
      const gain = gaining.after - copiesOf(next, gaining.card.key);
      const loss = copiesOf(next, losing.card.key) - losing.after;
      next = swapCopies(next, losing.card.key, gaining.card.key, Math.min(gain, loss));
    }
  }
  for (const { card, after } of chosen) next = setTotalCopies(next, card.key, after);
  return tidy({ ...next, entries: joinNeighbours(next.entries) }, capacity);
}

/** A card that is still in the deck keeps the version picked for it here. */
function refreshed(here: DeckCard | undefined, latest: DeckCard): DeckCard {
  const card = keepChoices(here, latest);
  if (here?.picked) return { ...card, version: here.version, picked: true };
  // Art that loaded before is still good if it did not load this time.
  return here && latest.version.status === "missing" ? { ...card, version: here.version } : card;
}

const copiesOf = (deck: Deck, cardKey: string): number => countCopies(deck.entries.filter((e) => e.cardKey === cardKey));

/** Turns copies of one version into another, right where they are if both go on the same kind of page. */
function swapCopies(deck: Deck, fromKey: string, toKey: string, count: number): Deck {
  if (count <= 0) return deck;
  const sameSides = pageSidesOf(deck, cardByKey(deck, fromKey)) === pageSidesOf(deck, cardByKey(deck, toKey));
  let next = deck;
  let left = count;
  for (const entry of lastToKeep(deck, fromKey)) {
    const quantity = Math.min(left, entry.quantity);
    if (quantity === 0) break;
    left -= quantity;
    const kept: Entry[] = quantity < entry.quantity ? [{ ...entry, quantity: entry.quantity - quantity }] : [];
    const id = kept.length > 0 ? freshId(next, toKey) : entry.id;
    const swapped: Entry[] = sameSides ? [{ ...entry, id, cardKey: toKey, quantity }] : [];
    next = { ...next, entries: next.entries.flatMap((e) => (e.id === entry.id ? [...kept, ...swapped] : [e])) };
  }
  return sameSides ? next : appendCopies(next, toKey, count);
}
