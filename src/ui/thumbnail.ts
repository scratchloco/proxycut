import type { CardFace } from "../core/cards";
import type { SheetSettings } from "../core/sheet";

/** Three times the size it is shown at, for sharp screens. */
const WIDTH = 219;

/** Draws a small copy of a card as it will be cut. Null if this browser cannot. */
export async function makeThumb(face: CardFace, card: SheetSettings["card"]): Promise<string | null> {
  try {
    const image = new Image();
    image.src = face.printUrl;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = WIDTH;
    canvas.height = Math.round((WIDTH * card.height) / card.width);
    const context = canvas.getContext("2d");
    if (!context) return null;
    // Covers the card and its bleed, as the print does.
    const bleed = face.bleed ?? 0;
    const perMm = WIDTH / card.width;
    const scale =
      perMm * Math.max((card.width + 2 * bleed) / image.naturalWidth, (card.height + 2 * bleed) / image.naturalHeight);
    const width = image.naturalWidth * scale;
    const height = image.naturalHeight * scale;
    // JPEG has no transparency, which would otherwise turn black.
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingQuality = "high";
    context.drawImage(image, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
    const address = canvas.toDataURL("image/jpeg", 0.8);
    return address.startsWith("data:image/jpeg") ? address : null;
  } catch (problem) {
    console.error(problem);
    return null;
  }
}
