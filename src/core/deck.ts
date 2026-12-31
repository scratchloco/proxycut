import type { BleedStyle } from "./bleed";
import {
  ADDED,
  blankCard,
  facesOf,
  hasVersions,
  isBlank,
  keepChoices,
  printingOf,
  sidesOf,
  staysPut,
  type CardFace,
  type DeckCard,
  type Faces,
  type PageSides,
  type Printing,
} from "./cards";
import { paginate } from "./pagination";
import { placeCopies, type Placing, type Spot } from "./place";
import type { Printed } from "./printed";

/** Some copies of a card. Copies placed by hand live in their own entry, pinned to a page. */
export interface Entry {
  id: string;
  cardKey: string;
  quantity: number;
  /** Position among the pages that take the same cards, or null to flow automatically. */
  pinnedPage: number | null;
  /** Keeps the pinned page to itself: cards that flow automatically do not fill its spare slots. */
  ownSheet?: boolean;
}

/** What a page is called, beside its number. */
export interface PageLabel {
  sides: PageSides;
  /** Position among the pages that take the same cards. */
  page: number;
  /** Typed by the person. It wins over the group's name. */
  name?: string;
  /** The kind of cards that were grouped here, such as "Nonbasic lands". */
  group?: string;
}

/** A group of cards that the deck site does not count in the deck, such as a maybeboard. */
export interface LeftOut {
  name: string;
  count: number;
  /** The person asked for these cards anyway. */
  included: boolean;
}

/** Where a deck came from, and what it held when it was last loaded or refreshed. */
export interface DeckSource {
  archidektId: string;
  /** Copies of each card, by card key. */
  copies: Readonly<Record<string, number>>;
  /** Decks saved by an earlier version do not have this until they are refreshed. */
  leftOut?: readonly LeftOut[];
}

export interface Deck {
  /** Stays the same through every change and refresh. */
  id: string;
  name: string;
  cards: Readonly<Record<string, DeckCard>>;
  /** In print order. */
  entries: readonly Entry[];
  includeBasicLands: boolean;
  /** Printed behind every card that has no back of its own. Null leaves those backs blank. */
  cardBack: CardFace | null;
  /** Double-faced cards share pages with the others. Left out, they get their own. */
  mixSides?: true;
  /** Things the person should know, such as cards that were left out on purpose. */
  notes: readonly string[];
  /** Null for a pasted list, which has nowhere to refresh from. */
  source: DeckSource | null;
  /** Only pages that are called something. Left out when there are none. */
  pageLabels?: readonly PageLabel[];
  /** Left out until a PDF is made. */
  printed?: Printed;
  /** Made here from picked cards, to print again and again. */
  isList?: true;
  /** The person named it, so a refresh keeps that name. */
  named?: true;
}

/** Only a deck with a source has another name to keep out. */
export const withName = <T extends Pick<Deck, "name" | "source" | "named">>(deck: T, name: string): T =>
  name === deck.name ? deck : { ...deck, name, ...(deck.source && { named: true }) };

export const MAX_COPIES = 500;

export function cardByKey(deck: Deck, key: string): DeckCard {
  const card = deck.cards[key];
  if (!card) throw new Error(`The deck has no card ${key}`);
  return card;
}

export const cardFor = (deck: Deck, entry: Entry): DeckCard => cardByKey(deck, entry.cardKey);

/** The kinds of pages a deck has, in print order. */
export const pageKinds = (deck: Deck): readonly PageSides[] => (deck.mixSides ? ["mixed"] : ["one-sided", "two-sided"]);

/** The kind of page a card goes on. */
export const pageSidesOf = (deck: Deck, card: DeckCard): PageSides => (deck.mixSides ? "mixed" : sidesOf(card));

const isBasicLand = (deck: Deck, entry: Entry): boolean =>
  // One that was added by name was asked for, so it always prints.
  !entry.cardKey.startsWith(ADDED) && (printingOf(cardFor(deck, entry))?.isBasicLand ?? false);

export function printedEntries(deck: Deck): readonly Entry[] {
  return deck.includeBasicLands ? deck.entries : deck.entries.filter((e) => !isBasicLand(deck, e));
}

export const countCopies = (entries: readonly Entry[]): number =>
  entries.reduce((sum, entry) => sum + entry.quantity, 0);

/** Cards that print. A blank slot is not a card. */
export const countCards = (deck: Deck): number =>
  countCopies(printedEntries(deck).filter((e) => !isBlank(cardFor(deck, e))));

export const countBasicLands = (deck: Deck): number =>
  countCopies(deck.entries.filter((e) => isBasicLand(deck, e)));

/** Copies of one card, to add to a deck. */
export interface CardCopies {
  card: DeckCard;
  quantity: number;
}

export type DeckAction =
  | { type: "set-quantity"; entryId: string; quantity: number }
  | { type: "remove-copies"; entryId: string; count: number }
  | { type: "move-copies"; entryId: string; count: number; toPage: number }
  /** Puts copies in one spot on a page. */
  | ({ type: "place-copies" } & Placing)
  | { type: "move-entries"; entryIds: readonly string[]; toPage: number }
  /** Removes the copies on one page. */
  | { type: "clear-page"; rows: readonly { entryId: string; count: number }[] }
  | { type: "unpin"; entryId: string }
  | { type: "add-custom"; card: DeckCard; quantity: number }
  /** Adds cards from the person's own collection. Ones the deck already has get more copies. */
  | { type: "add-my-cards"; cards: readonly CardCopies[] }
  /** Adds copies of a card that was looked up by name. */
  | { type: "add-card"; card: DeckCard; quantity: number }
  /** Leaves one slot of a page empty. The cards after it shift along. */
  | { type: "add-blank"; sides: PageSides; toPage: number; spot: Spot }
  /** Prints the person's own picture for a card that has none. */
  | { type: "use-pictures"; cardKey: string; faces: Faces }
  | { type: "remove-entries"; entryIds: readonly string[] }
  /** Puts cards on new pages that nothing else flows into, called after the group if it has a name. */
  | { type: "regroup"; entryIds: readonly string[]; group?: string }
  /** Without a name, the page goes back to its group's name or just its number. */
  | { type: "name-page"; sides: PageSides; page: number; name: string }
  /** Lets go of every group, page name, blank slot and card placed by hand, so the deck fills the fewest pages. */
  | { type: "pack" }
  /** Accepts Scryfall's pick for one card, or for every card that still needs a yes. */
  | { type: "confirm-versions"; cardKeys: readonly string[] }
  /** Uses another version for every copy of a card. */
  | { type: "pick-version"; cardKey: string; printing: Printing }
  /** Sets how many copies of each token there are. */
  | { type: "set-tokens"; tokens: readonly { card: DeckCard; copies: number }[] }
  | { type: "check-cards"; cardKeys: readonly string[]; on: boolean }
  /** Null lets the app decide. */
  | { type: "bleed-style"; cardKeys: readonly string[]; style: BleedStyle | null }
  /** Prints a card's standard art instead of the upscaled picture. */
  | { type: "keep-original"; cardKey: string; on: boolean }
  | { type: "card-back"; face: CardFace | null }
  /** Lets double-faced cards share pages with the others, or gives them their own again. */
  | { type: "mix-sides"; on: boolean }
  | { type: "rename"; name: string }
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
    case "place-copies":
      return tidy(placeCopies(deck, action, capacity)?.deck ?? deck, capacity);
    case "move-entries": {
      const moved = action.entryIds.reduce((next, id) => {
        const entry = next.entries.find((e) => e.id === id);
        return entry ? moveCopies(next, id, entry.quantity, action.toPage, capacity) : next;
      }, deck);
      return tidy(moved, capacity);
    }
    case "clear-page": {
      const cleared = action.rows.reduce((next, { entryId, count }) => {
        const entry = next.entries.find((e) => e.id === entryId);
        return entry ? withQuantity(next, entryId, entry.quantity - count) : next;
      }, deck);
      return tidy(cleared, capacity);
    }
    case "unpin": {
      const entry = deck.entries.find((e) => e.id === action.entryId);
      if (!entry || entry.pinnedPage === null) return deck;
      return tidy(addCopies(withQuantity(deck, entry.id, 0), entry.cardKey, null, entry.quantity), capacity);
    }
    case "add-custom": {
      const { card, quantity } = action;
      const cards = { ...deck.cards, [card.key]: card };
      return tidy(placeCustom({ ...deck, cards }, card.key, quantity, capacity), capacity);
    }
    case "add-my-cards":
      return tidy(
        action.cards.reduce((next, { card, quantity }) => {
          const here = countCopies(next.entries.filter((e) => e.cardKey === card.key));
          // The new one has its pictures for sure, which the one in the deck may have lost.
          const cards = { ...next.cards, [card.key]: keepChoices(next.cards[card.key], card) };
          return placeCustom({ ...next, cards }, card.key, Math.min(quantity, MAX_COPIES - here), capacity);
        }, deck),
        capacity,
      );
    case "add-card": {
      const { card, quantity } = action;
      const here = countCopies(deck.entries.filter((e) => e.cardKey === card.key));
      const cards = deck.cards[card.key] ? deck.cards : { ...deck.cards, [card.key]: card };
      return tidy(addCopies({ ...deck, cards }, card.key, null, Math.min(quantity, MAX_COPIES - here)), capacity);
    }
    case "add-blank":
      return tidy(addBlank(deck, action, capacity), capacity);
    case "use-pictures": {
      const card = cardByKey(deck, action.cardKey);
      const pictured: DeckCard = { ...card, version: { status: "custom", faces: action.faces }, picked: true };
      const next = { ...deck, cards: { ...deck.cards, [card.key]: pictured } };
      return tidy(pageSidesOf(deck, card) === pageSidesOf(deck, pictured) ? next : placeAfresh(next, card.key), capacity);
    }
    case "remove-entries":
      return tidy({ ...deck, entries: deck.entries.filter((e) => !action.entryIds.includes(e.id)) }, capacity);
    case "regroup":
      return tidy(regroup(deck, action.entryIds, action.group, capacity), capacity);
    case "name-page": {
      const { sides, page } = action;
      const name = action.name.trim();
      const old = deck.pageLabels?.find((l) => l.sides === sides && l.page === page);
      if (name === (old?.name ?? "")) return deck;
      const label: PageLabel = { sides, page, ...(name && { name }), ...(old?.group && { group: old.group }) };
      const others = (deck.pageLabels ?? []).filter((l) => l !== old);
      return withPageLabels(deck, label.name || label.group ? [...others, label] : others);
    }
    case "pack":
      return tidy(pack(deck, capacity), capacity);
    case "confirm-versions": {
      const cards = { ...deck.cards };
      for (const key of action.cardKeys) {
        const card = cards[key];
        if (card?.version.status !== "unconfirmed") continue;
        cards[key] = { ...card, version: { status: "exact", printing: card.version.printing } };
      }
      return { ...deck, cards };
    }
    case "pick-version":
      return tidy(pickVersion(deck, action.cardKey, action.printing), capacity);
    case "set-tokens":
      return tidy(
        action.tokens.reduce((next, { card, copies }) => {
          const cards = next.cards[card.key] ? next.cards : { ...next.cards, [card.key]: card };
          return setTotalCopies({ ...next, cards }, card.key, Math.min(Math.max(copies, 0), MAX_COPIES));
        }, deck),
        capacity,
      );
    case "check-cards":
      return tidy(
        action.cardKeys.reduce((next, key) => setCheckCard(next, key, action.on, capacity), deck),
        capacity,
      );
    case "bleed-style": {
      const cards = { ...deck.cards };
      for (const key of action.cardKeys) {
        const card = { ...cardByKey(deck, key) };
        if (action.style) card.bleedStyle = action.style;
        else delete card.bleedStyle;
        cards[key] = card;
      }
      return { ...deck, cards };
    }
    case "keep-original": {
      const card = { ...cardByKey(deck, action.cardKey) };
      if (action.on) card.keepOriginal = true;
      else delete card.keepOriginal;
      return { ...deck, cards: { ...deck.cards, [card.key]: card } };
    }
    case "card-back":
      return { ...deck, cardBack: action.face };
    case "mix-sides":
      if ((deck.mixSides ?? false) === action.on) return deck;
      return tidy(action.on ? mixSides(deck, capacity) : separateSides(deck, capacity), capacity);
    case "rename":
      return withName(deck, action.name);
    case "include-basic-lands":
      return tidy({ ...deck, includeBasicLands: action.include }, capacity);
  }
}

/** How many more cards can be pinned to a page. Cards that flow automatically make room. */
export function roomOnPage(deck: Deck, sides: PageSides, page: number, capacity: number): number {
  const pinned = printedEntries(deck).filter(
    (e) => e.pinnedPage === page && pageSidesOf(deck, cardFor(deck, e)) === sides,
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
  const room = roomOnPage(deck, pageSidesOf(deck, cardFor(deck, entry)), entry.pinnedPage, capacity);
  const pinned = Math.min(quantity, entry.quantity + room);
  const next = withQuantity(deck, entryId, pinned);
  return staysPut(cardFor(deck, entry))
    ? placeCustom(next, entry.cardKey, quantity - pinned, capacity)
    : addCopies(next, entry.cardKey, null, quantity - pinned);
}

/**
 * Adds copies of a custom card to the last page with space, pinned there. Changes to the rest of
 * the deck, such as a refresh, then flow around it.
 */
function placeCustom(deck: Deck, cardKey: string, count: number, capacity: number): Deck {
  const sides = pageSidesOf(deck, cardByKey(deck, cardKey));
  let next = deck;
  let left = count;
  while (left > 0) {
    const pages = paginate(next, capacity, { keepEmpty: true }).filter((p) => p.sides === sides);
    const open = pages.findLast((p) => !p.ownSheet && p.slots.length < capacity);
    const adding = Math.min(left, capacity - (open?.slots.length ?? 0));
    next = addCopies(next, cardKey, open?.index ?? pages.length, adding);
    left -= adding;
  }
  return next;
}

function addBlank(deck: Deck, { sides, toPage, spot }: { sides: PageSides; toPage: number; spot: Spot }, capacity: number): Deck {
  const card = blankCard(sides === "mixed" ? "one-sided" : sides);
  const entry: Entry = { id: freshId(deck, card.key), cardKey: card.key, quantity: 1, pinnedPage: null };
  const added = { ...deck, cards: { ...deck.cards, [card.key]: card }, entries: [...deck.entries, entry] };
  return placeCopies(added, { entryId: entry.id, count: 1, toPage, spot }, capacity)?.deck ?? deck;
}

/** Adds copies beside the card's others, joining an entry for the same page if there is one. */
function addCopies(deck: Deck, cardKey: string, pinnedPage: number | null, count: number): Deck {
  if (count <= 0) return deck;
  const twin = deck.entries.find((e) => e.cardKey === cardKey && e.pinnedPage === pinnedPage);
  if (twin) return withQuantity(deck, twin.id, twin.quantity + count);
  const entry: Entry = { id: freshId(deck, cardKey), cardKey, quantity: count, pinnedPage };
  const after = deck.entries.findLastIndex((e) => e.cardKey === cardKey);
  const at = after === -1 ? deck.entries.length : after + 1;
  return { ...deck, entries: deck.entries.toSpliced(at, 0, entry) };
}

export function freshId(deck: Deck, cardKey: string): string {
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
  if (moving > roomOnPage(deck, pageSidesOf(deck, cardFor(deck, entry)), toPage, capacity)) return deck;
  // Added before the old copies go, so a card that moves completely keeps its place in the order.
  const added = addCopies(deck, entry.cardKey, toPage, moving);
  return withQuantity(added, entry.id, entry.quantity - moving);
}

/** A card that now goes on another kind of page is placed afresh. */
function setCheckCard(deck: Deck, cardKey: string, on: boolean, capacity: number): Deck {
  const card = cardByKey(deck, cardKey);
  if (facesOf(card)?.length !== 2 || (card.asCheckCard ?? false) === on) return deck;
  const next = { ...deck, cards: { ...deck.cards, [cardKey]: { ...card, asCheckCard: on } } };
  if (pageSidesOf(next, card) === pageSidesOf(next, cardByKey(next, cardKey))) return next;
  const copies = countCopies(deck.entries.filter((e) => e.cardKey === cardKey));
  if (staysPut(card)) {
    const others = next.entries.filter((e) => e.cardKey !== cardKey);
    return placeCustom({ ...next, entries: others }, cardKey, copies, capacity);
  }
  return placeAfresh(next, cardKey);
}

/** Lets go of the pages a card was placed on, keeping its place in the deck's order. */
function placeAfresh(deck: Deck, cardKey: string): Deck {
  const copies = countCopies(deck.entries.filter((e) => e.cardKey === cardKey));
  let placed = false;
  const entries = deck.entries.flatMap((entry): Entry[] => {
    if (entry.cardKey !== cardKey) return [entry];
    if (placed) return [];
    placed = true;
    return [{ id: entry.id, cardKey, quantity: copies, pinnedPage: null }];
  });
  return { ...deck, entries };
}

/** The card keeps its key, so a refresh still knows which card on the deck site it stands for. */
function pickVersion(deck: Deck, cardKey: string, printing: Printing): Deck {
  const card = cardByKey(deck, cardKey);
  if (!hasVersions(card)) return deck;
  const version = { status: "exact", printing } as const;
  const picked = keepChoices(card, { key: cardKey, request: card.request, version, picked: true });
  const next = { ...deck, cards: { ...deck.cards, [cardKey]: picked } };
  return pageSidesOf(deck, card) === pageSidesOf(deck, picked) ? next : placeAfresh(next, cardKey);
}

export function withPageLabels(deck: Deck, labels: readonly PageLabel[]): Deck {
  const next = { ...deck };
  if (labels.length > 0) next.pageLabels = labels;
  else delete next.pageLabels;
  return next;
}

function regroup(deck: Deck, entryIds: readonly string[], group: string | undefined, capacity: number): Deck {
  const chosen = deck.entries.filter((e) => entryIds.includes(e.id));
  const placed = new Map<string, Entry[]>();
  const before = deck.pageLabels ?? [];
  const isOld = (label: PageLabel): boolean => group !== undefined && label.group === group;
  // The pages this group had are about to go, or are left with other cards.
  const labels = before.filter((label) => !isOld(label));
  for (const sides of pageKinds(deck)) {
    const keys = new Set(
      twoSidedLast(deck, chosen).map((e) => e.cardKey).filter((key) => pageSidesOf(deck, cardByKey(deck, key)) === sides),
    );
    let page = paginate(deck, capacity, { keepEmpty: true }).filter((p) => p.sides === sides).length;
    let room = capacity;
    if (group !== undefined && keys.size > 0) {
      const copies = countCopies(chosen.filter((e) => keys.has(e.cardKey)));
      const typed = before.filter((l) => isOld(l) && l.sides === sides).sort((a, b) => a.page - b.page).map((l) => l.name);
      for (let i = 0; i < Math.ceil(copies / capacity); i += 1) {
        const name = typed[i];
        labels.push({ sides, page: page + i, ...(name && { name }), group });
      }
    }
    for (const cardKey of keys) {
      const own: Entry[] = [];
      let left = countCopies(chosen.filter((e) => e.cardKey === cardKey));
      while (left > 0) {
        if (room === 0) {
          page += 1;
          room = capacity;
        }
        const quantity = Math.min(left, room);
        const id = freshId({ ...deck, entries: [...deck.entries, ...own] }, cardKey);
        own.push({ id, cardKey, quantity, pinnedPage: page, ownSheet: true });
        left -= quantity;
        room -= quantity;
      }
      placed.set(cardKey, own);
    }
  }
  // Each card keeps its place in the deck's order, in case it is placed automatically again.
  const entries = deck.entries.flatMap((entry) => {
    if (!entryIds.includes(entry.id)) return [entry];
    const own = placed.get(entry.cardKey) ?? [];
    placed.delete(entry.cardKey);
    return own;
  });
  return withPageLabels({ ...deck, entries }, labels);
}

/** Double-faced cards after the others, so as few sheets as possible need a second side. */
export const twoSidedLast = (deck: Deck, entries: readonly Entry[]): Entry[] =>
  [...entries].sort((a, b) => Number(sidesOf(cardFor(deck, a)) === "two-sided") - Number(sidesOf(cardFor(deck, b)) === "two-sided"));

/** Two-sided pages with cards placed by hand go after the one-sided ones. The other cards fill up pages. */
function mixSides(deck: Deck, capacity: number): Deck {
  const oneSided = paginate(deck, capacity, { keepEmpty: true }).filter((p) => p.sides === "one-sided").length;
  // Custom cards are always pinned, so they would keep a page to themselves that nobody asked for.
  const fills = (e: Entry): boolean => {
    const card = cardFor(deck, e);
    return staysPut(card) && !isBlank(card) && !e.ownSheet && sidesOf(card) === "two-sided";
  };
  const entries = deck.entries.filter((e) => !fills(e)).map((e): Entry => {
    if (e.pinnedPage === null || sidesOf(cardFor(deck, e)) === "one-sided") return e;
    return { ...e, pinnedPage: oneSided + e.pinnedPage };
  });
  const labels = (deck.pageLabels ?? []).map((label): PageLabel => ({
    ...label,
    sides: "mixed",
    page: label.sides === "two-sided" ? oneSided + label.page : label.page,
  }));
  return deck.entries
    .filter(fills)
    .reduce((next, e) => placeCustom(next, e.cardKey, e.quantity, capacity), withPageLabels({ ...deck, mixSides: true, entries }, labels));
}

/** Splits each page in two. Pages that end up empty close, and names go wherever the page's cards went. */
function separateSides(deck: Deck, capacity: number): Deck {
  const pages = paginate(deck, capacity, { keepEmpty: true });
  const labels = (deck.pageLabels ?? []).flatMap((label) => {
    const kinds = new Set(pages.find((p) => p.index === label.page)?.rows.map((row) => sidesOf(row.card)));
    return [...kinds].map((sides): PageLabel => ({ ...label, sides }));
  });
  const next = withPageLabels(deck, labels);
  delete next.mixSides;
  return next;
}

function pack(deck: Deck, capacity: number): Deck {
  const keys = [...new Set(deck.entries.map((e) => e.cardKey))];
  const added = keys.filter((key) => staysPut(cardByKey(deck, key)));
  const flowing = keys
    .filter((key) => !added.includes(key))
    .reduce(placeAfresh, withPageLabels({ ...deck, entries: deck.entries.filter((e) => !added.includes(e.cardKey)) }, []));
  // Custom cards are always pinned to a page, so they go on the last ones with space.
  return added
    .filter((key) => !isBlank(cardByKey(deck, key)))
    .reduce((next, key) => placeCustom(next, key, countCopies(deck.entries.filter((e) => e.cardKey === key)), capacity), flowing);
}

/** Whether packing the deck would undo something, or save a page. */
export function canPack(deck: Deck, capacity: number): boolean {
  const arranged = printedEntries(deck).some((e) => {
    const card = cardFor(deck, e);
    return e.ownSheet || isBlank(card) || (e.pinnedPage !== null && !staysPut(card));
  });
  return arranged || paginate(changeDeck(deck, { type: "pack" }, capacity), capacity).length < paginate(deck, capacity).length;
}

/** Adds copies after everything else, so nothing already in the deck moves to make room. */
export function appendCopies(deck: Deck, cardKey: string, count: number): Deck {
  if (count <= 0) return deck;
  const last = deck.entries.at(-1);
  if (last?.cardKey === cardKey && last.pinnedPage === null) return withQuantity(deck, last.id, last.quantity + count);
  const entry: Entry = { id: freshId(deck, cardKey), cardKey, quantity: count, pinnedPage: null };
  return { ...deck, entries: [...deck.entries, entry] };
}

/** A card's entries in the order they give up copies: the last ones first, and those placed by hand after that. */
export const lastToKeep = (deck: Deck, cardKey: string): Entry[] =>
  deck.entries
    .filter((e) => e.cardKey === cardKey)
    .reverse()
    .sort((a, b) => Number(a.pinnedPage !== null) - Number(b.pinnedPage !== null));

/**
 * Changes how many copies of a card there are in all. Extra copies go at the end, and cards placed by
 * hand are left alone if possible.
 */
export function setTotalCopies(deck: Deck, cardKey: string, total: number): Deck {
  const own = lastToKeep(deck, cardKey);
  let extra = countCopies(own) - total;
  if (extra <= 0) return appendCopies(deck, cardKey, -extra);
  let next = deck;
  for (const entry of own) {
    const removed = Math.min(extra, entry.quantity);
    next = withQuantity(next, entry.id, entry.quantity - removed);
    extra -= removed;
  }
  return next;
}

/** Joins entries that sit side by side with the same card on the same page. */
export function joinNeighbours(entries: readonly Entry[]): Entry[] {
  const joined: Entry[] = [];
  for (const entry of entries) {
    const last = joined.at(-1);
    if (last?.cardKey === entry.cardKey && last.pinnedPage === entry.pinnedPage && last.ownSheet === entry.ownSheet) {
      joined[joined.length - 1] = { ...last, quantity: last.quantity + entry.quantity };
    } else joined.push(entry);
  }
  return joined;
}

/** Closes up pages that a change left with no cards, so page numbers never skip. */
export function tidy(deck: Deck, capacity: number): Deck {
  const newIndex = new Map<string, number>();
  const blanks = new Set<string>();
  for (const page of paginate(deck, capacity, { keepEmpty: true })) {
    if (page.rows.every((row) => isBlank(row.card))) {
      for (const row of page.rows) blanks.add(row.entry.id);
      continue;
    }
    const used = [...newIndex.keys()].filter((k) => k.startsWith(page.sides)).length;
    newIndex.set(`${page.sides}:${page.index}`, used);
  }
  const entries = deck.entries.filter((e) => !blanks.has(e.id)).map((entry) => {
    if (entry.pinnedPage === null) return entry;
    const pinnedPage = newIndex.get(`${pageSidesOf(deck, cardFor(deck, entry))}:${entry.pinnedPage}`) ?? null;
    return pinnedPage === entry.pinnedPage ? entry : { ...entry, pinnedPage };
  });
  const labels = (deck.pageLabels ?? []).flatMap((label): PageLabel[] => {
    const page = newIndex.get(`${label.sides}:${label.page}`);
    return page === undefined ? [] : [{ ...label, page }];
  });
  return withPageLabels({ ...deck, entries }, labels);
}
