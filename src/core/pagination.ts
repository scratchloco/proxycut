import { isBlank, sidesOf, type DeckCard, type PageSides } from "./cards";
import { cardFor, pageKinds, pageSidesOf, printedEntries, twoSidedLast, type Deck, type Entry } from "./deck";

/** The copies of one entry that land on one page. */
export interface PageRow {
  entry: Entry;
  card: DeckCard;
  quantity: number;
}

export interface Page {
  /** Counted across the whole print job, from 1. */
  number: number;
  sides: PageSides;
  /** Counted among pages that take the same cards, from 0. */
  index: number;
  rows: readonly PageRow[];
  /** One item per filled slot, in slot order. */
  slots: readonly PageRow[];
  /** Cards were regrouped here, so nothing flows into its spare slots. */
  ownSheet: boolean;
  /** What the page is called: the name the person typed, or else its group's. */
  label: string | null;
  /** The group's name, which is what is left when a typed name goes. */
  group: string | null;
}

/** Whether a card on this page has a back of its own, so the sheet is fed twice. */
export const hasOwnBacks = ({ rows }: Page): boolean => rows.some(({ card }) => !isBlank(card) && sidesOf(card) === "two-sided");

/** Follows a page's number wherever the page is named. */
export const labelAfter = ({ label }: Page): string => (label ? `: ${label}` : "");

/**
 * Puts every copy on a page. The card list and the page previews both read this result, so they
 * cannot disagree. Double-faced cards get their own pages, because only those are fed twice, unless the
 * person mixes them with the rest.
 */
export function paginate(deck: Deck, capacity: number, options: { keepEmpty?: boolean } = {}): Page[] {
  const pages: Page[] = [];
  for (const sides of pageKinds(deck)) {
    const entries = printedEntries(deck).filter((e) => pageSidesOf(deck, cardFor(deck, e)) === sides);
    fillPages(entries, twoSidedLast(deck, entries), capacity).forEach((counts, index) => {
      const rows = entries.flatMap((entry): PageRow[] => {
        const quantity = counts.get(entry.id) ?? 0;
        return quantity > 0 ? [{ entry, card: cardFor(deck, entry), quantity }] : [];
      });
      if (rows.length === 0 && !options.keepEmpty) return;
      const slots = rows.flatMap((row) => Array.from({ length: row.quantity }, () => row));
      const { name, group = null } = deck.pageLabels?.find((l) => l.sides === sides && l.page === index) ?? {};
      pages.push({
        number: pages.length + 1,
        sides,
        index,
        rows,
        slots,
        ownSheet: rows.some((r) => r.entry.ownSheet),
        label: name ?? group,
        group,
      });
    });
  }
  return pages;
}

/** Copies of each entry, page by page. `flow` has the same entries, in the order they fill pages. */
function fillPages(entries: readonly Entry[], flow: readonly Entry[], capacity: number): Map<string, number>[] {
  const pages: Map<string, number>[] = [];
  const used: number[] = [];
  const place = (page: number, entry: Entry, wanted: number): number => {
    while (pages.length <= page) {
      pages.push(new Map());
      used.push(0);
    }
    const count = Math.min(wanted, capacity - (used[page] ?? 0));
    if (count > 0) {
      pages[page]?.set(entry.id, (pages[page].get(entry.id) ?? 0) + count);
      used[page] = (used[page] ?? 0) + count;
    }
    return count;
  };

  const overflow = new Map<string, number>();
  for (const entry of entries) {
    if (entry.pinnedPage === null) continue;
    overflow.set(entry.id, entry.quantity - place(entry.pinnedPage, entry, entry.quantity));
  }
  const reserved = new Set(entries.filter((e) => e.ownSheet).map((e) => e.pinnedPage));
  let page = 0;
  for (const entry of flow) {
    let left = entry.pinnedPage === null ? entry.quantity : (overflow.get(entry.id) ?? 0);
    while (left > 0) {
      while (reserved.has(page)) page += 1;
      left -= place(page, entry, left);
      if (left > 0) page += 1;
    }
  }
  return pages;
}
