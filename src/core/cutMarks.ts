import type { Rgb } from "./drawing";
import { gapOf, layOutSheet, printsCameoMarks, type CutMarkLook, type Rect, type SheetLayout, type SheetSettings } from "./sheet";

/** Marks for cutting by hand. The white parts keep them visible on dark art. */
export interface CutMarks {
  black: Rect[];
  /** Drawn over the black. */
  white: Rect[];
  /** The marks when they print in one colour instead. */
  colored: Rect[];
}

/** All in millimetres. */
const THICKNESS: Record<CutMarkLook["width"], number> = { thin: 0.2, medium: 0.35, thick: 0.5 };
/** Lines in the margin run between these distances from the paper's edge. Most printers cannot reach further out. */
const MARGIN = { from: 4, to: 8 };
/** Where they start when the cards come closer to the edge than that. Many printers can still reach here. */
const NARROW_FROM = 3;
/** The longest and shortest line in the margin when the person chose its distance from the bleed. */
const LINE = { longest: 4, shortest: 1.5 };
/** Beside each corner of a card, in parts that take turns being black and white. */
const DASH = 1;
const DASHES = 4;
/** About how long the parts of a full line are. */
const LONG_DASH = 4;
/** Kept free of lines around each Cameo mark, so that the sensor cannot take a line for part of one. */
const CLEAR = 15;
/** Kept free between the lines and the path from one Cameo mark to the next. */
const CLEAR_OF_PATH = 2;

const COLORS: Record<CutMarkLook["color"], Rgb> = {
  contrast: [0, 0, 0],
  green: [130, 235, 90],
  magenta: [230, 0, 126],
  gray: [140, 140, 140],
};

/** The colour of the marks that are not black and white. */
export const markColor = ({ cutMarkLook }: SheetSettings): Rgb => COLORS[cutMarkLook.color];

/** Part of a line across the sheet, from its left or top side. */
interface Band {
  at: number;
  size: number;
}

/** Empty paper between its edge and the bleed: at the left and right, and above and below the cards. */
const roomAround = ({ bleeds }: SheetLayout): { sides: number; ends: number } => ({
  sides: Math.min(...bleeds.map((b) => b.x)),
  ends: Math.min(...bleeds.map((b) => b.y)),
});

/** Where a line in the margin starts, measured from the paper's edge, and how long it is. */
function lineIn(room: number, settings: SheetSettings): Band {
  const { distance } = settings.cutMarkLook;
  const hasCameoMarks = printsCameoMarks(settings);
  // The Cameo needs the paper around its marks empty, so there the lines keep to the paper's edge.
  if (distance === "auto" || hasCameoMarks) {
    const at = room < MARGIN.to ? NARROW_FROM : MARGIN.from;
    const reach = Math.min(MARGIN.to, room, hasCameoMarks ? settings.marks.inset - CLEAR_OF_PATH : Infinity);
    return { at, size: reach - at };
  }
  const end = room - Math.min(Number.parseFloat(distance), mostDistance(room));
  const at = Math.max(NARROW_FROM, end - LINE.longest);
  return { at, size: end - at };
}

/** The furthest a line can be from the bleed and still print. */
const mostDistance = (room: number): number => Math.max(0, room - NARROW_FROM - LINE.shortest);

/** The lines at the sides of the paper, and those above and below the cards. */
export function marginLines(layout: SheetLayout, settings: SheetSettings): { sides: Band; ends: Band } {
  const room = roomAround(layout);
  return { sides: lineIn(room.sides, settings), ends: lineIn(room.ends, settings) };
}

/** How far the lines can be from the bleed on this sheet. Lines that should be further away stay at this distance. */
export function mostDistances(settings: SheetSettings): { sides: number; ends: number } {
  const room = roomAround(layOutSheet(settings));
  return { sides: mostDistance(room.sides), ends: mostDistance(room.ends) };
}

/**
 * Marks both edges of every gap, because each gap needs two cuts. Those marks sit just outside a card
 * with their inner side on the cut, so a clean cut leaves nothing of them on the card. Cards that touch
 * share one cut, and its marks are centred on it. Lines in the margin show each cut from both ends of
 * the paper, except beside the Cameo's marks.
 */
export function cutMarks(layout: SheetLayout, used: readonly number[], settings: SheetSettings): CutMarks {
  const { style, color, width } = settings.cutMarkLook;
  const thickness = THICKNESS[width];
  const { paper } = layout;
  const { columns, rows } = settings;
  const isShared = gapOf(settings) === 0;
  const black = new Map<string, Rect>();
  const white = new Map<string, Rect>();
  const lines = new Map<string, Rect>();
  // Two cards that touch ask for the same mark, so each place only gets one.
  const add = (ink: Map<string, Rect>, rect: Rect): void => {
    if (rect.width > 0 && rect.height > 0) ink.set([rect.x, rect.y, rect.width, rect.height].map((n) => n.toFixed(3)).join(" "), rect);
  };
  /** Marks one edge of a card. `along` runs beside the edge and `across` is its thickness. */
  const markEdge = (along: Band, across: Band, isUpright: boolean): void => {
    const part = (at: number, size: number): Rect =>
      isUpright ? { x: across.at, y: at, width: across.size, height: size } : { x: at, y: across.at, width: size, height: across.size };
    if (style === "lines") {
      add(black, part(along.at, along.size));
      if (color !== "contrast") return;
      // An odd number, so that both ends are black.
      const count = 2 * Math.round(along.size / LONG_DASH / 2) + 1;
      const dash = along.size / count;
      for (let i = 1; i < count; i += 2) add(white, part(along.at + i * dash, dash));
    } else if (style !== "margins") {
      for (let i = 0; i < DASHES; i += 1) {
        const ink = i % 2 === 0 || color !== "contrast" ? black : white;
        add(ink, part(along.at + i * DASH, DASH));
        add(ink, part(along.at + along.size - (i + 1) * DASH, DASH));
      }
    }
  };

  const { sides, ends } = marginLines(layout, settings);

  for (const index of new Set(used)) {
    const slot = layout.slots[index];
    const bleed = layout.bleeds[index];
    if (!slot || !bleed) throw new Error(`The sheet has no slot ${index}`);
    const right = slot.x + slot.width;
    const bottom = slot.y + slot.height;
    const column = index % columns;
    const row = Math.floor(index / columns);
    /** Where a mark `size` thick goes: before the cut, after it, or centred when two cards share it. */
    const band = (cut: number, size: number, isBefore: boolean, shared: boolean): Band =>
      shared ? { at: cut - thickness / 2, size: thickness } : { at: isBefore ? cut - size : cut, size };
    const edges = [
      { cut: slot.x, room: slot.x - bleed.x, isBefore: true, shared: isShared && column > 0, isUpright: true },
      { cut: right, room: bleed.x + bleed.width - right, isBefore: false, shared: isShared && column < columns - 1, isUpright: true },
      { cut: slot.y, room: slot.y - bleed.y, isBefore: true, shared: isShared && row > 0, isUpright: false },
      { cut: bottom, room: bleed.y + bleed.height - bottom, isBefore: false, shared: isShared && row < rows - 1, isUpright: false },
    ];
    for (const { cut, room, isBefore, shared, isUpright } of edges) {
      const along = isUpright ? { at: slot.y, size: slot.height } : { at: slot.x, size: slot.width };
      markEdge(along, band(cut, Math.min(thickness, room), isBefore, shared), isUpright);
      if (style === "corners") continue;
      const { at, size } = band(cut, thickness, isBefore, shared);
      if (isUpright) for (const y of [ends.at, paper.height - ends.at - ends.size]) add(lines, { x: at, y, width: size, height: ends.size });
      else for (const x of [sides.at, paper.width - sides.at - sides.size]) add(lines, { x, y: at, width: sides.size, height: size });
    }
  }

  const cameoMarks = printsCameoMarks(settings) ? layout.marks : [];
  const besideCards = [...black.values()];
  const inMargin = [...lines.values()].filter((line) => cameoMarks.every((mark) => distance(line, mark) >= CLEAR));
  if (color === "contrast") return { black: [...besideCards, ...inMargin], white: [...white.values()], colored: [] };
  // Light green is hard to see on white paper, so its lines in the margin stay black.
  if (color === "green") return { black: inMargin, white: [], colored: besideCards };
  return { black: [], white: [], colored: [...besideCards, ...inMargin] };
}

/** The empty space between two shapes, or 0 when they touch. */
function distance(a: Rect, b: Rect): number {
  const across = Math.max(a.x - b.x - b.width, b.x - a.x - a.width, 0);
  const down = Math.max(a.y - b.y - b.height, b.y - a.y - a.height, 0);
  return Math.hypot(across, down);
}
