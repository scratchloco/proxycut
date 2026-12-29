import type { CardRequest } from "../core/cards";
import type { LeftOut } from "../core/deck";

export interface RequestedCard {
  request: CardRequest;
  quantity: number;
}

/** A card somebody made on Archidekt, whose picture is on Archidekt instead of Scryfall. */
export interface RequestedCustom {
  /** The same until the card gets another picture. */
  key: string;
  name: string;
  quantity: number;
  /** Where the helper has each picture. Null if the card has none that can be loaded. */
  pictures: { front: string; back: string | null } | null;
}

/** A decklist before its cards have been looked up. */
export interface RequestedDeck {
  name: string;
  cards: RequestedCard[];
  custom?: RequestedCustom[];
  /** Groups of cards that do not count in the deck. */
  leftOut?: LeftOut[];
  /** Things the person should know, such as cards that were left out on purpose. */
  notes: string[];
}

export const plural = (count: number, one: string, many = `${one}s`): string =>
  `${count} ${count === 1 ? one : many}`;
