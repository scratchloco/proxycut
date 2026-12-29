/** What the app knows about cards, whatever they were imported from. */

export interface CardFace {
  name: string;
  /** Screen-sized art, for the preview. */
  previewUrl: string;
  /** The sharpest art Scryfall has, for printing. */
  printUrl: string;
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
  /** One face, or a front and a back that are printed on two sides. */
  faces: readonly [CardFace] | readonly [CardFace, CardFace];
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
  /** Nothing matched. The slot stays empty. */
  | { status: "missing"; reason: string };

export interface DeckCard {
  key: string;
  request: CardRequest;
  version: CardVersion;
}

export type Sides = "one-sided" | "two-sided";

export function printingOf(card: DeckCard): Printing | null {
  return card.version.status === "missing" ? null : card.version.printing;
}

export function sidesOf(card: DeckCard): Sides {
  return printingOf(card)?.faces.length === 2 ? "two-sided" : "one-sided";
}

export function cardName(card: DeckCard): string {
  return printingOf(card)?.name ?? card.request.name;
}
