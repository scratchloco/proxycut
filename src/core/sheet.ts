/**
 * Where everything sits on a sheet, in millimetres from the top left corner. The preview reads this,
 * and the print and cut files will too, so one change here moves all of them together.
 */

export interface SheetSettings {
  paper: { name: string; width: number; height: number };
  card: { width: number; height: number; cornerRadius: number };
  columns: number;
  rows: number;
  /** Space between neighbouring cards, shared by their bleed. */
  gap: number;
  /** Bleed on the outside of the block of cards. */
  outerBleed: number;
  marks: {
    /** From the paper's edge to the outside of each mark. */
    inset: number;
    squareSize: number;
    armLength: number;
    lineThickness: number;
  };
  /** Moves every back page to line up with its front. Measured from a printed test sheet. */
  back: { right: number; down: number; clockwiseDegrees: number };
  /** Prints the deck name and page number in the bottom margin. */
  labels: boolean;
  /** Prints the marks that the Cameo finds the cards by. */
  cameoMarks: boolean;
  /** Prints marks for cutting by hand. */
  cutMarks: boolean;
}

/**
 * US Letter on its side, with the three-mark pattern the Cameo reads. These are starting values
 * until a test sheet has been printed and cut.
 */
export const LETTER_SHEET: SheetSettings = {
  paper: { name: "US Letter", width: 279.4, height: 215.9 },
  card: { width: 63, height: 88, cornerRadius: 3 },
  columns: 4,
  rows: 2,
  gap: 1.25,
  outerBleed: 0.625,
  marks: { inset: 10, squareSize: 5, armLength: 8, lineThickness: 1 },
  back: { right: 0, down: 0, clockwiseDegrees: 0 },
  labels: true,
  cameoMarks: true,
  cutMarks: false,
};

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SheetLayout {
  paper: Rect;
  /** Finished cards, left to right and top to bottom. */
  slots: readonly Rect[];
  /** Each card with its bleed. Neighbours meet halfway across the gap. */
  bleeds: readonly Rect[];
  /** Solid black shapes. The two corner marks are made of two bars each. */
  marks: readonly Rect[];
  cornerRadius: number;
}

export const cardsPerPage = (settings: SheetSettings): number => settings.columns * settings.rows;

export function layOutSheet(settings: SheetSettings): SheetLayout {
  const { paper, card, columns, rows, gap, outerBleed, marks } = settings;
  const left = (paper.width - columns * card.width - (columns - 1) * gap) / 2;
  const top = (paper.height - rows * card.height - (rows - 1) * gap) / 2;

  const slots: Rect[] = [];
  const bleeds: Rect[] = [];
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const x = left + column * (card.width + gap);
      const y = top + row * (card.height + gap);
      slots.push({ x, y, width: card.width, height: card.height });
      const west = column === 0 ? outerBleed : gap / 2;
      const east = column === columns - 1 ? outerBleed : gap / 2;
      const north = row === 0 ? outerBleed : gap / 2;
      const south = row === rows - 1 ? outerBleed : gap / 2;
      bleeds.push({
        x: x - west,
        y: y - north,
        width: card.width + west + east,
        height: card.height + north + south,
      });
    }
  }

  const { inset, squareSize, armLength, lineThickness } = marks;
  const right = paper.width - inset;
  const bottom = paper.height - inset;
  return {
    paper: { x: 0, y: 0, width: paper.width, height: paper.height },
    slots,
    bleeds,
    marks: [
      { x: inset, y: inset, width: squareSize, height: squareSize },
      { x: right - armLength, y: inset, width: armLength, height: lineThickness },
      { x: right - lineThickness, y: inset, width: lineThickness, height: armLength },
      { x: inset, y: bottom - lineThickness, width: armLength, height: lineThickness },
      { x: inset, y: bottom - armLength, width: lineThickness, height: armLength },
    ],
    cornerRadius: card.cornerRadius,
  };
}

/** The rectangle around all the cut lines, for checking and placing the cut file. */
export function cutArea({ slots }: SheetLayout): Rect {
  const x = Math.min(...slots.map((s) => s.x));
  const y = Math.min(...slots.map((s) => s.y));
  return {
    x,
    y,
    width: Math.max(...slots.map((s) => s.x + s.width)) - x,
    height: Math.max(...slots.map((s) => s.y + s.height)) - y,
  };
}

/** Reasons a sheet would not print or cut, in words for the person. Empty when it is fine. */
export function sheetProblems(settings: SheetSettings): string[] {
  const layout = layOutSheet(settings);
  const inside = (rect: Rect): boolean =>
    rect.x >= 0 &&
    rect.y >= 0 &&
    rect.x + rect.width <= layout.paper.width &&
    rect.y + rect.height <= layout.paper.height;
  const problems: string[] = [];
  if (!layout.bleeds.every(inside)) problems.push("The cards and their bleed do not fit on the paper.");
  if (!settings.cameoMarks) return problems;
  if (!layout.marks.every(inside)) problems.push("The registration marks do not fit on the paper.");
  if (layout.marks.some((mark) => layout.bleeds.some((bleed) => overlaps(mark, bleed)))) {
    problems.push("A card's bleed runs into a registration mark, so the cutter may misread it.");
  }
  return problems;
}

const overlaps = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** The slot behind `slot` once the sheet is turned over like a page in a book. */
export function backSlot(slot: number, columns: number): number {
  const column = slot % columns;
  return slot - column + (columns - 1 - column);
}
