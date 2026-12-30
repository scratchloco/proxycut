import type { PDFImage } from "pdf-lib";
import type { Deck } from "../core/deck";
import { isBlank } from "../core/cards";
import { cutMarks, markColor } from "../core/cutMarks";
import { artKey, placeCards, sheetLabel, type PrintFile, type Side } from "../core/printPlan";
import { layOutSheet, printsCutMarks, type SheetSettings } from "../core/sheet";
import type { PrintArt } from "./cardArt";
import { addSheet, drawCard, drawCorrected, drawInk, startPdf } from "./pdfPage";

interface DeckPdfOptions {
  deck: Deck;
  file: PrintFile;
  /** Sheets in the whole deck, for the labels. */
  pageCount: number;
  settings: SheetSettings;
  /** Every picture the file needs, by `artKey`. */
  art: ReadonlyMap<string, PrintArt>;
}

export async function deckPdf({ deck, file, pageCount, settings, art }: DeckPdfOptions): Promise<Uint8Array<ArrayBuffer>> {
  const layout = layOutSheet(settings);
  const { pdf, font } = await startPdf(deck.name);
  const images = new Map<string, PDFImage>();
  for (const [key, { jpeg }] of art) images.set(key, await pdf.embedJpg(jpeg));

  for (const page of file.pages) {
    const draw = (side: Side): void => {
      const sheet = addSheet(pdf, layout);
      const drawSide = (): void => {
        const cards = placeCards(page, side, settings.columns, deck.cardBack);
        for (const card of cards) {
          if (!card.art) continue;
          const key = artKey(card.art);
          const image = images.get(key);
          const prepared = art.get(key);
          if (!image || !prepared) throw new Error(`No picture was prepared for ${key}`);
          drawCard(sheet, layout, card.slot, image, prepared.bleed);
        }
        const isFront = side === "front";
        const forHand = isFront && printsCutMarks(settings) ? cutMarks(layout, cards.filter((c) => !isBlank(c.row.card)).map((c) => c.slot), settings) : null;
        drawInk(sheet, font, layout, {
          rects: [...(isFront && settings.cutting === "cameo" ? layout.marks : []), ...(forHand?.black ?? [])],
          whiteRects: forHand?.white ?? [],
          ...(forHand && { colorRects: { rects: forHand.colored, color: markColor(settings) } }),
          texts: settings.labels ? [sheetLabel(deck, page, pageCount, side, settings)] : [],
        });
      };
      if (side === "front") drawSide();
      else drawCorrected(sheet, settings, drawSide);
    };
    draw("front");
    if (file.sides === "two-sided") draw("back");
  }
  return new Uint8Array(await pdf.save());
}
