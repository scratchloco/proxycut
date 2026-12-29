import type { Deck } from "../core/deck";
import { artKey, placeCards, type PrintFile, type SlotArt } from "../core/printPlan";
import type { SheetSettings } from "../core/sheet";
import { preparePrintArt, type FindUpscaled, type PrintArt } from "./cardArt";
import { deckPdf } from "./deckPdf";

/** Pictures prepared at the same time. More would use a lot of memory for little speed. */
const AT_ONCE = 4;

interface MakeDeckPdfOptions {
  deck: Deck;
  file: PrintFile;
  pageCount: number;
  settings: SheetSettings;
  findUpscaled: FindUpscaled;
  signal: AbortSignal;
  onProgress: (done: number, total: number) => void;
}

export async function makeDeckPdf(options: MakeDeckPdfOptions): Promise<Uint8Array<ArrayBuffer>> {
  const { deck, file, settings, findUpscaled, signal, onProgress } = options;
  const wanted = new Map<string, SlotArt>();
  for (const page of file.pages) {
    for (const side of file.sides === "two-sided" ? (["front", "back"] as const) : (["front"] as const)) {
      for (const { art } of placeCards(page, side, settings.columns, deck.cardBack)) {
        if (art) wanted.set(artKey(art), art);
      }
    }
  }

  const art = new Map<string, PrintArt>();
  const queue = [...wanted];
  onProgress(0, wanted.size);
  const work = async (): Promise<void> => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const [key, slot] = next;
      signal.throwIfAborted();
      art.set(key, await preparePrintArt(slot, { sheet: settings, findUpscaled, signal }));
      onProgress(art.size, wanted.size);
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  signal.throwIfAborted();
  return deckPdf({ ...options, art });
}
