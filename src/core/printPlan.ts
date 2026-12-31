import type { BleedStyle } from "./bleed";
import { facesOf, printingOf, sidesOf, type CardFace, type DeckCard } from "./cards";
import type { Deck } from "./deck";
import type { Drawing } from "./drawing";
import { marginLines } from "./cutMarks";
import { hasOwnBacks, type Page, type PageRow } from "./pagination";
import { backSlot, isPortrait, layOutSheet, printsCutMarks, type Rect, type SheetSettings } from "./sheet";

/**
 * What goes in one slot. The preview and the print files both draw from this. `original` prints the
 * standard art, even if there is an upscaled picture.
 */
export type SlotArt =
  | { kind: "face"; face: CardFace; bleedStyle: BleedStyle | "auto"; original: boolean }
  /** Both faces of a card, small, on one side. */
  | { kind: "check"; faces: readonly [CardFace, CardFace]; original: boolean };

export interface PlacedCard {
  row: PageRow;
  slot: number;
  /** Null when the slot prints empty. */
  art: SlotArt | null;
}

export type Side = "front" | "back";

/** Where each card on a page goes, and what it shows, on one side of the sheet. */
export function placeCards(page: Page, side: Side, columns: number, cardBack: CardFace | null): PlacedCard[] {
  // On the back, each card sits behind its own front once the sheet is turned over.
  return page.slots.map((row, i) => ({
    row,
    slot: side === "front" ? i : backSlot(i, columns),
    art: side === "front" ? frontArt(row.card) : backArt(row.card, cardBack),
  }));
}

function frontArt(card: DeckCard): SlotArt | null {
  const faces = facesOf(card);
  if (!faces) return null;
  return card.asCheckCard && faces.length === 2 ? { kind: "check", faces, original: card.keepOriginal ?? false } : faceArt(card, faces[0]);
}

function backArt(card: DeckCard, cardBack: CardFace | null): SlotArt | null {
  const faces = facesOf(card);
  if (!faces) return null;
  if (sidesOf(card) === "two-sided" && faces[1]) return faceArt(card, faces[1]);
  return cardBack && { kind: "face", face: cardBack, bleedStyle: "auto", original: false };
}

const faceArt = (card: DeckCard, face: CardFace): SlotArt => ({
  kind: "face",
  face,
  bleedStyle: card.bleedStyle ?? (printingOf(card)?.borderColor === "borderless" ? "mirror" : "auto"),
  original: card.keepOriginal ?? false,
});

/** The same for every slot that prints the same picture, so each one is only prepared once. */
export function artKey(art: SlotArt): string {
  const key = art.kind === "face" ? `${art.bleedStyle} ${art.face.printUrl}` : `check ${art.faces.map((f) => f.printUrl).join(" ")}`;
  return art.original ? `original ${key}` : key;
}

/** How each face sits on a check card: turned a quarter to the right and shrunk, front face on top. */
export function checkCardPlaces(card: Rect): { x: number; y: number; scale: number }[] {
  const margin = 2;
  const scale = (card.height - 3 * margin) / 2 / card.width;
  const reach = (card.width * scale) / 2 + margin / 2;
  const x = card.x + card.width / 2;
  const y = card.y + card.height / 2;
  return [
    { x, y: y - reach, scale },
    { x, y: y + reach, scale },
  ];
}

/** What follows the number of a page that prints on both sides, so its front and back read as a pair. */
export const SIDE_LETTERS: Record<Side, string> = { front: "F", back: "B" };

export const hasBack = (page: Page, cardBack: CardFace | null): boolean => cardBack !== null || hasOwnBacks(page);

export interface PrintFile {
  sides: "one-sided" | "two-sided";
  pages: Page[];
}

/** One file for sheets fed once and one for sheets fed twice, leaving out a file with no pages. */
export function printFiles(pages: readonly Page[], cardBack: CardFace | null): PrintFile[] {
  const fedTwice = (page: Page): boolean => hasBack(page, cardBack);
  const files: PrintFile[] = [
    { sides: "one-sided", pages: pages.filter((p) => !fedTwice(p)) },
    { sides: "two-sided", pages: pages.filter(fedTwice) },
  ];
  return files.filter((file) => file.pages.length > 0);
}

const LONGEST_NAME = 70;

/** "3" for a page with one side. "3F" and "3B" for the two sides of a page with a back. */
export const pageName = (page: Page, side: Side, cardBack: CardFace | null): string =>
  `${page.number}${hasBack(page, cardBack) ? SIDE_LETTERS[side] : ""}`;

/**
 * Where words go in the margin: at the bottom, between the marks, on whichever side of the lines for
 * cutting by hand has room. Portrait sheets only have room up the left side, where the words fit
 * between the lines for two rows.
 */
export function labelPlace(sheet: SheetSettings): Omit<Drawing["texts"][number], "value"> {
  const { width, height } = sheet.paper;
  if (isPortrait(sheet)) {
    return { x: 10.6, y: height / 2, size: 3, turned: true, ...(printsCutMarks(sheet) && { longest: sheet.card.height - 4 }) };
  }
  const place = { x: width / 2, size: 3 };
  if (!printsCutMarks(sheet)) return { ...place, y: height - 7 };
  const { at, size } = marginLines(layOutSheet(sheet), sheet).ends;
  return { ...place, y: height - (at >= 8 ? 5 : Math.max(12, at + size + 1)) };
}

/** The deck name and page number. */
export function sheetLabel(deck: Deck, page: Page, pageCount: number, side: Side, sheet: SheetSettings): Drawing["texts"][number] {
  const name = deck.name.length > LONGEST_NAME ? `${deck.name.slice(0, LONGEST_NAME).trimEnd()}...` : deck.name;
  return {
    ...labelPlace(sheet),
    value: `${name}, page ${pageName(page, side, deck.cardBack)} of ${pageCount}`,
  };
}
