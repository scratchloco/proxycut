import { staysPut } from "./cards";
import { cardFor, freshId, joinNeighbours, pageSidesOf, roomOnPage, type Deck, type Entry } from "./deck";
import { paginate, type Page } from "./pagination";

/** A spot on a page: a slot counted from 0, or beside the copies of another entry. */
export type Spot = number | { beside: string; after: boolean };

export interface Placing {
  entryId: string;
  /** How many of its copies move. */
  count: number;
  /** Position among the pages that take the same cards. */
  toPage: number;
  spot: Spot;
}

export interface Placed {
  deck: Deck;
  /** The first slot the cards landed in, on the page that was asked for. */
  slot: number;
}

/**
 * Puts copies in one spot on a page, and the cards around them shift along in order. Cards that flow
 * keep flowing if that gets them there. Otherwise they are placed by hand, as they are on a page that
 * nothing flows to. Cards placed by hand never leave their page. Null when the page has no room.
 */
export function placeCopies(deck: Deck, { entryId, count, toPage, spot }: Placing, capacity: number): Placed | null {
  const entry = deck.entries.find((e) => e.id === entryId);
  if (!entry || count < 1 || count > entry.quantity) return null;
  const sides = pageSidesOf(deck, cardFor(deck, entry));
  const stays = count < entry.quantity;
  const rest: Deck = {
    ...deck,
    entries: deck.entries.flatMap((e) => {
      if (e !== entry) return [e];
      return stays ? [{ ...e, quantity: e.quantity - count }] : [];
    }),
  };
  if (roomOnPage(rest, sides, toPage, capacity) < count) return null;

  const { ownSheet, ...plain } = entry;
  const pinned: Entry = {
    ...plain,
    id: stays ? freshId(deck, entry.cardKey) : entry.id,
    quantity: count,
    pinnedPage: toPage,
    ...(ownSheet && entry.pinnedPage === toPage && { ownSheet }),
  };
  const pageOf = (next: Deck): Page | undefined =>
    paginate(next, capacity, { keepEmpty: true }).find((p) => p.sides === sides && p.index === toPage);

  // The cards that share the page do not depend on the order, so any order shows who they are.
  const pages = paginate({ ...rest, entries: [...rest.entries, pinned] }, capacity, { keepEmpty: true });
  const others = pages
    .find((p) => p.sides === sides && p.index === toPage)
    ?.slots.filter((row) => row.entry.id !== pinned.id) ?? [];
  const slot = slotAmong(others.map((row) => row.entry.id), spot);

  /** Puts an entry before one of the other copies on the page, splitting that copy's entry if needed. */
  const insert = (placed: Entry, before: number, after: boolean): Deck => {
    const neighbour = others[after ? before - 1 : before]?.entry;
    if (!neighbour) return { ...rest, entries: [...rest.entries, placed] };
    const earlierPages = pages.filter((p) => p.sides === sides && p.index < toPage).flatMap((p) => p.rows);
    const offset =
      earlierPages.filter((row) => row.entry.id === neighbour.id).reduce((sum, row) => sum + row.quantity, 0) +
      others.slice(0, before).filter((row) => row.entry.id === neighbour.id).length;
    const entries = rest.entries.flatMap((e): Entry[] => {
      if (e.id !== neighbour.id) return [e];
      if (offset === 0) return [placed, e];
      if (offset === e.quantity) return [e, placed];
      const id = freshId({ ...rest, entries: [...rest.entries, placed] }, e.cardKey);
      return [{ ...e, quantity: offset }, placed, { ...e, id, quantity: e.quantity - offset }];
    });
    return { ...rest, entries };
  };
  const lands = (next: Deck): boolean => {
    const there = pageOf(next)?.slots.slice(slot, slot + count) ?? [];
    return there.length === count && there.every((row) => row.entry.id === pinned.id);
  };

  const flows = entry.pinnedPage === null && !staysPut(cardFor(deck, entry));
  const flowing: Entry = { ...pinned, pinnedPage: null };
  const found = [
    ...(flows ? [insert(flowing, slot, false), insert(flowing, slot, true)] : []),
    insert(pinned, slot, slot === others.length),
  ].find(lands);
  return found ? { deck: { ...found, entries: joinNeighbours(found.entries) }, slot } : null;
}

function slotAmong(ids: readonly string[], spot: Spot): number {
  if (typeof spot === "number") return Math.min(Math.max(spot, 0), ids.length);
  // A neighbour that shifted to another page went to the one before, so the first slot is beside it.
  return spot.after ? ids.lastIndexOf(spot.beside) + 1 : Math.max(ids.indexOf(spot.beside), 0);
}
