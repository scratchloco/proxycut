import { expect, it } from "vitest";
import { changeDeck, type Deck } from "../src/core/deck";
import { paginate } from "../src/core/pagination";
import { addPrinted, makePrintList, notPrinted } from "../src/core/printed";
import { testDeck } from "./helpers";

const CAPACITY = 8;
const AT = "2026-12-29T12:00:00.000Z";

/** A test deck in which every card has art of its own. */
function deckOf(cards: Parameters<typeof testDeck>[0]): Deck {
  const deck = testDeck(cards);
  return { ...deck, cards: Object.fromEntries(Object.entries(deck.cards).map(([key, card]) => [key, withArt(card, key)])) };
}

function withArt(card: Deck["cards"][string], art: string): Deck["cards"][string] {
  if (card.version.status !== "exact") throw new Error("Not a printing");
  const face = { name: art, previewUrl: "https://cards.scryfall.io/p.jpg", printUrl: `https://cards.scryfall.io/${art}.png` };
  const faces = card.version.printing.faces.length === 2 ? ([face, face] as const) : ([face] as const);
  return { ...card, version: { status: "exact", printing: { ...card.version.printing, faces } } };
}

const copies = (deck: Deck): Record<string, number> => {
  const all: Record<string, number> = {};
  for (const { cardKey, quantity } of deck.entries) all[cardKey] = (all[cardKey] ?? 0) + quantity;
  return all;
};

it("prints only new art, extra copies and cards that switched to one side", () => {
  const deck = deckOf([
    { key: "same", quantity: 4, page: 1 },
    { key: "more", quantity: 1 },
    { key: "art", quantity: 2 },
    { key: "double", quantity: 1, twoSided: true },
  ]);
  const printed = addPrinted(undefined, paginate(deck, CAPACITY), AT, null);
  expect(notPrinted(deck, printed).entries).toEqual([]);

  let next = changeDeck(deck, { type: "set-quantity", entryId: "more/e1", quantity: 3 }, CAPACITY);
  next = changeDeck(next, { type: "check-cards", cardKeys: ["double"], on: true }, CAPACITY);
  const art = next.cards["art"];
  if (!art) throw new Error("No card");
  next = { ...next, cards: { ...next.cards, art: withArt(art, "other") } };
  expect(copies(notPrinted(next, printed))).toEqual({ more: 2, art: 2, double: 1 });
});

it("counts cards moved between pages as printed, and basic lands only when they print", () => {
  const deck = deckOf([{ key: "a", quantity: 9 }, { key: "land", quantity: 5, basic: true }]);
  const printed = addPrinted(undefined, paginate(deck, CAPACITY), AT, null);
  const moved = changeDeck(deck, { type: "move-copies", entryId: "a/e0", count: 3, toPage: 1 }, CAPACITY);
  expect(notPrinted(moved, printed).entries).toEqual([]);
  expect(copies(notPrinted({ ...moved, includeBasicLands: true }, printed))).toEqual({ land: 5 });
});

it("adds up what was printed, however often the same PDF is made", () => {
  const first = deckOf([{ key: "a", quantity: 2 }]);
  const before = addPrinted(undefined, paginate(first, CAPACITY), AT, null);
  expect(addPrinted(before, paginate(first, CAPACITY), AT, null)).toEqual(before);

  const deck = deckOf([{ key: "a", quantity: 5 }]);
  const extra = paginate(notPrinted(deck, before), CAPACITY);
  const once = addPrinted(before, extra, AT, before);
  expect(addPrinted(once, extra, AT, before)).toEqual(once);
  expect(notPrinted(deck, once).entries).toEqual([]);
});

it("packs picked copies onto as few sheets as possible, and leaves the deck alone", () => {
  const deck = deckOf([
    { key: "a", quantity: 8 },
    { key: "b", quantity: 8 },
    { key: "c", quantity: 1 },
    { key: "double", quantity: 1, twoSided: true },
  ]);
  const before = structuredClone(deck);
  const list = makePrintList(deck, new Map([["a/e0", 1], ["b/e1", 2], ["double/e3", 1]]), "list", "Fixes");
  expect(paginate(list, CAPACITY).map((p) => [p.sides, p.slots.length])).toEqual([["one-sided", 3], ["two-sided", 1]]);
  expect(Object.keys(list.cards)).toEqual(["a", "b", "double"]);
  expect(list).toMatchObject({ id: "list", name: "Fixes", source: null, isList: true });
  expect(deck).toEqual(before);
});
