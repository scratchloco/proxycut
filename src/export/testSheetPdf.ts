import { layOutSheet, type SheetSettings } from "../core/sheet";
import { ART_SLOTS, drawTestSheet, withGap } from "../core/testSheet";
import type { PrintArt } from "./cardArt";
import { addSheet, drawCard, drawCorrected, drawInk, startPdf } from "./pdfPage";

/** The two-sided test sheet: rulers on both sides, and two real cards on the front. */
export async function testSheetPdf(
  settings: SheetSettings,
  art: Record<keyof typeof ART_SLOTS, PrintArt>,
): Promise<Uint8Array<ArrayBuffer>> {
  const layout = layOutSheet(withGap(settings));
  const { pdf, font } = await startPdf("DummyDeck test sheet");
  const front = addSheet(pdf, layout);
  for (const kind of ["solidBorder", "borderless"] as const) {
    drawCard(front, layout, ART_SLOTS[kind], await pdf.embedJpg(art[kind].jpeg), art[kind].bleed);
  }
  drawInk(front, font, layout, drawTestSheet(settings, "front"));

  const back = addSheet(pdf, layout);
  drawCorrected(back, settings, () => drawInk(back, font, layout, drawTestSheet(settings, "back")));
  return new Uint8Array(await pdf.save());
}
