import type { Rect } from "./sheet";

/** Red, green and blue, from 0 to 255. */
export type Rgb = readonly [number, number, number];

/** Black shapes and words, in millimetres from the top left of the page. Words are centred on x. */
export interface Drawing {
  rects: Rect[];
  /** White shapes, drawn over the art. */
  whiteRects?: Rect[];
  /** Shapes in another colour. */
  colorRects?: { rects: Rect[]; color: Rgb };
  /** Turned words read upward. They are centred on y, and x is their baseline. Words longer than `longest` are printed smaller. */
  texts: { x: number; y: number; size: number; value: string; turned?: boolean; longest?: number }[];
}
