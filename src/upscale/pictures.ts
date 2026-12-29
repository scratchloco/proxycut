import { addBleed, type Pixels } from "../core/bleed";
import type { CardFace } from "../core/cards";
import type { SheetSettings } from "../core/sheet";
import { ImportError } from "../import/errors";
import { SCALE } from "./engine";

/** Dots per millimeter from which a picture prints sharp by itself. About 550 dots per inch. */
const SHARP_ENOUGH = 21.6;
const JPEG_QUALITY = 0.95;

type CardSize = SheetSettings["card"];

/** Loads the original art of a card. */
export async function loadOriginal(face: CardFace, signal: AbortSignal): Promise<Blob> {
  try {
    const response = await fetch(face.printUrl, { signal });
    if (!response.ok) throw new Error(`The picture answered ${response.status}`);
    return await response.blob();
  } catch (problem) {
    if (signal.aborted) throw problem;
    throw new ImportError(`Could not load the art for ${face.name}. Check your connection and try again.`);
  }
}

const dotsPerMm = (width: number, face: CardFace, card: CardSize): number => width / (card.width + 2 * (face.bleed ?? 0));

/** The art ready to upscale, or null if it is already sharp enough. */
export async function readyToUpscale(original: Blob, face: CardFace, card: CardSize): Promise<Pixels | null> {
  const picture = await createImageBitmap(original);
  const perMm = dotsPerMm(picture.width, face, card);
  if (perMm >= SHARP_ENOUGH) {
    picture.close();
    return null;
  }
  return drawFilled(picture, picture.width, picture.height, face, perMm * card.cornerRadius);
}

/** Uses a picture that was upscaled in another app. Null if its shape does not match the original. */
export async function fromOtherApp(upscaled: Blob, original: Blob, face: CardFace, card: CardSize): Promise<Blob | null> {
  const [larger, before] = await Promise.all([createImageBitmap(upscaled), createImageBitmap(original)]);
  const { width, height } = before;
  before.close();
  if (Math.abs(larger.width / larger.height / (width / height) - 1) > 0.02 || larger.width < width) {
    larger.close();
    return null;
  }
  // More detail than the printer can use would only make the files slow.
  const scale = Math.min(larger.width / width, SCALE);
  const finalWidth = Math.round(width * scale);
  const pixels = drawFilled(
    larger,
    finalWidth,
    Math.round(height * scale),
    face,
    dotsPerMm(finalWidth, face, card) * card.cornerRadius,
  );
  return toJpeg(pixels);
}

export async function toJpeg({ width, height, data }: Pixels): Promise<Blob> {
  const { canvas, context } = newCanvas(width, height);
  context.putImageData(new ImageData(data, width, height), 0, 0);
  return canvas.convertToBlob({ type: "image/jpeg", quality: JPEG_QUALITY });
}

/** Reads a picture's pixels, with the see-through corners filled in, because JPEG cannot store those. */
function drawFilled(picture: ImageBitmap, width: number, height: number, face: CardFace, radius: number): Pixels {
  const { context } = newCanvas(width, height);
  context.imageSmoothingQuality = "high";
  context.drawImage(picture, 0, 0, width, height);
  picture.close();
  const { data } = context.getImageData(0, 0, width, height);
  const pixels: Pixels = { width, height, data: new Uint8ClampedArray(data) };
  // Art that reaches past the cut has square corners.
  return face.bleed ? pixels : addBleed(pixels, { style: "extend", pad: 0, radius, trim: 0 });
}

function newCanvas(width: number, height: number) {
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("This browser cannot prepare images");
  return { canvas, context };
}
