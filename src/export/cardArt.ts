import { addBleed, hasSolidEdge, type Pixels } from "../core/bleed";
import type { CardFace } from "../core/cards";
import { checkCardPlaces, type SlotArt } from "../core/printPlan";
import { gapOf, type SheetSettings } from "../core/sheet";
import { ImportError } from "../import/errors";

/** A card picture that is ready to print. */
export interface PrintArt {
  jpeg: ArrayBuffer;
  /** How far the picture reaches past the finished card on every side, in millimetres. */
  bleed: { x: number; y: number };
}

/** Hides soft edge pixels. */
const SOLID_TRIM_MM = 0.15;
/** Some borderless scans have a thin dark line at the edge, which must not reach the bleed. */
const BORDERLESS_TRIM_MM = 0.3;
const JPEG_QUALITY = 0.95;

/** Finds the upscaled picture of a face, if there is one. */
export type FindUpscaled = (face: CardFace) => Promise<Blob | null>;

interface PrintArtOptions {
  sheet: SheetSettings;
  findUpscaled?: FindUpscaled;
  signal?: AbortSignal;
}

/** Loads the picture for a slot and gives it the bleed the sheet needs. */
export async function preparePrintArt(art: SlotArt, { sheet, findUpscaled, signal }: PrintArtOptions): Promise<PrintArt> {
  const loadPicture = async (face: CardFace): Promise<ImageBitmap> => {
    const upscaled = art.original ? null : await findUpscaled?.(face);
    return upscaled ? createImageBitmap(upscaled) : loadOriginal(face, signal);
  };
  const needed = sheet.printBleed ? Math.max(gapOf(sheet) / 2, sheet.outerBleed) : 0;
  if (art.kind === "check") {
    const pictures = await Promise.all(art.faces.map((face) => loadPicture(face)));
    return checkCard(art.faces, pictures, needed, sheet.card);
  }
  const picture = await loadPicture(art.face);
  const own = art.face.bleed ?? 0;
  if (own >= needed && own > 0) {
    // The picture's own bleed is enough, so it only needs cropping.
    const { canvas } = crop(picture, own, needed, sheet.card);
    picture.close();
    return { jpeg: await toJpeg(canvas), bleed: { x: needed, y: needed } };
  }

  const { canvas, context, perMm } = crop(picture, own, own, sheet.card);
  picture.close();
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
  const pixels: Pixels = { width: canvas.width, height: canvas.height, data: new Uint8ClampedArray(data) };
  const pad = Math.ceil((needed - own) * perMm);
  // Art that already reaches past the cut has no rounded corners or worn edges to replace.
  const radius = own > 0 ? 0 : sheet.card.cornerRadius * perMm;
  const trim = own > 0 ? 0 : SOLID_TRIM_MM * perMm;
  const solid = art.bleedStyle === "auto" ? hasSolidEdge(pixels, { radius, trim }) : art.bleedStyle === "extend";
  const result = addBleed(pixels, {
    style: solid ? "extend" : "mirror",
    pad,
    radius,
    trim: solid || own > 0 ? trim : BORDERLESS_TRIM_MM * perMm,
  });
  const bleed = {
    x: ((result.width / pixels.width) * (sheet.card.width + 2 * own) - sheet.card.width) / 2,
    y: ((result.height / pixels.height) * (sheet.card.height + 2 * own) - sheet.card.height) / 2,
  };
  canvas.width = result.width;
  canvas.height = result.height;
  context.putImageData(new ImageData(result.data, result.width, result.height), 0, 0);
  return { jpeg: await toJpeg(canvas), bleed };
}

async function loadOriginal(face: CardFace, signal?: AbortSignal): Promise<ImageBitmap> {
  const load = async (): Promise<ImageBitmap> => {
    const response = await fetch(face.printUrl, { signal: signal ?? null });
    if (!response.ok) throw new Error(`The picture answered ${response.status}`);
    return createImageBitmap(await response.blob());
  };
  try {
    // One more try, because a single dropped picture would otherwise stop a whole deck.
    return await load().catch((problem: unknown) => {
      if (signal?.aborted) throw problem;
      return load();
    });
  } catch (problem) {
    if (signal?.aborted) throw problem;
    throw new ImportError(`Could not load the art for ${face.name}. Check your connection and try again.`);
  }
}

interface Cropped {
  canvas: OffscreenCanvas;
  context: OffscreenCanvasRenderingContext2D;
  /** Pixels in a millimetre of card. */
  perMm: number;
}

/**
 * Cuts the middle out of a picture without resizing it. The picture covers the card and `own`
 * millimetres around it. The result keeps `kept` of those.
 */
function crop(picture: ImageBitmap, own: number, kept: number, card: SheetSettings["card"]): Cropped {
  const perMm = Math.min(picture.width / (card.width + 2 * own), picture.height / (card.height + 2 * own));
  const width = Math.min(picture.width, Math.round((card.width + 2 * kept) * perMm));
  const height = Math.min(picture.height, Math.round((card.height + 2 * kept) * perMm));
  const canvas = new OffscreenCanvas(width, height);
  const context = contextOf(canvas);
  context.drawImage(picture, -Math.round((picture.width - width) / 2), -Math.round((picture.height - height) / 2));
  return { canvas, context, perMm };
}

async function checkCard(
  faces: readonly CardFace[],
  pictures: readonly ImageBitmap[],
  bleed: number,
  card: SheetSettings["card"],
): Promise<PrintArt> {
  const slot = { x: bleed, y: bleed, width: card.width, height: card.height };
  const places = checkCardPlaces(slot);
  const [first] = pictures;
  const [place] = places;
  if (!first || !place) throw new Error("A check card needs two faces");
  // Keeps every pixel of the first face.
  const perMm = first.width / (card.width * place.scale);
  const canvas = new OffscreenCanvas(
    Math.round((card.width + 2 * bleed) * perMm),
    Math.round((card.height + 2 * bleed) * perMm),
  );
  const context = contextOf(canvas);
  context.fillStyle = "#000000";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingQuality = "high";
  pictures.forEach((picture, i) => {
    const at = places[i];
    if (!at) return;
    const own = faces[i]?.bleed ?? 0;
    context.save();
    context.scale(perMm, perMm);
    context.translate(at.x, at.y);
    context.rotate(Math.PI / 2);
    context.scale(at.scale, at.scale);
    context.beginPath();
    context.roundRect(-card.width / 2, -card.height / 2, card.width, card.height, card.cornerRadius);
    context.clip();
    const cover = Math.max((card.width + 2 * own) / picture.width, (card.height + 2 * own) / picture.height);
    const width = picture.width * cover;
    const height = picture.height * cover;
    context.drawImage(picture, -width / 2, -height / 2, width, height);
    picture.close();
    context.restore();
  });
  return { jpeg: await toJpeg(canvas), bleed: { x: bleed, y: bleed } };
}

const toJpeg = async (canvas: OffscreenCanvas): Promise<ArrayBuffer> =>
  (await canvas.convertToBlob({ type: "image/jpeg", quality: JPEG_QUALITY })).arrayBuffer();

function contextOf(canvas: OffscreenCanvas): OffscreenCanvasRenderingContext2D {
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("This browser cannot prepare images");
  return context;
}
