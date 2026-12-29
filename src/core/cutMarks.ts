import type { Rect, SheetLayout, SheetSettings } from "./sheet";

/** Marks for cutting by hand. The white parts keep them visible on dark art. */
export interface CutMarks {
  black: Rect[];
  white: Rect[];
}

/** All in millimetres. */
const THICKNESS = 0.2;
/** Lines in the margin run between these distances from the paper's edge. Most printers cannot reach further out. */
const MARGIN = { from: 4, to: 8 };
/** Beside each corner of a card, in parts that take turns being black and white. */
const DASH = 1;
const DASHES = 4;
/** Kept free of lines around each Cameo mark, so that the sensor cannot take a line for part of one. */
const CLEAR = 15;
/** Kept free between the lines and the path from one Cameo mark to the next. */
const CLEAR_OF_PATH = 2;

/**
 * Marks both edges of every gap, because each gap needs two cuts. Every mark sits just outside a
 * card with its inner side on the cut, so a clean cut leaves nothing of it on the card. Lines in the
 * margin show each cut from both ends of the paper, except beside the Cameo's marks.
 */
export function cutMarks(layout: SheetLayout, used: readonly number[], settings: SheetSettings): CutMarks {
  const marks: CutMarks = { black: [], white: [] };
  const { paper } = layout;
  const lines = new Map<string, Rect>();
  const reach = settings.cameoMarks ? Math.min(MARGIN.to, settings.marks.inset - CLEAR_OF_PATH) : MARGIN.to;
  const length = reach - MARGIN.from;

  for (const index of new Set(used)) {
    const slot = layout.slots[index];
    const bleed = layout.bleeds[index];
    if (!slot || !bleed) throw new Error(`The sheet has no slot ${index}`);
    const right = slot.x + slot.width;
    const bottom = slot.y + slot.height;
    const room = {
      left: Math.min(THICKNESS, slot.x - bleed.x),
      top: Math.min(THICKNESS, slot.y - bleed.y),
      right: Math.min(THICKNESS, bleed.x + bleed.width - right),
      bottom: Math.min(THICKNESS, bleed.y + bleed.height - bottom),
    };
    for (let i = 0; i < DASHES; i += 1) {
      const ink = i % 2 === 0 ? marks.black : marks.white;
      const near = i * DASH;
      const far = near + DASH;
      for (const x of [slot.x + near, right - far]) {
        ink.push({ x, y: slot.y - room.top, width: DASH, height: room.top });
        ink.push({ x, y: bottom, width: DASH, height: room.bottom });
      }
      for (const y of [slot.y + near, bottom - far]) {
        ink.push({ x: slot.x - room.left, y, width: room.left, height: DASH });
        ink.push({ x: right, y, width: room.right, height: DASH });
      }
    }
    if (length <= 0) continue;
    for (const x of [slot.x - THICKNESS, right]) {
      for (const y of [MARGIN.from, paper.height - reach]) lines.set(`x ${x} ${y}`, { x, y, width: THICKNESS, height: length });
    }
    for (const y of [slot.y - THICKNESS, bottom]) {
      for (const x of [MARGIN.from, paper.width - reach]) lines.set(`y ${x} ${y}`, { x, y, width: length, height: THICKNESS });
    }
  }

  const cameoMarks = settings.cameoMarks ? layout.marks : [];
  const hasInk = (rect: Rect): boolean => rect.width > 0 && rect.height > 0;
  return {
    black: [...marks.black.filter(hasInk), ...[...lines.values()].filter((line) => cameoMarks.every((mark) => distance(line, mark) >= CLEAR))],
    white: marks.white.filter(hasInk),
  };
}

/** The empty space between two shapes, or 0 when they touch. */
function distance(a: Rect, b: Rect): number {
  const across = Math.max(a.x - b.x - b.width, b.x - a.x - a.width, 0);
  const down = Math.max(a.y - b.y - b.height, b.y - a.y - a.height, 0);
  return Math.hypot(across, down);
}
