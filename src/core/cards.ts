/** What the app knows about cards, whatever they were imported from. */

import type { BleedStyle } from "./bleed";

export interface CardFace {
  name: string;
  /** Screen-sized art, for the preview. */
  previewUrl: string;
  /** The sharpest art Scryfall has, for printing. */
  printUrl: string;
  /** Bleed the picture already has on every side, in millimetres. Scryfall's pictures have none. */
  bleed?: number;
}

/** One face, or a front and a back that are printed on two sides. */
export type Faces = readonly [CardFace] | readonly [CardFace, CardFace];

/** What kind of card a printing is, for putting cards of one kind together. */
export interface CardTraits {
  /** The front's, such as "Legendary Creature — Elf". */
  typeLine: string;
  fullArt: boolean;
}

/** One exact printing of a card. Never swapped for another without the person asking. */
export interface Printing {
  scryfallId: string;
  name: string;
  setCode: string;
  setName: string;
  collectorNumber: string;
  scryfallUrl: string;
  borderColor: string;
  lowResolution: boolean;
  isBasicLand: boolean;
  /** Decks saved by an earlier version do not have these until they are looked up. */
  traits?: CardTraits;
  faces: Faces;
}

/** What the decklist asked for. */
export interface CardRequest {
  name: string;
  scryfallId?: string;
  setCode?: string;
  collectorNumber?: string;
}

export type CardVersion =
  /** The exact printing the decklist named. */
  | { status: "exact"; printing: Printing }
  /** The list did not name a printing, so this is Scryfall's pick until the person agrees. */
  | { status: "unconfirmed"; printing: Printing }
  /** The person's own picture. It has no printing, and a refresh never touches it. */
  | { status: "custom"; faces: Faces }
  /** Nothing matched. The slot stays empty. */
  | { status: "missing"; reason: string }
  /** Not a card, but a slot that is left empty on purpose. */
  | { status: "blank"; sides: Sides };

export interface DeckCard {
  key: string;
  request: CardRequest;
  version: CardVersion;
  /** The version was picked here, so a refresh keeps it unless the person says otherwise. */
  picked?: boolean;
  /** Prints both faces small on one side, so the sheet needs no second feed. */
  asCheckCard?: boolean;
  /** How to fill the bleed. Left out, the app decides from the card's border. */
  bleedStyle?: BleedStyle;
  /** Prints the standard art, even if there is an upscaled picture. */
  keepOriginal?: boolean;
}

export type Sides = "one-sided" | "two-sided";

/** Which cards a page takes. Pages are counted among others of the same kind. */
export type PageSides = Sides | "mixed";

export function printingOf(card: DeckCard): Printing | null {
  return "printing" in card.version ? card.version.printing : null;
}

/** Scryfall only has a poor scan of this version. */
export const isBlurry = (card: DeckCard): boolean => printingOf(card)?.lowResolution === true;

export const isCustom = (card: DeckCard): boolean => card.version.status === "custom";

export const isBlank = (card: DeckCard): boolean => card.version.status === "blank";

/** Keys of cards that did not come with the deck, so a refresh never touches them. */
export const ADDED = "added/";
export const OWN = "custom/";
/** Keys of cards that somebody made on Archidekt. */
export const MADE_ON_ARCHIDEKT = "archidekt/";

/** Blank slots and cards added from a file stay on their page, whatever happens to the rest of the deck. */
export const staysPut = (card: DeckCard): boolean => isBlank(card) || card.key.startsWith(OWN);

/** Whether Scryfall could have other versions of this card. */
export const hasVersions = (card: DeckCard): boolean =>
  !isCustom(card) && !isBlank(card) && !card.key.startsWith(MADE_ON_ARCHIDEKT);

export function facesOf(card: DeckCard): Faces | null {
  return card.version.status === "custom" ? card.version.faces : (printingOf(card)?.faces ?? null);
}

export function sidesOf(card: DeckCard): Sides {
  if (card.version.status === "blank") return card.version.sides;
  return facesOf(card)?.length === 2 && !card.asCheckCard ? "two-sided" : "one-sided";
}

const artOf = (card: DeckCard | undefined): string => (card && facesOf(card)?.map((f) => f.printUrl).join(" ")) ?? "";

/** Gives a card the print choices the person made for the one it replaces. */
export function keepChoices(from: DeckCard | undefined, to: DeckCard): DeckCard {
  return {
    ...to,
    ...(from?.asCheckCard && facesOf(to)?.length === 2 && { asCheckCard: true }),
    // This choice was about one picture, so new art starts afresh.
    ...(from?.keepOriginal && artOf(from) === artOf(to) && { keepOriginal: true }),
    ...(from?.bleedStyle && { bleedStyle: from.bleedStyle }),
  };
}

/** A slot to leave empty, on pages with this many sides. */
export const blankCard = (sides: Sides): DeckCard => ({
  key: `blank/${sides}`,
  request: { name: "Blank slot" },
  version: { status: "blank", sides },
});

export function cardName(card: DeckCard): string {
  return printingOf(card)?.name ?? card.request.name;
}
