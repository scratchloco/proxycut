import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { addBleed, hasSolidEdge, type Pixels } from "../src/core/bleed";
import { cutMarks, mostDistances } from "../src/core/cutMarks";
import { cutFileDxf, cutFileSvg } from "../src/core/cutFile";
import { backSlot, CUT_MARK_DISTANCES, CUT_MARK_STYLES, cutArea, layOutSheet, LETTER_SHEET, printsCutMarks, withLayout, type CutMarkLook, type Rect, type SheetSettings } from "../src/core/sheet";
import { drawTestSheet } from "../src/core/testSheet";
import { testSheetPdf } from "../src/export/testSheetPdf";

/** A 20 x 20 picture whose red value is the column and green value is the row. */
function picture(alpha: (x: number, y: number) => number = () => 255): Pixels {
  const data = new Uint8ClampedArray(20 * 20 * 4);
  for (let y = 0; y < 20; y += 1) for (let x = 0; x < 20; x += 1) data.set([x, y, 0, alpha(x, y)], (y * 20 + x) * 4);
  return { width: 20, height: 20, data };
}

const at = ({ width, data }: Pixels, x: number, y: number): number[] => [...data.slice((y * width + x) * 4, (y * width + x) * 4 + 4)];

const HAND_SHEET: SheetSettings = { ...LETTER_SHEET, cutting: "hand" };

/** A one-pixel JPEG stands in for card art. */
const PIXEL = "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAFA3PEY8MlBGQUZaVVBfeMiCeG5uePWvuZHI////////////////////////////////////////////////////2wBDAVVaWnhpeOuCguv/////////////////////////////////////////////////////////////////////////wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAT/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAAAP/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AIgAf//Z";
const ART = { jpeg: Uint8Array.from(atob(PIXEL), (c) => c.charCodeAt(0)).buffer, bleed: { x: 1, y: 1 } };

describe("bleed", () => {
  it("tells a plain border from art that runs to the edge", () => {
    const options = { radius: 2, trim: 1 };
    const bordered = picture();
    for (let i = 0; i < 400; i += 1) {
      const isArt = Math.min(i % 20, 19 - (i % 20), Math.floor(i / 20), 19 - Math.floor(i / 20)) > 3;
      bordered.data.set(isArt ? [250, 120, 30] : [20 + (i % 5), 18, 16], i * 4);
    }
    expect(hasSolidEdge(bordered, options)).toBe(true);
    // Art along the bottom edge alone is enough to make it borderless.
    for (let x = 0; x < 20; x += 1) for (const y of [18, 19]) bordered.data.set([x * 12, 90, 200], (y * 20 + x) * 4);
    expect(hasSolidEdge(bordered, options)).toBe(false);
  });

  it("keeps the art and carries a solid border straight out", () => {
    const result = addBleed(picture(), { style: "extend", pad: 4, radius: 0, trim: 0 });
    expect([result.width, result.height]).toEqual([28, 28]);
    expect(at(result, 14, 14)).toEqual([10, 10, 0, 255]);
    expect([0, 1, 2, 3].map((x) => at(result, x, 14)[0])).toEqual([0, 0, 0, 0]);
  });

  it("mirrors borderless art, skipping the trimmed rim", () => {
    const plain = addBleed(picture(), { style: "mirror", pad: 4, radius: 0, trim: 0 });
    expect([0, 1, 2, 3, 4].map((x) => at(plain, x, 14)[0])).toEqual([3, 2, 1, 0, 0]);
    const trimmed = addBleed(picture(), { style: "mirror", pad: 2, radius: 0, trim: 2 });
    expect([0, 1, 2, 3, 4].map((x) => at(trimmed, x, 12)[0])).toEqual([5, 4, 3, 2, 2]);
  });

  it.each(["extend", "mirror"] as const)("never copies see-through corners (%s)", (style) => {
    // Rounder corners than the radius says, as on some old cards.
    const rounded = picture((x, y) => (Math.min(x, 19 - x) + Math.min(y, 19 - y) < 6 ? 0 : 255));
    const { data, width, height } = addBleed(rounded, { style, pad: 3, radius: 4, trim: 1 });
    for (let i = 0; i < width * height; i += 1) {
      const [x = 0, y = 0, , alpha] = data.slice(i * 4, i * 4 + 4);
      expect(alpha).toBe(255);
      expect(Math.min(x, 19 - x) + Math.min(y, 19 - y)).toBeGreaterThanOrEqual(6);
    }
  });

  /** A black card, 40 x 40, with solid white left outside its rounded corners, as on Masters Edition scans. */
  function whiteCorners(): Pixels {
    const data = new Uint8ClampedArray(40 * 40 * 4);
    for (let i = 0; i < 40 * 40; i += 1) {
      const [x, y] = [i % 40, Math.floor(i / 40)];
      const fromCorner = Math.min(x, 39 - x) + Math.min(y, 39 - y);
      const shade = fromCorner < 8 ? 255 : 0;
      data.set([shade, shade, shade, fromCorner < 5 ? 0 : 255], i * 4);
    }
    return { width: 40, height: 40, data };
  }

  it.each(["extend", "mirror"] as const)("never carries a scan's white corners into the bleed (%s)", (style) => {
    const { data } = addBleed(whiteCorners(), { style, pad: 4, radius: 12, trim: 1 });
    expect(data.filter((value, i) => i % 4 !== 3 && value > 0)).toHaveLength(0);
  });

  it("leaves art near the corner of a thin border alone", () => {
    const card = whiteCorners();
    for (let i = 0; i < 40 * 40; i += 1) {
      const isArt = Math.min(i % 40, 39 - (i % 40), Math.floor(i / 40), 39 - Math.floor(i / 40)) > 5;
      card.data.set(isArt ? [250, 120, 30, 255] : [0, 0, 0, 255], i * 4);
    }
    const result = addBleed(card, { style: "extend", pad: 4, radius: 12, trim: 1 });
    for (let y = 0; y < 40; y += 1) for (let x = 0; x < 40; x += 1) expect(at(result, x + 4, y + 4)).toEqual(at(card, x, y));
  });
});

describe("marks for cutting by hand", () => {
  const layout = layOutSheet(LETTER_SHEET);
  const all = layout.slots.map((_, i) => i);
  const right = (r: Rect): number => r.x + r.width;
  const bottom = (r: Rect): number => r.y + r.height;
  const overlap = (a: Rect, b: Rect): boolean =>
    Math.min(right(a), right(b)) - Math.max(a.x, b.x) > 1e-6 && Math.min(bottom(a), bottom(b)) - Math.max(a.y, b.y) > 1e-6;
  const inMargin = (r: Rect): boolean => !layout.bleeds.some((bleed) => overlap(r, bleed));

  it("stay off the finished cards and on the paper", () => {
    const { black, white } = cutMarks(layout, all, HAND_SHEET);
    for (const mark of [...black, ...white]) {
      expect(layout.slots.some((slot) => overlap(mark, slot))).toBe(false);
      expect(Math.min(mark.x, mark.y, layout.paper.width - right(mark), layout.paper.height - bottom(mark))).toBeGreaterThanOrEqual(3);
    }
  });

  it("touch every edge of every card, in black and in white", () => {
    const { black, white } = cutMarks(layout, all, HAND_SHEET);
    for (const ink of [black, white]) {
      for (const slot of layout.slots) {
        const beside = ink.filter((m) => !inMargin(m) && m.x < right(slot) + 0.3 && right(m) > slot.x - 0.3 && m.y < bottom(slot) + 0.3 && bottom(m) > slot.y - 0.3);
        for (const side of [
          (m: Rect) => Math.abs(right(m) - slot.x),
          (m: Rect) => Math.abs(m.x - right(slot)),
          (m: Rect) => Math.abs(bottom(m) - slot.y),
          (m: Rect) => Math.abs(m.y - bottom(slot)),
        ]) {
          expect(beside.filter((m) => side(m) < 1e-6).length).toBeGreaterThanOrEqual(2);
        }
      }
    }
  });

  it("stay in place without bleed, and never print light green on white paper", () => {
    const sheet: SheetSettings = { ...HAND_SHEET, printBleed: false };
    const plain = layOutSheet(sheet);
    expect(plain.bleeds).toEqual(layout.slots);
    // The same cut file fits either way.
    expect(cutFileDxf(plain)).toBe(cutFileDxf(layout));
    const besideCards = (marks: Rect[]) => marks.filter((m) => !inMargin(m));
    expect(besideCards(cutMarks(plain, all, sheet).black)).toEqual(besideCards(cutMarks(layout, all, HAND_SHEET).black));
    const green = cutMarks(plain, all, { ...sheet, cutMarkLook: { ...sheet.cutMarkLook, color: "green" } });
    expect([green.black.length > 0, green.white, green.colored]).toEqual([true, [], []]);
  });

  it("start 3 mm from the bleed on every side", () => {
    const lines = cutMarks(layout, all, HAND_SHEET).black.filter(inMargin);
    const [left, top] = [Math.min(...layout.bleeds.map((b) => b.x)), Math.min(...layout.bleeds.map((b) => b.y))];
    const above = lines.filter((m) => bottom(m) <= top);
    const beside = lines.filter((m) => right(m) <= left);
    expect([above.length, beside.length]).toEqual([8, 4]);
    for (const mark of above) expect(top - bottom(mark)).toBeCloseTo(3);
    for (const mark of beside) expect(left - right(mark)).toBeCloseTo(3);
  });

  it("line up with all 12 cuts from both ends", () => {
    expect(cutMarks(layout, all, HAND_SHEET).black.filter(inMargin)).toHaveLength(24);
  });

  it("can be left out", () => {
    const none = { ...HAND_SHEET, cutMarkLook: { ...HAND_SHEET.cutMarkLook, style: "none" as const } };
    expect(cutMarks(layout, all, none)).toEqual({ black: [], white: [], colored: [] });
    expect([LETTER_SHEET, HAND_SHEET, none].map(printsCutMarks)).toEqual([false, true, false]);
  });

  it("only mark the slots that hold a card", () => {
    const { black, white } = cutMarks(layout, [0], HAND_SHEET);
    const slot = layout.slots[0];
    for (const mark of [...black, ...white].filter((m) => !inMargin(m))) expect(mark.x).toBeLessThan(right(slot ?? mark) + 0.3);
    expect(cutMarks(layout, [], HAND_SHEET)).toEqual({ black: [], white: [], colored: [] });
  });

  describe.each([
    ["portrait with a gap", { portrait: true, touching: false }],
    ["portrait, touching", { portrait: true, touching: true }],
    ["landscape, touching", { portrait: false, touching: true }],
  ])("on %s", (_, choice) => {
    const sheet = withLayout(HAND_SHEET, choice);
    const placed = layOutSheet(sheet);
    const every = placed.slots.map((__, i) => i);
    const styles = (Object.keys(CUT_MARK_STYLES) as CutMarkLook["style"][]).filter((style) => style !== "none");

    it.each(styles)("keep to the cuts and to the printable part of the paper (%s)", (style) => {
      for (const width of ["thin", "thick"] as const) {
        const { black, white } = cutMarks(placed, every, { ...sheet, cutMarkLook: { style, width, color: "contrast", distance: "edge" } });
        expect(black.length).toBeGreaterThan(0);
        for (const mark of [...black, ...white]) {
          expect(Math.min(mark.x, mark.y, placed.paper.width - right(mark), placed.paper.height - bottom(mark))).toBeGreaterThanOrEqual(3 - 1e-6);
          for (const slot of placed.slots) {
            const across = Math.min(right(mark), right(slot)) - Math.max(mark.x, slot.x);
            const down = Math.min(bottom(mark), bottom(slot)) - Math.max(mark.y, slot.y);
            // A shared mark is centred on its cut, so at most half of it is on each card.
            const allowed = choice.touching ? (width === "thin" ? 0.1 : 0.25) : 0;
            if (across > 0 && down > 0) expect(Math.min(across, down)).toBeLessThanOrEqual(allowed + 1e-6);
          }
        }
      }
    });

    it.each(Object.keys(CUT_MARK_DISTANCES).slice(1) as CutMarkLook["distance"][])("keep the chosen distance from the bleed, or as much as fits (%s)", (distance) => {
      const marked = { ...sheet, cutMarkLook: { ...sheet.cutMarkLook, style: "margins" as const, distance } };
      const { black } = cutMarks(placed, every, marked);
      const most = mostDistances(marked);
      const [edgeX, edgeY] = [Math.min(...placed.bleeds.map((b) => b.x)), Math.min(...placed.bleeds.map((b) => b.y))];
      const chosen = Number.parseFloat(distance);
      const above = black.filter((m) => m.height > m.width && m.y < edgeY);
      const left = black.filter((m) => m.width > m.height && m.x < edgeX);
      expect(above.length * left.length).toBeGreaterThan(0);
      for (const mark of above) expect(edgeY - bottom(mark)).toBeCloseTo(Math.min(chosen, most.ends));
      for (const mark of left) expect(edgeX - right(mark)).toBeCloseTo(Math.min(chosen, most.sides));
      for (const mark of black) {
        expect(Math.max(mark.width, mark.height)).toBeGreaterThanOrEqual(1.5 - 1e-6);
        expect(Math.min(mark.x, mark.y, placed.paper.width - right(mark), placed.paper.height - bottom(mark))).toBeGreaterThanOrEqual(3 - 1e-6);
      }
    });

    it("show each cut once, from both ends of the paper", () => {
      const { black } = cutMarks(placed, every, { ...sheet, cutMarkLook: { ...sheet.cutMarkLook, style: "margins" } });
      const { columns, rows } = sheet;
      const cuts = choice.touching ? columns + 1 + rows + 1 : 2 * columns + 2 * rows;
      expect(black).toHaveLength(2 * cuts);
      for (const line of black) expect(placed.bleeds.some((bleed) => overlap(line, bleed))).toBe(false);
    });
  });

  it("keep the lines on white paper black when the color is light green", () => {
    const { black, white, colored } = cutMarks(layout, all, { ...HAND_SHEET, cutMarkLook: { ...HAND_SHEET.cutMarkLook, color: "green" } });
    expect(white).toEqual([]);
    expect(black.length).toBeGreaterThan(0);
    expect(black.every(inMargin)).toBe(true);
    // Every light mark is on the printed bleed of a card.
    expect(colored.length).toBeGreaterThan(0);
    expect(colored.some(inMargin)).toBe(false);
  });

  it("print in one color when asked, in the same places", () => {
    const marks = (color: CutMarkLook["color"]) => cutMarks(layout, all, { ...HAND_SHEET, cutMarkLook: { ...HAND_SHEET.cutMarkLook, color } });
    const contrast = marks("contrast");
    const magenta = marks("magenta");
    expect(magenta).toMatchObject({ black: [], white: [] });
    expect(magenta.colored).toHaveLength(contrast.black.length + contrast.white.length);
  });
});

describe("cut file", () => {
  const layout = layOutSheet(LETTER_SHEET);

  it("cuts eight closed outlines of the exact card size, where the sheet prints them", () => {
    const outlines = cutFileDxf(layout)
      .split("LWPOLYLINE")
      .slice(1)
      .map((text) => [...text.matchAll(/\r\n10\r\n(\S+)\r\n20\r\n(\S+)/g)].map((m) => [Number(m[1]), Number(m[2])] as const));
    expect(outlines).toHaveLength(8);
    outlines.forEach((points, i) => {
      const xs = points.map(([x]) => x);
      const ys = points.map(([, y]) => layout.paper.height - y);
      const slot = layout.slots[i];
      expect(Math.min(...xs)).toBeCloseTo(slot?.x ?? 0, 3);
      expect(Math.min(...ys)).toBeCloseTo(slot?.y ?? 0, 3);
      expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(63, 3);
      expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(88, 3);
    });
  });

  it("gives Studio's paid editions the same lines at true size", () => {
    const svg = new DOMParser().parseFromString(cutFileSvg(layout), "image/svg+xml").documentElement;
    expect(svg.getAttribute("width")).toBe("279.4mm");
    const xs = [...svg.querySelectorAll("rect")].map((r) => Number(r.getAttribute("x")));
    expect(xs).toEqual(layout.slots.map((s) => Number(s.x.toFixed(4))));
  });

  it("knows the size to type into Studio", () => {
    expect(cutArea(layout)).toMatchObject({ width: 255.75, height: 177.25 });
  });
});

describe("test sheet", () => {
  it("prints marks on the front only", () => {
    const { marks } = layOutSheet(LETTER_SHEET);
    expect(drawTestSheet(LETTER_SHEET, "front").rects).toEqual(expect.arrayContaining([...marks]));
    for (const mark of marks) expect(drawTestSheet(LETTER_SHEET, "back").rects).not.toContainEqual(mark);
  });

  it("puts each number on the back behind the same number on the front", () => {
    const { slots, paper } = layOutSheet(LETTER_SHEET);
    const find = (side: "front" | "back", value: string) => drawTestSheet(LETTER_SHEET, side).texts.find((t) => t.value === value && t.size === 16);
    for (const number of ["1", "4", "5", "8"]) {
      expect(find("front", number)?.x).toBeCloseTo(paper.width - (find("back", number)?.x ?? 0));
      expect(find("front", number)?.y).toBeCloseTo(find("back", number)?.y ?? 0);
    }
    expect(slots[backSlot(0, 4)]?.x).toBeCloseTo(slots[3]?.x ?? 0);
  });

  it("has cut marks instead of the Cameo's marks when it is for cutting by hand", () => {
    const portrait = withLayout(HAND_SHEET, { portrait: true, touching: true });
    const { rects, whiteRects, texts } = drawTestSheet(portrait, "front");
    for (const mark of layOutSheet(portrait).marks) expect(rects).not.toContainEqual(mark);
    expect(whiteRects?.length).toBeGreaterThan(0);
    // Two of the nine cards show art instead of a number.
    expect(texts.filter((t) => t.size === 16)).toHaveLength(7);
  });

  it("makes a two-page Letter PDF", async () => {
    const pdf = await PDFDocument.load(await testSheetPdf(LETTER_SHEET, { solidBorder: ART, borderless: ART }));
    expect(pdf.getPages().map((p) => [p.getWidth(), p.getHeight()].map(Math.round))).toEqual([[792, 612], [792, 612]]);
  });
});
