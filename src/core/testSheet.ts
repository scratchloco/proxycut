import { cutMarks } from "./cutMarks";
import type { Drawing } from "./drawing";
import { labelPlace } from "./printPlan";
import { backSlot, layOutSheet, LETTER_SHEET, printsCutMarks, type Rect, type SheetSettings } from "./sheet";

/** Slots on the front that show real cards instead of rulers, to compare the two kinds of bleed. */
export const ART_SLOTS = { solidBorder: 1, borderless: 2 } as const;

/** Where each ruler bar ends, in millimetres outside the ideal cut. Minus is inside the card. */
export const RULER_STEPS = [-0.75, -0.5, -0.25, 0, 0.25, 0.5] as const;

const BAR = { width: 3, depth: 3, spacing: 7 };

/** The rulers reach past each card, so the test sheet always has a gap. */
export const withGap = (settings: SheetSettings): SheetSettings => ({ ...settings, touching: false });

export function drawTestSheet(settings: SheetSettings, side: "front" | "back"): Drawing {
  const spaced = withGap(settings);
  const layout = layOutSheet(spaced);
  const drawing: Drawing = { rects: [], texts: [] };
  // The usual marks, whatever this sheet has, so that the rulers stay readable.
  const marked: SheetSettings = { ...spaced, cutMarkLook: { ...LETTER_SHEET.cutMarkLook, ...(side === "back" && { style: "none" }) } };
  if (printsCutMarks(marked)) {
    const { black, white } = cutMarks(layout, layout.slots.map((_, i) => i), marked);
    drawing.rects.push(...black);
    drawing.whiteRects = white;
  } else if (side === "front") drawing.rects.push(...layout.marks);

  const artSlots: readonly number[] = Object.values(ART_SLOTS);
  layout.slots.forEach((_, card) => {
    if (side === "front" && artSlots.includes(card)) return;
    const slot = layout.slots[side === "front" ? card : backSlot(card, settings.columns)];
    if (slot) drawRulerCard(drawing, slot, card + 1, side);
  });

  drawing.texts.push({
    ...labelPlace(marked),
    value:
      side === "front"
        ? "DummyDeck test sheet, front. Print at 100%."
        : "DummyDeck test sheet, back. Each number should sit behind the same number on the front, the same way up.",
  });
  return drawing;
}

function drawRulerCard({ rects, texts }: Drawing, slot: Rect, number: number, side: string): void {
  const middle = { x: slot.x + slot.width / 2, y: slot.y + slot.height / 2 };
  const right = slot.x + slot.width;
  const bottom = slot.y + slot.height;
  RULER_STEPS.forEach((step, i) => {
    const along = (i - (RULER_STEPS.length - 1) / 2) * BAR.spacing;
    const across = { x: middle.x + along - BAR.width / 2, width: BAR.width, height: BAR.depth + step };
    const down = { y: middle.y + along - BAR.width / 2, height: BAR.width, width: BAR.depth + step };
    rects.push(
      { ...across, y: slot.y - step },
      { ...across, y: bottom - BAR.depth },
      { ...down, x: slot.x - step },
      { ...down, x: right - BAR.depth },
    );
    const label = { size: 2.2, value: String(step) };
    texts.push(
      { ...label, x: middle.x + along, y: slot.y + BAR.depth + 2.6 },
      { ...label, x: middle.x + along, y: bottom - BAR.depth - 1.2 },
      { ...label, x: slot.x + BAR.depth + 3, y: middle.y + along + 0.8 },
      { ...label, x: right - BAR.depth - 3, y: middle.y + along + 0.8 },
    );
  });

  // Two lines of known length, to check that the printer did not resize the page.
  const corner = { x: slot.x + 12, y: slot.y + 74 };
  rects.push(
    { x: corner.x, y: corner.y, width: 40, height: 0.25 },
    { x: corner.x, y: corner.y - 60, width: 0.25, height: 60 },
  );
  texts.push(
    { x: middle.x, y: corner.y - 1.5, size: 2.6, value: "Lines are 40 mm and 60 mm" },
    { x: middle.x, y: middle.y + 4, size: 16, value: String(number) },
    { x: middle.x, y: middle.y + 11, size: 4, value: side.toUpperCase() },
    { x: middle.x, y: slot.y + 13, size: 3, value: "TOP" },
  );
}
