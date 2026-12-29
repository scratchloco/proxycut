import type { Rect, SheetLayout } from "./sheet";

/**
 * Cut lines as a DXF drawing in millimetres, which every edition of Silhouette Studio opens.
 * Corners are short straight steps, within 0.004 mm of a true curve, because not every program
 * reads curved polylines.
 */
export function cutFileDxf(layout: SheetLayout): string {
  const { paper } = layout;
  const pairs: (string | number)[] = [
    ...[0, "SECTION", 2, "HEADER"],
    ...[9, "$ACADVER", 1, "AC1015"],
    ...[9, "$INSUNITS", 70, 4],
    ...[9, "$MEASUREMENT", 70, 1],
    ...[9, "$EXTMIN", 10, 0, 20, 0, 30, 0],
    ...[9, "$EXTMAX", 10, paper.width, 20, paper.height, 30, 0],
    ...[0, "ENDSEC", 0, "SECTION", 2, "ENTITIES"],
  ];
  layout.slots.forEach((slot, i) => {
    const points = outline(slot, layout.cornerRadius);
    pairs.push(...[0, "LWPOLYLINE", 5, (0x100 + i).toString(16).toUpperCase()]);
    pairs.push(...[100, "AcDbEntity", 8, "0", 100, "AcDbPolyline", 90, points.length, 70, 1]);
    // DXF measures up from the bottom of the page.
    for (const { x, y } of points) pairs.push(10, round(x), 20, round(paper.height - y));
  });
  pairs.push(0, "ENDSEC", 0, "EOF");
  return `${pairs.join("\r\n")}\r\n`;
}

/** The same cut lines as an SVG drawing, which Studio's paid editions open at true size. */
export function cutFileSvg(layout: SheetLayout): string {
  const { paper, slots, cornerRadius } = layout;
  const lines = slots.map(
    ({ x, y, width, height }) =>
      `  <rect x="${round(x)}" y="${round(y)}" width="${width}" height="${height}" rx="${cornerRadius}"/>`,
  );
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${paper.width}mm" height="${paper.height}mm" viewBox="0 0 ${paper.width} ${paper.height}" fill="none" stroke="#ff0000" stroke-width="0.1">`,
    ...lines,
    "</svg>",
    "",
  ].join("\n");
}

const STEPS = 16;

/** A closed rounded rectangle, starting at the left end of the top edge and going clockwise. */
function outline(rect: Rect, radius: number): { x: number; y: number }[] {
  const right = rect.x + rect.width - radius;
  const bottom = rect.y + rect.height - radius;
  const corners = [
    { x: right, y: rect.y + radius, from: -90 },
    { x: right, y: bottom, from: 0 },
    { x: rect.x + radius, y: bottom, from: 90 },
    { x: rect.x + radius, y: rect.y + radius, from: 180 },
  ];
  return corners.flatMap(({ x, y, from }) =>
    Array.from({ length: STEPS + 1 }, (_, i) => {
      const angle = ((from + (90 * i) / STEPS) * Math.PI) / 180;
      return { x: x + radius * Math.cos(angle), y: y + radius * Math.sin(angle) };
    }),
  );
}

const round = (value: number): number => Number(value.toFixed(4));
