import {
  clip,
  concatTransformationMatrix,
  endPath,
  PDFDocument,
  popGraphicsState,
  PrintScaling,
  pushGraphicsState,
  rectangle,
  StandardFonts,
  type PDFFont,
  type PDFPage,
} from "pdf-lib";
import { layOutSheet, type SheetSettings } from "../core/sheet";
import { ART_SLOTS, drawTestSheet, type Drawing } from "../core/testSheet";
import type { PrintArt } from "./cardArt";

const POINTS_PER_MM = 72 / 25.4;
const pt = (mm: number): number => mm * POINTS_PER_MM;

/** The two-sided test sheet: rulers on both sides, and two real cards on the front. */
export async function testSheetPdf(
  settings: SheetSettings,
  art: Record<keyof typeof ART_SLOTS, PrintArt>,
): Promise<Uint8Array<ArrayBuffer>> {
  const layout = layOutSheet(settings);
  const pdf = await PDFDocument.create();
  pdf.setTitle("ProxyMoxy test sheet");
  // Tells PDF viewers not to shrink the page when printing.
  pdf.catalog.getOrCreateViewerPreferences().setPrintScaling(PrintScaling.None);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const size: [number, number] = [pt(layout.paper.width), pt(layout.paper.height)];

  const front = pdf.addPage(size);
  for (const kind of ["solidBorder", "borderless"] as const) {
    const slot = layout.slots[ART_SLOTS[kind]];
    const bleed = layout.bleeds[ART_SLOTS[kind]];
    if (!slot || !bleed) continue;
    const { png, bleed: extra } = art[kind];
    const image = await pdf.embedPng(png);
    front.pushOperators(
      pushGraphicsState(),
      rectangle(pt(bleed.x), pt(layout.paper.height - bleed.y - bleed.height), pt(bleed.width), pt(bleed.height)),
      clip(),
      endPath(),
    );
    front.drawImage(image, {
      x: pt(slot.x - extra.x),
      y: pt(layout.paper.height - slot.y - slot.height - extra.y),
      width: pt(slot.width + 2 * extra.x),
      height: pt(slot.height + 2 * extra.y),
    });
    front.pushOperators(popGraphicsState());
  }
  draw(front, font, layout.paper.height, drawTestSheet(settings, "front"));

  const back = pdf.addPage(size);
  back.pushOperators(pushGraphicsState(), backCorrection(settings));
  draw(back, font, layout.paper.height, drawTestSheet(settings, "back"));
  back.pushOperators(popGraphicsState());
  return new Uint8Array(await pdf.save());
}

/** Turns the back page around its middle, then slides it. PDF measures up, so down is minus. */
function backCorrection({ back, paper }: SheetSettings) {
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

function draw(page: PDFPage, font: PDFFont, paperHeight: number, { rects, texts }: Drawing): void {
  for (const { x, y, width, height } of rects) {
    page.drawRectangle({ x: pt(x), y: pt(paperHeight - y - height), width: pt(width), height: pt(height) });
  }
  for (const { x, y, size, value } of texts) {
    const points = pt(size);
    page.drawText(value, {
      x: pt(x) - font.widthOfTextAtSize(value, points) / 2,
      y: pt(paperHeight - y),
      size: points,
      font,
    });
  }
}
