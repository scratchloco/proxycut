import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { addBleed, hasSolidEdge, type Pixels } from "../src/core/bleed";
import { cutFileDxf, cutFileSvg } from "../src/core/cutFile";
import { backSlot, cutArea, layOutSheet, LETTER_SHEET } from "../src/core/sheet";
import { drawTestSheet } from "../src/core/testSheet";
import { testSheetPdf } from "../src/export/testSheetPdf";

/** A 20 x 20 picture whose red value is the column and green value is the row. */
function picture(alpha: (x: number, y: number) => number = () => 255): Pixels {
  const data = new Uint8ClampedArray(20 * 20 * 4);
  for (let y = 0; y < 20; y += 1) for (let x = 0; x < 20; x += 1) data.set([x, y, 0, alpha(x, y)], (y * 20 + x) * 4);
  return { width: 20, height: 20, data };
}

const at = ({ width, data }: Pixels, x: number, y: number): number[] => [...data.slice((y * width + x) * 4, (y * width + x) * 4 + 4)];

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

  it("makes a two-page Letter PDF", async () => {
    const pdf = await PDFDocument.load(await testSheetPdf(LETTER_SHEET, { solidBorder: ART, borderless: ART }));
    expect(pdf.getPages().map((p) => [p.getWidth(), p.getHeight()].map(Math.round))).toEqual([[792, 612], [792, 612]]);
  });
});
