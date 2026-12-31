import { facesOf, type DeckCard } from "./cards";
import { printedEntries, withPageLabels, type CardCopies, type Deck, type Entry } from "./deck";
import type { Page } from "./pagination";

/** What was in the PDFs made for a deck so far. */
export interface Printed {
  /** When the last one was made, as an ISO 8601 time. */
  at: string;
  /** Copies of each picture, by `pictureKey`. */
  copies: Readonly<Record<string, number>>;
}

/** The same for two cards that look the same on paper. Null for a card with nothing to print. */
export function pictureKey(card: DeckCard): string | null {
  const faces = facesOf(card);
  return faces && [card.asCheckCard && faces.length === 2 ? "both" : "card", ...faces.map((f) => f.printUrl)].join(" ");
}

/** Changes the address of each of the person's own pictures. Scryfall's stay as they are. */
export function mapPrinted(printed: Printed, address: (url: string) => string): Printed {
  const change = (part: string): string => (/^(blob|picture):/.test(part) ? address(part) : part);
  const copies = Object.entries(printed.copies).map(([key, count]) => [key.split(" ").map(change).join(" "), count]);
  return { ...printed, copies: Object.fromEntries(copies) };
}

/**
 * Adds the pages of a PDF to what was printed before. `extra` is for a PDF that only holds what was
 * missing from `before`. Making the same PDF again changes nothing.
 */
export function addPrinted(
  now: Printed | undefined,
  pages: readonly Page[],
  at: string,
  extra: Printed | null,
): Printed {
  const inFile: Record<string, number> = {};
  for (const { card } of pages.flatMap((page) => page.slots)) {
    const key = pictureKey(card);
    if (key) inFile[key] = (inFile[key] ?? 0) + 1;
  }
  const copies: Record<string, number> = { ...now?.copies };
  for (const [key, count] of Object.entries(inFile)) {
    copies[key] = Math.max(copies[key] ?? 0, count + (extra?.copies[key] ?? 0));
  }
  return { at, copies };
}

/** Null forgets that anything was printed. */
export function withPrinted(deck: Deck, printed: Printed | null): Deck {
  const next = { ...deck };
  if (printed) next.printed = printed;
  else delete next.printed;
  return next;
}

/** The copies that were not printed yet, packed onto as few pages as possible. */
export function notPrinted(deck: Deck, printed: Printed): Deck {
  const left: Record<string, number> = { ...printed.copies };
  const entries = printedEntries(deck).flatMap((entry): Entry[] => {
    const card = deck.cards[entry.cardKey];
    const key = card && pictureKey(card);
    if (!key) return [];
    const done = Math.min(left[key] ?? 0, entry.quantity);
    left[key] = (left[key] ?? 0) - done;
    return done < entry.quantity ? [loose(entry, entry.quantity - done)] : [];
  });
  // These cards land on other pages, so the names no longer fit.
  return withPageLabels({ ...deck, name: `${deck.name}, new cards`, entries }, []);
}

/** A new deck with only the picked copies. Nothing done to it changes the deck they came from. */
export function makePrintList(deck: Deck, picked: ReadonlyMap<string, number>, id: string, name: string): Deck {
  const entries = deck.entries.flatMap((entry): Entry[] => {
    const count = picked.get(entry.id) ?? 0;
    return count > 0 ? [loose(entry, count)] : [];
  });
  const used = new Set(entries.map((e) => e.cardKey));
  return {
    id,
    name,
    cards: Object.fromEntries(Object.entries(deck.cards).filter(([key]) => used.has(key))),
    entries,
    includeBasicLands: true,
    cardBack: deck.cardBack,
    ...(deck.mixSides && { mixSides: true }),
    notes: [],
    source: null,
    isList: true,
  };
}

/** A print list of the person's own cards, which come from no deck. */
export function listOfCards(cards: readonly CardCopies[], id: string): Deck {
  const [first, ...others] = cards;
  return {
    id,
    name: first && others.length === 0 ? first.card.request.name : "Custom cards",
    cards: Object.fromEntries(cards.map(({ card }) => [card.key, card])),
    entries: cards.map(({ card, quantity }) => ({ id: `${card.key}/1`, cardKey: card.key, quantity, pinnedPage: null })),
    includeBasicLands: true,
    cardBack: null,
    notes: [],
    source: null,
    isList: true,
  };
}

/** Some copies of an entry, free to go on any page. */
const loose = ({ id, cardKey }: Entry, quantity: number): Entry => ({ id, cardKey, quantity, pinnedPage: null });
