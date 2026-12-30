import {
  clip,
  concatTransformationMatrix,
  degrees,
  endPath,
  PDFDocument,
  popGraphicsState,
  PrintScaling,
  pushGraphicsState,
  rectangle,
  StandardFonts,
  rgb,
  type PDFFont,
  type PDFImage,
  type PDFPage,
  type RGB,
} from "pdf-lib";
import type { Drawing } from "../core/drawing";
import { backOf, type Rect, type SheetLayout, type SheetSettings } from "../core/sheet";
import type { PrintArt } from "./cardArt";

const POINTS_PER_MM = 72 / 25.4;
const pt = (mm: number): number => mm * POINTS_PER_MM;

export async function startPdf(title: string): Promise<{ pdf: PDFDocument; font: PDFFont }> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(title);
  // Tells PDF viewers not to shrink the page when printing.
  pdf.catalog.getOrCreateViewerPreferences().setPrintScaling(PrintScaling.None);
  return { pdf, font: await pdf.embedFont(StandardFonts.Helvetica) };
}

export const addSheet = (pdf: PDFDocument, { paper }: SheetLayout): PDFPage =>
  pdf.addPage([pt(paper.width), pt(paper.height)]);

/** Draws a back page, moved to line up with its front. */
export function drawCorrected(page: PDFPage, settings: SheetSettings, draw: () => void): void {
  page.pushOperators(pushGraphicsState(), backCorrection(settings));
  draw();
  page.pushOperators(popGraphicsState());
}

/** Turns the back page around its middle, then slides it. PDF measures up, so down is minus. */
function backCorrection(settings: SheetSettings) {
  const { paper } = settings;
  const back = backOf(settings);
  const angle = (-back.clockwiseDegrees * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const middle = { x: pt(paper.width / 2), y: pt(paper.height / 2) };
  return concatTransformationMatrix(
    cos,
    sin,
    -sin,
    cos,
    middle.x - cos * middle.x + sin * middle.y + pt(back.right),
    middle.y - sin * middle.x - cos * middle.y - pt(back.down),
  );
}

/** Draws a card and its bleed, cut off where the neighbouring card's bleed begins. */
export function drawCard(page: PDFPage, layout: SheetLayout, index: number, image: PDFImage, extra: PrintArt["bleed"]): void {
  const slot = layout.slots[index];
  const bleed = layout.bleeds[index];
  if (!slot || !bleed) throw new Error(`The sheet has no slot ${index}`);
  const { height } = layout.paper;
  page.pushOperators(
    pushGraphicsState(),
    rectangle(pt(bleed.x), pt(height - bleed.y - bleed.height), pt(bleed.width), pt(bleed.height)),
    clip(),
    endPath(),
  );
  page.drawImage(image, {
    x: pt(slot.x - extra.x),
    y: pt(height - slot.y - slot.height - extra.y),
    width: pt(slot.width + 2 * extra.x),
    height: pt(slot.height + 2 * extra.y),
  });
  page.pushOperators(popGraphicsState());
}

export function drawInk(page: PDFPage, font: PDFFont, { paper }: SheetLayout, { rects, whiteRects = [], colorRects, texts }: Drawing): void {
  const draw = (shapes: readonly Rect[], color: RGB): void => {
    for (const { x, y, width, height } of shapes) {
      page.drawRectangle({ x: pt(x), y: pt(paper.height - y - height), width: pt(width), height: pt(height), color });
    }
  };
  draw(rects, rgb(0, 0, 0));
  draw(whiteRects, rgb(1, 1, 1));
  if (colorRects) {
    const [red, green, blue] = colorRects.color;
    draw(colorRects.rects, rgb(red / 255, green / 255, blue / 255));
  }
  const known = new Set(font.getCharacterSet());
  for (const { x, y, size, value, turned = false, longest = Infinity } of texts) {
    // The built-in font only has Western letters. Others, such as emoji, would stop the export.
    const text = [...value].filter((letter) => known.has(letter.codePointAt(0) ?? -1)).join("");
    const points = pt(size) * Math.min(1, pt(longest) / Math.max(1, font.widthOfTextAtSize(text, pt(size))));
    const half = font.widthOfTextAtSize(text, points) / 2;
    page.drawText(text, {
      x: pt(x) - (turned ? 0 : half),
      y: pt(paper.height - y) - (turned ? half : 0),
      rotate: degrees(turned ? 90 : 0),
      size: points,
      font,
    });
  }
}
