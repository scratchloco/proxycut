import type { CardRequest } from "../core/cards";
import type { LeftOut } from "../core/deck";

export interface RequestedCard {
  request: CardRequest;
  quantity: number;
}

/** A decklist before its cards have been looked up. */
export interface RequestedDeck {
  name: string;
  cards: RequestedCard[];
  /** Groups of cards that do not count in the deck. */
  leftOut?: LeftOut[];
  /** Things the person should know, such as cards that were left out on purpose. */
  notes: string[];
}

export const plural = (count: number, one: string, many = `${one}s`): string =>
  `${count} ${count === 1 ? one : many}`;
