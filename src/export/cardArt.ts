import { addBleed } from "../core/bleed";
import type { CardFace, Printing } from "../core/cards";
import type { SheetSettings } from "../core/sheet";
import { ImportError } from "../import/errors";

/** A card picture that is ready to print. */
export interface PrintArt {
  png: ArrayBuffer;
  /** How far the picture reaches past the finished card on every side, in millimetres. */
  bleed: { x: number; y: number };
}

/** Hides soft edge pixels. */
const SOLID_TRIM_MM = 0.15;
/** Some borderless scans have a thin dark line at the edge, which must not reach the bleed. */
const BORDERLESS_TRIM_MM = 0.3;

export async function loadPrintArt(printing: Printing, face: CardFace, sheet: SheetSettings): Promise<PrintArt> {
  const response = await fetch(face.printUrl).catch(() => null);
  if (!response?.ok) throw new ImportError(`Could not load the art for ${face.name} from Scryfall. Try again.`);
  const bitmap = await createImageBitmap(await response.blob());
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  const context = contextOf(canvas);
  context.drawImage(bitmap, 0, 0);
  const pixels = context.getImageData(0, 0, bitmap.width, bitmap.height);

  const perMm = bitmap.width / sheet.card.width;
  const pad = Math.ceil(Math.max(sheet.gap / 2, sheet.outerBleed) * perMm);
  const borderless = printing.borderColor === "borderless";
  const withBleed = addBleed(
    { width: pixels.width, height: pixels.height, data: new Uint8ClampedArray(pixels.data) },
    {
      style: borderless ? "mirror" : "extend",
      pad,
      radius: sheet.card.cornerRadius * perMm,
      trim: (borderless ? BORDERLESS_TRIM_MM : SOLID_TRIM_MM) * perMm,
    },
  );
  canvas.width = withBleed.width;
  canvas.height = withBleed.height;
  context.putImageData(new ImageData(withBleed.data, withBleed.width, withBleed.height), 0, 0);
  const png = await (await canvas.convertToBlob({ type: "image/png" })).arrayBuffer();
  return { png, bleed: { x: pad / perMm, y: (pad * sheet.card.height) / bitmap.height } };
}

function contextOf(canvas: OffscreenCanvas): OffscreenCanvasRenderingContext2D {
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("This browser cannot prepare images");
  return context;
}
