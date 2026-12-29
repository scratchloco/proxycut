import { printingOf, sidesOf, type DeckCard, type Sides } from "./cards";
import { paginate } from "./pagination";

/** Some copies of a card. Copies placed by hand live in their own entry, pinned to a page. */
export interface Entry {
  id: string;
  cardKey: string;
  quantity: number;
  /** Position among the pages with the same number of sides, or null to flow automatically. */
  pinnedPage: number | null;
}

export interface Deck {
  name: string;
  cards: Readonly<Record<string, DeckCard>>;
  /** In print order. */
  entries: readonly Entry[];
  includeBasicLands: boolean;
}

export const MAX_COPIES = 500;

export function cardFor(deck: Deck, entry: Entry): DeckCard {
  const card = deck.cards[entry.cardKey];
  if (!card) throw new Error(`Entry ${entry.id} points at a card that is not in the deck`);
  return card;
}

const isBasicLand = (deck: Deck, entry: Entry): boolean =>
  printingOf(cardFor(deck, entry))?.isBasicLand ?? false;

export function printedEntries(deck: Deck): readonly Entry[] {
  return deck.includeBasicLands ? deck.entries : deck.entries.filter((e) => !isBasicLand(deck, e));
}

export const countCopies = (entries: readonly Entry[]): number =>
  entries.reduce((sum, entry) => sum + entry.quantity, 0);

export const countBasicLands = (deck: Deck): number =>
  countCopies(deck.entries.filter((e) => isBasicLand(deck, e)));

export type DeckAction =
  | { type: "set-quantity"; entryId: string; quantity: number }
  | { type: "remove-copies"; entryId: string; count: number }
  | { type: "move-copies"; entryId: string; count: number; toPage: number }
  | { type: "unpin"; entryId: string }
  /** Accepts Scryfall's pick for one card, or for every card that still needs a yes. */
  | { type: "confirm-versions"; cardKeys: readonly string[] }
  | { type: "include-basic-lands"; include: boolean };

/** Applies one change. `capacity` is how many cards fit on a page. */
export function changeDeck(deck: Deck, action: DeckAction, capacity: number): Deck {
  switch (action.type) {
    case "set-quantity":
      return tidy(setQuantity(deck, action.entryId, action.quantity, capacity), capacity);
    case "remove-copies": {
      const entry = deck.entries.find((e) => e.id === action.entryId);
      if (!entry) return deck;
      return tidy(withQuantity(deck, entry.id, entry.quantity - action.count), capacity);
    }
    case "move-copies":
      return tidy(moveCopies(deck, action.entryId, action.count, action.toPage, capacity), capacity);
    case "unpin": {
      const entry = deck.entries.find((e) => e.id === action.entryId);
      if (!entry || entry.pinnedPage === null) return deck;
      return tidy(addCopies(withQuantity(deck, entry.id, 0), entry, null, entry.quantity), capacity);
    }
    case "confirm-versions": {
      const cards = { ...deck.cards };
      for (const key of action.cardKeys) {
        const card = cards[key];
        if (card?.version.status !== "unconfirmed") continue;
        cards[key] = { ...card, version: { status: "exact", printing: card.version.printing } };
      }
      return { ...deck, cards };
    }
    case "include-basic-lands":
      return tidy({ ...deck, includeBasicLands: action.include }, capacity);
  }
}

/** How many more cards can be pinned to a page. Cards that flow automatically make room. */
export function roomOnPage(deck: Deck, sides: Sides, page: number, capacity: number): number {
  const pinned = printedEntries(deck).filter(
    (e) => e.pinnedPage === page && sidesOf(cardFor(deck, e)) === sides,
  );
  return Math.max(0, capacity - countCopies(pinned));
}

function withQuantity(deck: Deck, entryId: string, quantity: number): Deck {
  const entries =
    quantity <= 0
      ? deck.entries.filter((e) => e.id !== entryId)
      : deck.entries.map((e) => (e.id === entryId ? { ...e, quantity } : e));
  return { ...deck, entries };
}

function setQuantity(deck: Deck, entryId: string, wanted: number, capacity: number): Deck {
  const entry = deck.entries.find((e) => e.id === entryId);
  if (!entry || !Number.isInteger(wanted)) return deck;
  const quantity = Math.min(Math.max(wanted, 0), MAX_COPIES);
  if (entry.pinnedPage === null) return withQuantity(deck, entryId, quantity);
  // A page only holds so many. Copies that do not fit beside the pinned ones flow to other pages.
  const room = roomOnPage(deck, sidesOf(cardFor(deck, entry)), entry.pinnedPage, capacity);
  const pinned = Math.min(quantity, entry.quantity + room);
  return addCopies(withQuantity(deck, entryId, pinned), entry, null, quantity - pinned);
}

/** Adds copies next to `like`, joining an entry for the same card and page if there is one. */
function addCopies(deck: Deck, like: Entry, pinnedPage: number | null, count: number): Deck {
  if (count <= 0) return deck;
  const twin = deck.entries.find((e) => e.cardKey === like.cardKey && e.pinnedPage === pinnedPage);
  if (twin) return withQuantity(deck, twin.id, twin.quantity + count);
  const entry: Entry = { id: freshId(deck, like.cardKey), cardKey: like.cardKey, quantity: count, pinnedPage };
  const after = deck.entries.findLastIndex((e) => e.cardKey === like.cardKey);
  const at = after === -1 ? deck.entries.length : after + 1;
  return { ...deck, entries: deck.entries.toSpliced(at, 0, entry) };
}

function freshId(deck: Deck, cardKey: string): string {
  const taken = new Set(deck.entries.map((e) => e.id));
  let n = 1;
  while (taken.has(`${cardKey}/${n}`)) n += 1;
  return `${cardKey}/${n}`;
}

function moveCopies(deck: Deck, entryId: string, count: number, toPage: number, capacity: number): Deck {
  const entry = deck.entries.find((e) => e.id === entryId);
  if (!entry || entry.pinnedPage === toPage || toPage < 0) return deck;
  const moving = Math.min(count, entry.quantity);
  if (moving <= 0) return deck;
  if (moving > roomOnPage(deck, sidesOf(cardFor(deck, entry)), toPage, capacity)) return deck;
  // Added before the old copies go, so a card that moves completely keeps its place in the order.
  const added = addCopies(deck, entry, toPage, moving);
  return withQuantity(added, entry.id, entry.quantity - moving);
}

/** Closes up pages that a change left empty, so page numbers never skip. */
function tidy(deck: Deck, capacity: number): Deck {
  const newIndex = new Map<string, number>();
  for (const page of paginate(deck, capacity, { keepEmpty: true })) {
    if (page.rows.length === 0) continue;
    const used = [...newIndex.keys()].filter((k) => k.startsWith(page.sides)).length;
    newIndex.set(`${page.sides}:${page.index}`, used);
  }
  const entries = deck.entries.map((entry) => {
    if (entry.pinnedPage === null) return entry;
    const pinnedPage = newIndex.get(`${sidesOf(cardFor(deck, entry))}:${entry.pinnedPage}`) ?? null;
    return pinnedPage === entry.pinnedPage ? entry : { ...entry, pinnedPage };
  });
  return { ...deck, entries };
}
