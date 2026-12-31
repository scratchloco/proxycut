import { cardName, facesOf, type CardFace, type DeckCard } from "./cards";
import type { Deck } from "./deck";
import type { Page } from "./pagination";

/** The models that can upscale art. */
export type UpscalerId = "general" | "winky";

/** Where one picture stands. `sharp` means it was already good enough to print. */
export type PictureState = "none" | "waiting" | "working" | "upscaled" | "sharp" | "failed";

/** Where a card stands, which also depends on whether the person kept its standard art. */
export type UpscaleStatus = PictureState | "original";

export type StateOf = (face: CardFace) => PictureState;

/** One status for each printed side of a card. Empty for a card without art. */
export function cardStatuses(card: DeckCard, stateOf: StateOf): UpscaleStatus[] {
  return (facesOf(card) ?? []).map((face) => (card.keepOriginal ? "original" : stateOf(face)));
}

/** Nothing is left to do for this picture. */
export const isSettled = (status: UpscaleStatus): boolean =>
  status === "upscaled" || status === "sharp" || status === "original";

export const isCardSettled = (card: DeckCard, stateOf: StateOf): boolean => cardStatuses(card, stateOf).every(isSettled);

/** A picture that will print, and a name to show for it. */
export interface DeckPicture {
  face: CardFace;
  name: string;
}

/** Every picture that will print, once each, in page order. Leaves out cards that keep their standard art. */
export function picturesToUpscale(pages: readonly Page[], cardBack: Deck["cardBack"]): DeckPicture[] {
  return picturesOf(pages.flatMap((page) => page.rows.map((row) => row.card)), cardBack);
}

export function picturesOf(cards: readonly DeckCard[], cardBack: Deck["cardBack"] = null): DeckPicture[] {
  const found = new Map<string, DeckPicture>();
  const add = (face: CardFace, name: string): void => {
    if (!found.has(face.printUrl)) found.set(face.printUrl, { face, name });
  };
  for (const card of cards) {
    if (card.keepOriginal) continue;
    for (const face of facesOf(card) ?? []) add(face, face.name || cardName(card));
  }
  if (cardBack) add(cardBack, "Card back");
  return [...found.values()];
}
