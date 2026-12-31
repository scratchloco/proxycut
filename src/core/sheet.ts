/**
 * Where everything sits on a sheet, in millimetres from the top left corner. The preview reads this,
 * and the print and cut files will too, so one change here moves all of them together.
 */

/** How the cards get cut. Each has its own marks and settings. */
export const CUTTING = { hand: "Hand cut", cameo: "Silhouette Cameo" } as const;

export type Cutting = keyof typeof CUTTING;

/** Where the marks for cutting by hand go, with the words for each choice. */
export const CUT_MARK_STYLES = {
  both: "Card corners and paper edges",
  corners: "Card corners only",
  margins: "Paper edges only",
  lines: "Full lines around every card",
  none: "No cut marks",
} as const;

export const CUT_MARK_COLORS = {
  contrast: "Black and white",
  green: "Light green",
  magenta: "Magenta",
  gray: "Gray",
} as const;

export const CUT_MARK_WIDTHS = { thin: "Thin (0.2 mm)", medium: "Medium (0.35 mm)", thick: "Thick (0.5 mm)" } as const;

/** From the bleed of the outer cards to the lines at the edges of the paper. */
export const CUT_MARK_DISTANCES = {
  auto: "Near the paper's edge",
  "0mm": "0 mm, touching the bleed",
  "1mm": "1 mm",
  "2mm": "2 mm",
  "3mm": "3 mm",
  "4mm": "4 mm",
  "5mm": "5 mm",
  "6mm": "6 mm",
  "8mm": "8 mm",
  "10mm": "10 mm",
} as const;

export interface CutMarkLook {
  style: keyof typeof CUT_MARK_STYLES;
  color: keyof typeof CUT_MARK_COLORS;
  width: keyof typeof CUT_MARK_WIDTHS;
  distance: keyof typeof CUT_MARK_DISTANCES;
}

export interface BackCorrection {
  right: number;
  down: number;
  clockwiseDegrees: number;
}

export interface SheetSettings {
  paper: { name: string; width: number; height: number };
  card: { width: number; height: number; cornerRadius: number };
  columns: number;
  rows: number;
  /** Space between neighbouring cards, shared by their bleed. Read it with `gapOf`. */
  gap: number;
  /** Leaves no gap, so neighbouring cards share one cut. Only for cutting by hand. */
  touching: boolean;
  /** Bleed on the outside of the block of cards. */
  outerBleed: number;
  /** Prints art past the edges of each card. Without it, the cards and cuts stay where they are. */
  printBleed: boolean;
  marks: {
    /** From the paper's edge to the outside of each mark. */
    inset: number;
    squareSize: number;
    armLength: number;
    lineThickness: number;
  };
  /** Moves every back page to line up with its front. Measured from a printed test sheet. */
  back: BackCorrection;
  /** The same for portrait sheets. They turn over along another edge, so they need their own. */
  portraitBack: BackCorrection;
  /** Prints the deck name and page number in the bottom margin. */
  labels: boolean;
  /** Sheets for the Cameo print the marks it finds the cards by. They are always landscape, with a gap. */
  cutting: Cutting;
  /** The marks on sheets for cutting by hand. */
  cutMarkLook: CutMarkLook;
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
  touching: false,
  outerBleed: 0.625,
  printBleed: true,
  marks: { inset: 10, squareSize: 5, armLength: 8, lineThickness: 1 },
  back: { right: 0, down: 0, clockwiseDegrees: 0 },
  portraitBack: { right: 0, down: 0, clockwiseDegrees: 0 },
  labels: true,
  cutting: "cameo",
  cutMarkLook: { style: "both", color: "contrast", width: "thin", distance: "auto" },
};

export const isPortrait = ({ paper }: Pick<SheetSettings, "paper">): boolean => paper.height > paper.width;

export const gapOf = ({ gap, touching }: SheetSettings): number => (touching ? 0 : gap);

export const backOf = (settings: SheetSettings): BackCorrection => (isPortrait(settings) ? settings.portraitBack : settings.back);

export const printsCutMarks = ({ cutting, cutMarkLook }: SheetSettings): boolean => cutting === "hand" && cutMarkLook.style !== "none";

/** Turns the paper or changes the spacing. */
export function withLayout(settings: SheetSettings, { portrait, touching }: { portrait: boolean; touching: boolean }): SheetSettings {
  const { paper } = settings;
  const [short, long] = [Math.min(paper.width, paper.height), Math.max(paper.width, paper.height)];
  return {
    ...settings,
    touching,
    paper: { ...paper, width: portrait ? short : long, height: portrait ? long : short },
    columns: portrait ? 3 : LETTER_SHEET.columns,
    rows: portrait ? 3 : LETTER_SHEET.rows,
  };
}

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
  /** Each card with the space around it. Neighbours meet halfway across the gap. */
  cells: readonly Rect[];
  /** What prints of each card: its whole cell, or only the card when bleed is off. */
  bleeds: readonly Rect[];
  /** Solid black shapes. The two corner marks are made of two bars each. */
  marks: readonly Rect[];
  cornerRadius: number;
}

export const cardsPerPage = (settings: SheetSettings): number => settings.columns * settings.rows;

export function layOutSheet(settings: SheetSettings): SheetLayout {
  const { paper, card, columns, rows, outerBleed, marks } = settings;
  const gap = gapOf(settings);
  const left = (paper.width - columns * card.width - (columns - 1) * gap) / 2;
  const top = (paper.height - rows * card.height - (rows - 1) * gap) / 2;

  const slots: Rect[] = [];
  const cells: Rect[] = [];
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const x = left + column * (card.width + gap);
      const y = top + row * (card.height + gap);
      slots.push({ x, y, width: card.width, height: card.height });
      const west = column === 0 ? outerBleed : gap / 2;
      const east = column === columns - 1 ? outerBleed : gap / 2;
      const north = row === 0 ? outerBleed : gap / 2;
      const south = row === rows - 1 ? outerBleed : gap / 2;
      cells.push({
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
    cells,
    bleeds: settings.printBleed ? cells : slots,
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
  if (!layout.bleeds.every(inside)) problems.push(`The cards ${settings.printBleed ? "and their bleed " : ""}do not fit on the paper.`);
  if (settings.cutting !== "cameo") return problems;
  if (!layout.marks.every(inside)) problems.push("The registration marks do not fit on the paper.");
  if (layout.marks.some((mark) => layout.bleeds.some((bleed) => overlaps(mark, bleed)))) {
    problems.push(`A card${settings.printBleed ? "'s bleed" : ""} runs into a registration mark, so the cutter may misread it.`);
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
