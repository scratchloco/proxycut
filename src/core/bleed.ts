/** Raw picture data, four bytes (red, green, blue, alpha) per pixel. */
export interface Pixels {
  width: number;
  height: number;
  data: Uint8ClampedArray<ArrayBuffer>;
}

export type BleedStyle = "extend" | "mirror";

export interface BleedOptions {
  /**
   * `extend` carries the border colour straight outward. `mirror` reflects a thin strip of the art,
   * so colour and texture carry on past the cut.
   */
  style: BleedStyle;
  /** Extra pixels to add on every side. */
  pad: number;
  /** Radius of the card's rounded corners. */
  radius: number;
  /** How much of the card's own edge to replace. Hides soft pixels and the dark rim some scans have. */
  trim: number;
}

/** Adds bleed around a card and fills its transparent corners from the nearest art. */
export function addBleed(card: Pixels, { style, pad, radius, trim }: BleedOptions): Pixels {
  const width = card.width + 2 * pad;
  const height = card.height + 2 * pad;
  const data = new Uint8ClampedArray(width * height * 4);
  const corner = Math.max(radius, trim);
  const reach = corner - trim;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const px = x + 0.5 - pad;
      const py = y + 0.5 - pad;
      // The nearest point of the card with its corners taken off, then the distance out from there.
      const cx = clamp(px, corner, card.width - corner);
      const cy = clamp(py, corner, card.height - corner);
      const distance = Math.hypot(px - cx, py - cy);
      let from = distance;
      if (distance > reach) from = style === "extend" ? reach : 2 * reach - distance;
      const target = (y * width + x) * 4;
      let source = sourceIndex(card, cx, cy, px, py, distance, from);
      // Some old cards have rounder corners than others. Step inward until the art is solid.
      while (card.data[source + 3] !== 255 && from > -corner) {
        from -= 1;
        source = sourceIndex(card, cx, cy, px, py, distance, from);
      }
      data[target] = card.data[source] ?? 0;
      data[target + 1] = card.data[source + 1] ?? 0;
      data[target + 2] = card.data[source + 2] ?? 0;
      data[target + 3] = 255;
    }
  }
  return { width, height, data };
}

/** How far a colour channel may stray from the edge's average, out of 255. */
const EDGE_TOLERANCE = 28;
/** Share of the edge that must match. Scans have specks and soft spots. */
const EDGE_MATCH = 0.95;

/** Whether a card has one plain colour along all four edges, which means it has a border. */
export function hasSolidEdge(card: Pixels, { radius, trim }: Pick<BleedOptions, "radius" | "trim">): boolean {
  const inset = Math.ceil(trim);
  const start = Math.ceil(Math.max(radius, trim));
  const samples: number[] = [];
  for (let x = start; x < card.width - start; x += 1) samples.push(inset * card.width + x, (card.height - 1 - inset) * card.width + x);
  for (let y = start; y < card.height - start; y += 1) samples.push(y * card.width + inset, (y + 1) * card.width - 1 - inset);
  const channel = (pixel: number, offset: number): number => card.data[pixel * 4 + offset] ?? 0;
  const average = [0, 1, 2].map((c) => samples.reduce((sum, p) => sum + channel(p, c), 0) / samples.length);
  const matching = samples.filter((p) => average.every((mean, c) => Math.abs(channel(p, c) - mean) <= EDGE_TOLERANCE));
  return matching.length >= samples.length * EDGE_MATCH;
}

function sourceIndex(
  card: Pixels,
  cx: number,
  cy: number,
  px: number,
  py: number,
  distance: number,
  from: number,
): number {
  const scale = distance === 0 ? 0 : from / distance;
  const x = clamp(Math.floor(cx + (px - cx) * scale), 0, card.width - 1);
  const y = clamp(Math.floor(cy + (py - cy) * scale), 0, card.height - 1);
  return (y * card.width + x) * 4;
}

const clamp = (value: number, low: number, high: number): number => Math.min(Math.max(value, low), high);
