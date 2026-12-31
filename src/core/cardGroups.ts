import { printingOf, type CardTraits, type DeckCard, type PageSides, type Printing } from "./cards";
import { cardFor, countCopies, pageKinds, pageSidesOf, printedEntries, type Deck, type Entry } from "./deck";

/** Cards of one kind, which can be put on pages of their own. */
export interface CardGroup {
  name: string;
  entries: readonly Entry[];
  copies: number;
  /** How many pages these cards fill by themselves. */
  pages: number;
}

/**
 * The first match is a card's one type, so an artifact creature counts as a creature, and grouping
 * artifacts later does not take it off the creature pages.
 */
const TYPES: readonly (readonly [name: string, words: RegExp])[] = [
  ["Tokens and extras", /^(Token|Emblem|Dungeon|Card)\b/],
  ["Basic lands", /\bBasic\b.*\bLand\b/],
  ["Nonbasic lands", /\bLand\b/],
  ["Creatures", /\bCreature\b/],
  ["Planeswalkers", /\bPlaneswalker\b/],
  ["Battles", /\bBattle\b/],
  ["Instants", /\bInstant\b/],
  ["Sorceries", /\bSorcery\b/],
  ["Artifacts", /\bArtifact\b/],
  ["Enchantments", /\bEnchantment\b/],
];

const ART: readonly (readonly [name: string, has: (printing: Printing) => boolean])[] = [
  ["Full art", (printing) => printing.traits?.fullArt === true],
  ["Borderless", (printing) => printing.borderColor === "borderless"],
];

const typeOf = (card: DeckCard): string | undefined => {
  const typeLine = printingOf(card)?.traits?.typeLine;
  return typeLine === undefined ? undefined : TYPES.find(([, words]) => words.test(typeLine))?.[0];
};

/** The kinds of cards on the pages, by type and by art. Kinds the deck has none of are left out. */
export function cardGroups(deck: Deck, capacity: number): { types: CardGroup[]; art: CardGroup[] } {
  const printed = printedEntries(deck);
  const group = (name: string, belongs: (card: DeckCard) => boolean): CardGroup[] => {
    const entries = printed.filter((e) => belongs(cardFor(deck, e)));
    const on = (sides: PageSides): number => countCopies(entries.filter((e) => pageSidesOf(deck, cardFor(deck, e)) === sides));
    const pages = pageKinds(deck).reduce((sum, sides) => sum + Math.ceil(on(sides) / capacity), 0);
    return entries.length > 0 ? [{ name, entries, copies: countCopies(entries), pages }] : [];
  };
  return {
    types: TYPES.flatMap(([name]) => group(name, (card) => typeOf(card) === name)),
    art: ART.flatMap(([name, has]) =>
      group(name, (card) => {
        const printing = printingOf(card);
        return printing !== null && has(printing);
      }),
    ),
  };
}

/** Scryfall ids of cards that were saved before ProxyMoxy kept their traits. */
export const withoutTraits = (deck: Deck): string[] => [
  ...new Set(
    printedEntries(deck).flatMap((e) => {
      const printing = printingOf(cardFor(deck, e));
      return printing && !printing.traits ? [printing.scryfallId] : [];
    }),
  ),
];

/** Fills in what was looked up for older cards. Nothing on the pages changes. */
export function withTraits(deck: Deck, found: ReadonlyMap<string, CardTraits>): Deck {
  const cards = Object.fromEntries(
    Object.entries(deck.cards).map(([key, card]): [string, DeckCard] => {
      const { version } = card;
      if (!("printing" in version) || version.printing.traits) return [key, card];
      const traits = found.get(version.printing.scryfallId);
      return [key, traits ? { ...card, version: { ...version, printing: { ...version.printing, traits } } } : card];
    }),
  );
  return { ...deck, cards };
}
