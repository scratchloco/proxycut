import { OWN, type CardFace, type DeckCard, type Faces } from "./cards";
import type { SheetSettings } from "./sheet";

export interface Picture {
  url: string;
  width: number;
  height: number;
}

/** What Scryfall's best pictures measure, about 300 dots per inch. */
const SHARP_WIDTH = 745;
const SHARP_HEIGHT = 1040;
/** Shape differences smaller than this cannot be seen once printed. */
const SHAPE_TOLERANCE = 0.01;

/** Things to know about a picture before it is printed. `bleed` is in millimetres on every side. */
export function pictureWarnings(picture: Picture, bleed: number, card: SheetSettings["card"]): string[] {
  const width = card.width + 2 * bleed;
  const height = card.height + 2 * bleed;
  const warnings: string[] = [];
  const shape = picture.width / picture.height / (width / height);
  if (Math.abs(shape - 1) > SHAPE_TOLERANCE) {
    const sides = shape > 1 ? "left and right" : "top and bottom";
    warnings.push(`The image is not card shaped, so its ${sides} edges are cropped.`);
  }
  // Pixels that land on the finished card, once the picture is scaled to cover it.
  const scale = Math.max(width / picture.width, height / picture.height);
  if (card.width / scale < SHARP_WIDTH - 1 || card.height / scale < SHARP_HEIGHT - 1) {
    warnings.push(`The image is ${picture.width} × ${picture.height} pixels, so it may look soft in print.`);
  }
  return warnings;
}

export function customCard(id: string, name: string, front: Picture, back: Picture | null, bleed: number): DeckCard {
  const face = ({ url }: Picture): CardFace => ({ name, previewUrl: url, printUrl: url, bleed });
  const faces: Faces = back ? [face(front), face(back)] : [face(front)];
  return { key: `${OWN}${id}`, request: { name }, version: { status: "custom", faces } };
}
